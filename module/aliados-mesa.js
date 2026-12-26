/**
 * Aliados na mesa: cria a ficha ligada ao dono, acompanha o nível, os modelos e os PV, e avisa quando ele morre.
 * Quem não pode criar fichas pede ao mestre conectado. As regras ficam em module/aliados.js.
 */
import { noteDiary } from "./diario.js";
import { KINDS, allyPlan, alliesOf, levelFor, speciesOf } from "./aliados.js";
import { applyCondition } from "./condition-effects.js";
import { applyPlan, readPlan } from "./ficha-itens.js";
import { openNeeds } from "./assistente.js";

const SOCKET = "system.trpg";
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const ICONS = {
	"companheiro-animal": "icons/creatures/mammals/wolf-howl-moon-forest-blue.webp", "cavalo-de-guerra": "icons/tools/smithing/horseshoe-steel-blue.webp",
	"cao-de-guarda": "icons/creatures/mammals/wolf-shadow-black.webp", familiar: "icons/creatures/abilities/paw-print-pair-purple.webp",
};
const library = async () => (await import("./apps/wizard.js")).loadLibrary();
/** A ficha de verdade, mesmo quando a janela é a de um token. */
const worldActor = (actor) => game.actors?.get?.(actor.id) ?? actor;

/** Vínculo desta ficha com um dono, ou null. */
export const allyLink = (actor) => (actor?.flags?.trpg?.ally?.of ? actor.flags.trpg.ally : null);
export const ownerOf = (actor) => { const l = allyLink(actor); return l ? [...(game.actors ?? [])].find((a) => a.uuid === l.of) ?? null : null; };
/** Aliados ligados a esta ficha. */
export const linkedAllies = (actor) => { const { uuid } = worldActor(actor); return [...(game.actors ?? [])].filter((a) => allyLink(a)?.of === uuid); };

/** Nível em que o aliado deveria estar: o que o dono dá, ou o combinado à mão. */
function targetOf(link, slots, lib) {
	const slot = slots.find((s) => s.key === link.key);
	return slot ? levelFor(lib, link.species, slot.rise) : link.manual ? link.level : 0;
}

/**
 * Linhas da faixa "Aliados".
 * @returns {{allies: object[], empty: object[]}} empty = aliados a que tem direito e ainda não chamou
 */
export function allyRows(actor, lib = null) {
	const plan = lib && readPlan(actor);
	const slots = plan?.levels.length ? alliesOf(plan, lib) : [];
	const allies = linkedAllies(actor).map((a) => {
		const link = allyLink(a);
		const hp = a.system.attributes.hp;
		const max = (Number(hp.max) || 0) + (Number(hp.tempmax) || 0);
		const level = Number(a.system.details.level) || 0;
		const own = readPlan(a);
		const target = lib ? targetOf(link, slots, lib) : link.level;
		return {
			uuid: a.uuid, name: a.name, img: a.img, kind: KINDS[link.kind]?.name ?? "Aliado", icon: KINDS[link.kind]?.icon ?? "fa-paw", level, target,
			hp: Number(hp.value) || 0, max, pct: Math.min(100, Math.max(0, Math.round((100 * (Number(hp.value) || 0)) / Math.max(1, max)))),
			ac: a.system.attributes.ac?.value ?? "", state: hp.state ?? "ok", owned: !!a.isOwner,
			lost: !!plan && !link.manual && !slots.some((s) => s.key === link.key),
			// a habilidade agora pede outro bicho (Companheiro Enxame): avisa, não troca a ficha sozinho
			swap: (() => { const only = !link.manual && slots.find((s) => s.key === link.key)?.only; return only && !only.includes(link.species) ? lib.races.find((r) => r.id === only[0])?.name ?? "" : ""; })(),
			pending: lib && own ? openNeeds(own, lib).length : 0,
			models: (own?.models ?? []).map((id) => lib?.models?.find((m) => m.id === id)?.name).filter(Boolean),
		};
	});
	const taken = new Set(linkedAllies(actor).map((a) => allyLink(a).key));
	return { allies, empty: slots.filter((s) => !taken.has(s.key)).map((s) => ({ key: s.key, kind: KINDS[s.kind].name, icon: KINDS[s.kind].icon, source: s.source })) };
}

/* ---- Criar ---- */

/** Cria a ficha do aliado e prende ao dono. @param {{key, species, name, choices?, level?, manual?}} o */
export async function createAlly(owner, o) {
	const lib = await library();
	const race = lib.races.find((r) => r.id === o.species && r.ally);
	if (!race || linkedAllies(owner).some((a) => allyLink(a).key === o.key)) return null;
	const plan = readPlan(owner);
	const slot = plan?.levels.length ? alliesOf(plan, lib).find((s) => s.key === o.key) : null;
	if (!slot && !o.manual) return null;
	const level = slot ? levelFor(lib, race.id, slot.rise) : Math.max(race.born ?? 1, Math.min(20, Number(o.level) || 1));
	const name = String(o.name ?? "").trim() || `${race.name} de ${owner.name}`;
	const img = ICONS[race.id] ?? "icons/svg/pawprint.svg";
	const [ally] = await CONFIG.Actor.documentClass.createDocuments([{
		name, type: "character", img, folder: owner.folder?.id ?? null, ownership: { ...(owner.ownership ?? {}) },
		prototypeToken: { name, actorLink: true, disposition: owner.prototypeToken?.disposition ?? 1, texture: { src: img } },
		flags: { trpg: { ally: { of: owner.uuid, key: o.key, kind: race.kind, species: race.id, level, ...(slot ? {} : { manual: true }) } } },
	}]);
	await applyPlan(ally, allyPlan(lib, race.id, level, { choices: o.choices ?? {}, models: slot?.models ?? [], alignment: plan?.alignment }), lib);
	await syncHp(owner, ally, race);
	noteDiary(owner, { k: "ally", name: `${ally.name} passou a acompanhar ${owner.name}` });
	return ally;
}

/** Jogador sem permissão de criar fichas pede ao mestre. */
export async function requestAlly(owner, o) {
	owner = worldActor(owner);
	if (game.user.isGM || game.user.can?.("ACTOR_CREATE")) return createAlly(owner, o);
	const gm = game.users.activeGM;
	if (!gm) return void ui.notifications.warn("O mestre precisa estar conectado para criar a ficha do aliado.");
	game.socket.emit(SOCKET, { type: "ally", owner: owner.uuid, userId: game.user.id, ally: o }, { recipients: [gm.id] });
	ui.notifications.info("Pedido enviado: a ficha aparece aqui assim que o mestre criar.");
}

/** Pedido recebido pelo mestre ativo: só vale para quem controla o dono. */
export async function onAllySocket({ owner: uuid, userId, ally }) {
	const owner = await fromUuid(uuid);
	const user = game.users.get(userId);
	if (!owner || !user || !(user.isGM || owner.testUserPermission(user, "OWNER"))) return null;
	return createAlly(owner, ally);
}

/* ---- Acompanhar o dono ---- */

/** Familiar: metade dos PV máximos do mestre (p. 63). */
async function syncHp(owner, ally, race) {
	if (!race?.fixed) return;
	const hp = ally.system.attributes.hp;
	const max = Math.max(1, Math.floor((Number(owner.system.attributes.hp.max) || 0) / 2));
	const was = Number(hp.max) || 0;
	if (max !== was) await ally.update({ "system.attributes.hp.max": max, "system.attributes.hp.value": Math.min(max, (Number(hp.value) || 0) + max - was) }, { trpgNoVitals: true });
}

/** Nível liberado, modelos (meio-dragão…), bicho do familiar e PV: o que mudou no dono passa para os aliados. */
export async function syncAllies(owner) {
	const allies = linkedAllies(owner);
	if (!allies.length) return;
	const lib = await library();
	const plan = readPlan(owner);
	const slots = plan?.levels.length ? alliesOf(plan, lib) : [];
	for (const ally of allies) {
		const link = allyLink(ally);
		const race = lib.races.find((r) => r.id === link.species);
		const level = targetOf(link, slots, lib);
		if (level && level !== link.level) await ally.update({ "flags.trpg.ally.level": level });
		const slot = slots.find((s) => s.key === link.key);
		const own = readPlan(ally);
		if (slot && own) {
			const models = [...new Set([...slot.models, ...(link.models ?? [])])];
			const especie = race?.fixed && slot.species ? slot.species : own.race.choices.especie;
			if (JSON.stringify(models) !== JSON.stringify(own.models ?? []) || especie !== own.race.choices.especie) await changeAlly(ally, own, models, especie, lib);
		}
		await syncHp(owner, ally, race);
	}
}

async function changeAlly(ally, own, models, especie, lib) {
	const { models: _old, ...rest } = own;
	const keep = new Set([...lib.races.find((r) => r.id === own.race.id).traits, ...lib.models.filter((m) => models.includes(m.id)).flatMap((m) => m.traits)].map((t) => t.id));
	const choices = Object.fromEntries(Object.entries({ ...own.race.choices, ...(especie ? { especie } : {}) }).filter(([k]) => keep.has(k)));
	await applyPlan(ally, { ...rest, race: { ...own.race, choices }, ...(models.length ? { models } : {}) }, lib);
}

/** O mestre transforma o animal à mão (evento da história); os modelos dados por talento continuam. */
export async function setModels(ally, ids) {
	const lib = await library();
	const owner = ownerOf(ally);
	const plan = owner && readPlan(owner);
	const given = plan?.levels.length ? alliesOf(plan, lib).find((s) => s.key === allyLink(ally).key)?.models ?? [] : [];
	const own = readPlan(ally);
	await ally.update({ "flags.trpg.ally.models": ids.filter((id) => !given.includes(id)) });
	await changeAlly(ally, own, [...new Set([...given, ...ids])], own.race.choices.especie, lib);
	if (owner) await syncHp(owner, ally, lib.races.find((r) => r.id === allyLink(ally).species));
}

/** Hook updateActor: só no computador de quem mudou a ficha do dono. */
export function followOwner(actor, changed, _options, userId) {
	if (userId !== game.user.id || allyLink(actor)) return;
	const flags = changed?.flags?.trpg ?? {};
	if (!("plano" in flags) && changed?.system?.attributes?.hp?.max === undefined) return;
	void syncAllies(actor).catch((err) => console.error("TRPG | aliados", err));
}

/** Hooks de ficha: a faixa "Aliados" da ficha aberta do dono mostra os PV e o nível de agora. */
export function refreshOwner(actor) {
	const sheet = ownerOf(actor)?.sheet;
	if (sheet?.rendered) void sheet.render();
}

/** Solta o vínculo: a ficha continua existindo, só deixa de acompanhar o dono. */
export const releaseAlly = (ally) => ally.update({ "flags.trpg.ally": null });

/* ---- Morte ---- */

/** O aliado morreu: o dono fica atordoado por 1d4 rodadas (p. 54, 63 e 68). Um clique aplica. */
export async function allyDied(ally) {
	const owner = ownerOf(ally);
	if (!owner) return;
	const { kind } = allyLink(ally);
	noteDiary(owner, { k: "ally", name: `${ally.name} morreu` });
	await foundry.documents.ChatMessage.create({
		speaker: foundry.documents.ChatMessage.getSpeaker({ actor: owner }),
		...(owner.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }),
		content: `<div class="trpg-ally-card"><p><i class="fas fa-heart-crack" aria-hidden="true"></i> <strong>${esc(ally.name)}</strong> morreu. <strong>${esc(owner.name)}</strong> fica atordoado por 1d4 rodadas.</p><p>${KINDS[kind]?.lost ?? ""}</p><button type="button" data-trpg-ally-stun="${esc(owner.uuid)}"><i class="fas fa-dice" aria-hidden="true"></i> Rolar e aplicar</button></div>`,
	});
}
/** Botão do cartão da morte. */
export function bindAllyCard(html) {
	for (const btn of html?.querySelectorAll?.("[data-trpg-ally-stun]") ?? []) btn.addEventListener("click", async (ev) => {
		ev.preventDefault();
		const owner = await fromUuid(btn.dataset.trpgAllyStun);
		if (!owner?.isOwner) return ui.notifications.warn("Só o mestre ou o dono da ficha aplica.");
		btn.disabled = true;
		if (owner.statuses?.has("atordoado")) return ui.notifications.info(`${owner.name} já está atordoado.`);
		const roll = await new foundry.dice.Roll("1d4").evaluate();
		await roll.toMessage({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor: owner }), flavor: "Atordoado: rodadas" });
		await applyCondition(owner, "atordoado", roll.total);
	});
}

/* ---- Janelas ---- */

const dialog = (o) => foundry.applications.api.DialogV2.prompt({ classes: ["dnd5e", "trpg-config-app", "trpg-ally-dialog"], rejectClose: false, ...o });
const radios = (name, options, picked) => `<div class="trpg-ally-choices">${options.map((o) => `<label><input type="radio" name="${name}" value="${esc(o.id)}"${o.id === picked ? " checked" : ""}> <span><strong>${esc(o.name)}</strong>${o.text ? `<small>${esc(o.text)}</small>` : ""}</span></label>`).join("")}</div>`;
const about = (r) => ({ id: r.id, name: r.name, text: `${{ tiny: "Mínimo", sm: "Pequeno", med: "Médio", lg: "Grande" }[r.size] ?? ""}, ${r.fixed ? "metade dos seus PV" : `chega no ${r.born ?? 1}º nível e sobe com você`}` });

/** "Chamar": escolhe o animal e o nome. Sem `key`, é um aliado à parte (ficha feita à mão ou presente do mestre). */
export async function callAlly(owner, key = null) {
	const lib = await library();
	const plan = readPlan(owner);
	const slot = key && plan ? alliesOf(plan, lib).find((s) => s.key === key) : null;
	if (key && !slot) return null;
	const animals = slot ? speciesOf(lib, slot.kind, slot.only, slot.effective) : lib.races.filter((r) => r.ally);
	const small = ["sm", "tiny"].includes(owner.system.traits?.size);
	const first = slot?.kind === "montaria" && small ? animals.find((r) => r.size === "med") ?? animals[0] : animals[0];
	const kinds = lib.races.find((r) => r.id === "familiar").traits.find((t) => t.id === "especie").options.filter((o) => !lib.off?.has(o.book));
	const familiar = animals.some((r) => r.fixed) && !slot?.species;
	const got = await dialog({
		window: { title: slot ? `Chamar: ${KINDS[slot.kind].name}` : "Ligar outro aliado", icon: `fas ${slot ? KINDS[slot.kind].icon : "fa-paw"}` },
		content: `${animals.length > 1 ? radios("species", animals.map(about), first.id) : `<p>${esc(about(animals[0]).name)}: ${esc(about(animals[0]).text)}.</p>`}
			${familiar ? `<div class="form-group" data-familiar><label>Bicho do familiar</label><div class="form-fields"><select name="especie">${kinds.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join("")}</select></div></div>` : ""}
			${slot ? "" : `<div class="form-group"><label>Nível</label><div class="form-fields"><input type="number" name="level" min="1" max="20" value="${Number(owner.system.details?.level) || 1}"></div></div>`}
			<div class="form-group"><label>Nome</label><div class="form-fields"><input type="text" name="name" placeholder="${esc(`${animals.length > 1 ? "Aliado" : animals[0].name} de ${owner.name}`)}" autofocus></div></div>`,
		render: (_ev, d) => {
			const form = (d.element ?? d).querySelector("form");
			const box = form?.querySelector("[data-familiar]");
			if (!box || !form.querySelector("[name=species]")) return;
			const show = () => { box.hidden = form.querySelector("[name=species]:checked")?.value !== "familiar"; };
			form.addEventListener("change", show); show();
		},
		ok: { label: "Criar ficha", icon: "fas fa-check", callback: (_ev, button) => Object.fromEntries(new FormData(button.form)) },
	});
	if (!got) return null;
	const species = got.species ?? animals[0].id;
	const especie = species === "familiar" ? slot?.species ?? got.especie : null;
	const ally = await requestAlly(owner, { key: key ?? `extra-${foundry.utils.randomID(6)}`, species, name: got.name, level: got.level, ...(especie ? { choices: { especie } } : {}), ...(slot ? {} : { manual: true }) });
	if (ally && openNeeds(readPlan(ally), lib).length) await (await import("./apps/wizard.js")).openWizard(ally, "complete");
	return ally;
}

/** O mestre escolhe os modelos que transformam o animal. */
export async function transformAlly(ally) {
	const lib = await library();
	const have = readPlan(ally)?.models ?? [];
	const got = await dialog({
		window: { title: `Transformar ${ally.name}`, icon: "fas fa-dragon" },
		content: `<p>Marque o que ele virou. Números, ataques e imunidades entram na ficha; ao desmarcar, saem.</p><div class="trpg-ally-choices">${lib.models.map((m) => `<label><input type="checkbox" name="${m.id}"${have.includes(m.id) ? " checked" : ""}> <span><strong>${esc(m.name)}</strong><small>${esc(`${m.source}, p. ${m.page}`)}</small></span></label>`).join("")}</div>`,
		ok: { label: "Aplicar", icon: "fas fa-check", callback: (_ev, button) => [...button.form.querySelectorAll("input:checked")].map((i) => i.name) },
	});
	if (!got) return;
	await setModels(ally, got);
	if (openNeeds(readPlan(ally), lib).length) await (await import("./apps/wizard.js")).openWizard(ally, "complete");
}
