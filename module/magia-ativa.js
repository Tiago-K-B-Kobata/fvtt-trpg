/**
 * Magias que mudam números ou prendem condições enquanto duram (Bênção, Armadura Arcana, Imobilizar Pessoa…).
 * flags.trpg.buff da magia:
 *   { who, fx, foes, cond, onPass, options, pick, rounds, once, endsOnAttack, cancels, hp, pool, fade, note }
 *   who:    "eu" | "alvo" | "aliados" | "inimigos" | "todos" (aliados recebem fx, inimigos recebem foes)
 *   fx:     efeitos do formato dos livros (module/efeitos.js); cond: condições; onPass: { cond, rounds } de quem passou
 *   options: escolha ao aplicar ({ id, label, fx, cond }); pick: "weapon" → escolhe a arma do alvo
 *   once:   some depois da primeira rolagem que usar; endsOnAttack: some quando o alvo ataca (Invisibilidade)
 *   cancels: nomes que se anulam (Bênção × Perdição); hp: PV que entram e saem com a magia (Vigor do Urso)
 *   pool:   dano que absorve até acabar; fade: quanto o bônus cai a cada ataque que erra (Reflexos)
 * Vira um efeito ativo no alvo com flags.trpg = { fx, spell, magic: { name, level, dc, caster } }: a ficha soma sozinha,
 * o combate conta as rodadas (condition-effects.js) e tirar o efeito tira tudo.
 */
import { durationData, parseRD } from "./combat-rules.js";
import { conditionImmune } from "./defesas.js";
import { ABILITY_NAMES, SKILL_NAMES } from "./livros.js";
import { CONDITIONS } from "./rules.js";

const UNITS = { round: 1, minute: 10, hour: 600, day: 14400, week: 100800, month: 432000, year: 5256000 };
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
export const HARMFUL = (b) => b.who === "inimigos" || Boolean(b.harm);

/** Rodadas que dura: a da magia, ou a própria do efeito. 0 = até alguém tirar. */
export function buffRounds(item, buff, times = 1) {
	if (buff.rounds !== undefined && buff.rounds !== null && buff.rounds !== "") return Number.isFinite(Number(buff.rounds)) ? Number(buff.rounds) * times : buff.rounds; // dado: rola ao aplicar
	const d = item.system?.duration ?? {};
	return Math.floor((Number(d.value) || 0) * (UNITS[d.units] ?? 0) * times);
}

/** Quem recebe: [{ actor, side }]; side "foe" recebe `foes`. Sem alvo marcado, magia boa cai em quem lançou. */
export function buffTargets(buff, { caster, targets = [], nearby = [] }) {
	const foe = (t) => t.disposition !== undefined && caster?.disposition !== undefined && t.disposition !== caster.disposition;
	if (buff.who === "eu") return caster ? [{ ...caster, side: "" }] : [];
	if (["aliados", "inimigos", "todos"].includes(buff.who)) {
		const pool = targets.length ? targets : nearby;
		const list = pool.map((t) => ({ ...t, side: foe(t) ? "foe" : "" }));
		if (buff.who === "todos") return list;
		// Marcou à mão: vale a escolha da pessoa, sem filtrar por lado
		if (targets.length) return list.map((t) => ({ ...t, side: "" }));
		return list.filter((t) => (buff.who === "inimigos") === (t.side === "foe")).map((t) => ({ ...t, side: "" }));
	}
	if (targets.length) return targets.map((t) => ({ ...t, side: "" }));
	return caster && !HARMFUL(buff) ? [{ ...caster, side: "" }] : [];
}

/**
 * O efeito ativo para este alvo, ou null se ele não recebe nada (passou no teste).
 * @param {object} o  { item, buff, option, weapon, side, passed, rounds, caster: uuid, dc, combat }
 */
export function buildEffect({ item, buff, option = null, weapon = "", side = "", passed = false, rounds = 0, caster = null, dc = 0, combat = null }) {
	if (passed && !buff.onPass) return null;
	const src = passed ? buff.onPass : option ? { ...buff, fx: [...(buff.fx ?? []), ...(option.fx ?? [])], cond: [...(buff.cond ?? []), ...(option.cond ?? [])] } : buff;
	const fx = side === "foe" ? buff.foes ?? [] : src.fx ?? [];
	const cond = side === "foe" ? [] : src.cond ?? [];
	if (!fx.length && !cond.length && !buff.note) return null;
	const n = passed ? Number(buff.onPass.rounds) || 1 : rounds;
	const keep = Object.fromEntries(["once", "endsOnAttack", "pool", "fade", "hp"].filter((k) => buff[k] !== undefined && !passed).map((k) => [k, option?.[k] ?? buff[k]]));
	const name = `${item.name}${option ? ` (${option.label})` : weapon ? ` (${weapon})` : ""}`;
	return {
		name, img: item.img || "icons/svg/aura.svg", statuses: cond,
		description: buff.note ? `<p>${esc(buff.note)}</p>` : "",
		...(n > 0 ? durationData(n, combat) : {}),
		flags: { trpg: { fx, spell: item.isSpellLike !== false, ...(weapon ? { choice: weapon } : {}), ...keep, magic: { name: item.name, level: Number(item.system?.level) || 0, dc, ...(dc && HARMFUL(buff) && item.system?.save?.ability ? { save: item.system.save.ability } : {}), caster, cancels: buff.cancels ?? [], ...(item.isSpellLike === false ? { mundane: true } : {}) } } },
	};
}

const NAMES = {
	all: "tudo", attack: "ataques", "attack.melee": "ataques corpo a corpo", "attack.ranged": "ataques à distância", damage: "dano", "damage.melee": "dano corpo a corpo", "damage.ranged": "dano à distância", "damage.spell": "dano de magia",
	save: "resistências", "save.fortitude": "Fortitude", "save.reflex": "Reflexos", "save.will": "Vontade", skill: "perícias", ability: "testes de habilidade", maneuver: "manobras", "dc.spell": "CD de magias",
};
const ENERGY = { acid: "ácido", fire: "fogo", cold: "frio", lightning: "eletricidade", thunder: "sônico", necrotic: "energia negativa" };
const MOVE = { walk: "de deslocamento", climb: "de escalada", swim: "de natação", fly: "de voo", burrow: "de escavação" };
const signed = (v) => (typeof v === "number" ? `${v < 0 ? "−" : "+"}${String(Math.abs(v)).replace(".", ",")}` : `+${v}`);
const join = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l.at(-1)}` : l[0]);

/** O que o efeito faz, curto: "Paralisado", "+2 na CA", "+1 em ataques, +1 em resistências (contra medo)". */
export function effectText(data) {
	const out = [...(data.statuses ?? [])].map((id) => CONDITIONS[id]?.label ?? id);
	const same = new Map(); // mesmo valor e mesma situação numa frase só
	for (const e of data.flags?.trpg?.fx ?? []) {
		const [kind, sub] = e.target.split(".");
		const name = NAMES[e.target] ?? ABILITY_NAMES[e.target] ?? (kind === "skill" ? SKILL_NAMES[sub] ?? sub : "");
		const fixed = kind === "ac" ? `${signed(e.value)} na CA` : kind === "rd" ? `RD ${e.value}${e.unless ? `/${e.unless}` : ""}` : kind === "re" ? `RE ${e.value} a ${ENERGY[sub] ?? sub}` : kind === "imm" ? `imune a ${ENERGY[sub] ?? sub}`
			: kind === "speed" ? `${signed(e.value)}m ${MOVE[sub] ?? "de deslocamento"}` : kind === "size" ? `tamanho ${signed(e.value)}` : kind === "conceal" ? `camuflagem ${e.value}%` : kind === "fastHeal" ? `cura acelerada ${e.value}` : kind === "rm" ? `resistência a magia ${signed(e.value)}` : "";
		if (!name && !fixed) continue;
		const key = fixed || `${signed(e.value)}|${e.when ?? ""}`;
		same.set(key, { value: e.value, when: e.when, fixed, names: [...(same.get(key)?.names ?? []), name] });
	}
	for (const { value, when, fixed, names } of same.values()) out.push(`${fixed || `${signed(value)} em ${join(names)}`}${when ? ` (${when})` : ""}`);
	return out.join(", ");
}

const magicOf = (fx) => fx.flags?.trpg?.magic;
/** Efeitos que saem quando este entra: o mesmo nome (não soma consigo) e os que se anulam. */
export function replacedBy(effects, data) {
	const m = data.flags.trpg.magic;
	return [...effects].filter((e) => { const o = magicOf(e); return o && (o.name === m.name ? e.name === data.name || !data.flags.trpg.choice : m.cancels.includes(o.name) || (o.cancels ?? []).includes(m.name)); });
}

/** Magias ativas numa criatura, da mais alta para a mais baixa (para Dissipar Magia). */
export function activeMagic(effects) {
	return [...(effects ?? [])].filter((e) => !e.disabled && !magicOf(e)?.mundane && (magicOf(e) || e.flags?.trpg?.active || e.flags?.trpg?.dot?.save?.kind === "spell"))
		.map((e) => { const m = magicOf(e) ?? e.flags.trpg.active ?? {}, level = Number(m.level) || 0; return { effect: e, name: e.name, level, dc: m.dc || 10 + level }; })
		.sort((a, b) => b.level - a.level);
}

/** Bônus do teste de dissipar: o de Vontade, no máximo +10 (+20 na Maior). */
export const dispelBonus = (will, greater = false) => Math.min(Number(will) || 0, greater ? 20 : 10);

/** O dano absorvido gasta a reserva (Pele Rochosa, Proteção contra Energia). @returns {null|{left:number}} */
export function drainPool(flags, absorbed) {
	if (!(flags?.pool > 0) || !(absorbed > 0)) return null;
	return { left: Math.max(0, flags.pool - absorbed) };
}

/* -------------------------------------------- */
/*  No Foundry                                  */
/* -------------------------------------------- */

const NEAR = 9; // metros das magias "aliados/inimigos dentro de 9m"
const setting = (key) => { try { return game.settings.get("trpg", key); } catch { return undefined; } };
const gmIds = () => game.users.filter((u) => u.isGM).map((u) => u.id);
const say = (actor, content) => foundry.documents.ChatMessage.create({ ...(actor.hasPlayerOwner ? {} : { whisper: gmIds() }), speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), content });
const plural = (n, s) => `${n} ${s}${n === 1 ? "" : "s"}`;
export const durationText = (n) => (!(n > 0) ? "até alguém tirar" : n < 10 ? plural(n, "rodada") : n < 600 ? plural(Math.round(n / 10), "minuto") : n < 14400 ? plural(Math.round(n / 600), "hora") : plural(Math.round(n / 14400), "dia"));

const asTarget = (t) => ({ name: t.name, actor: t.actor, disposition: t.document?.disposition, uuid: t.document?.uuid, img: t.document?.texture?.src ?? t.actor.img });

/** Criaturas a até 9m de quem lançou, pelo mapa. */
function nearbyOf(token) {
	if (!token) return [];
	const dist = (t) => { try { return canvas.grid.measurePath([token.center, t.center]).distance; } catch { return Infinity; } };
	return canvas.tokens.placeables.filter((t) => t.actor && (t === token || dist(t) <= NEAR)).map(asTarget);
}

/** Janela única para o que a magia deixa escolher: a versão e a arma. undefined = fechou. */
async function askChoices(item, buff, weapons) {
	if (!buff.options && !(buff.pick === "weapon" && weapons.length > 1)) return { option: null, weapon: weapons[0] ?? "" };
	const select = (name, label, list) => `<div class="form-group"><label>${label}</label><div class="form-fields"><select name="${name}">${list.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}</select></div></div>`;
	const picked = await foundry.applications.api.DialogV2.prompt({
		window: { title: item.name }, classes: ["dnd5e", "trpg-config-app"], rejectClose: false,
		content: (buff.options ? select("option", "Efeito", buff.options.map((o) => [o.id, o.label])) : "") + (weapons.length > 1 ? select("weapon", "Arma", weapons.map((w) => [w, w])) : ""),
		ok: { label: "Aplicar", icon: "fas fa-check", callback: (_e, b) => ({ option: b.form.elements.option?.value, weapon: b.form.elements.weapon?.value }) },
	});
	if (!picked) return undefined;
	return { option: buff.options?.find((o) => o.id === picked.option) ?? null, weapon: picked.weapon ?? weapons[0] ?? "" };
}

/** Botão "Aplicar efeito" do cartão. O jogador que não controla o alvo pede ao mestre conectado. */
export async function requestBuff(item, { cardId = null } = {}) {
	const buff = item.flags?.trpg?.buff;
	if (!buff) return;
	const token = item.actor.getActiveTokens?.()[0];
	const caster = token ? asTarget(token) : { name: item.actor.name, actor: item.actor, img: item.actor.img };
	const marked = [...(game.user?.targets ?? [])].filter((t) => t.actor).map(asTarget);
	const who = buffTargets(buff, { caster, targets: marked, nearby: nearbyOf(token) });
	if (!who.length) return void ui.notifications.warn("Marque o alvo (T) antes de aplicar.");
	const weapons = buff.pick === "weapon" ? who[0].actor.items.filter((i) => i.type === "weapon" && i.system.equipped).map((i) => i.name) : [];
	if (buff.pick === "weapon" && !weapons.length) return void ui.notifications.warn(`${who[0].name} não tem arma em uso.`);
	const choice = await askChoices(item, buff, weapons);
	if (!choice) return;
	const rounds = buffRounds(item, choice.option?.rounds !== undefined ? choice.option : buff, item.metaEffects?.duration ?? 1);
	const { lastSaveFor } = await import("./target-results.js");
	const list = [];
	for (const t of who) {
		const n = typeof rounds === "string" ? (await new foundry.dice.Roll(rounds).evaluate()).total : rounds;
		const passed = Boolean(item.hasSave && lastSaveFor(item.id, t.actor.uuid, cardId, t.uuid)?.success);
		let data = buildEffect({ item, buff, ...choice, side: t.side, passed, rounds: n, caster: item.actor.uuid, dc: Number(item.system.save?.dc) || 10 + (Number(item.system.level) || 0), combat: game.combat });
		// Imune à condição (paralisia num morto-vivo): ela não entra; sem mais nada, o efeito não pega
		const pre = data?.statuses?.filter((id) => conditionImmune(t.actor, id)) ?? [];
		if (pre.length) { data.statuses = data.statuses.filter((id) => !pre.includes(id)); if (!data.statuses.length && !data.flags.trpg.fx.length) data = null; }
		list.push({ uuid: t.actor.uuid, name: t.name, img: t.img, harm: HARMFUL(buff) || t.side === "foe", data, rounds: passed ? Number(buff.onPass?.rounds) || 1 : n });
	}
	const msg = { type: "buff", title: item.name, list };
	if (who.every((t) => t.actor.isOwner)) return applyBuffs(msg);
	if (!game.users.activeGM) return void ui.notifications.warn("É preciso um mestre conectado para aplicar neste alvo.");
	game.socket.emit("system.trpg", msg, { recipients: [game.users.activeGM.id] });
}

async function applyBuffs({ title, list }) {
	const rows = [];
	for (const e of list) {
		const actor = await fromUuid(e.uuid);
		if (!actor) continue;
		if (!e.data) { rows.push({ name: e.name, img: e.img, rollText: "Passou no teste", outcome: "Sem efeito", outcomeIcon: "fa-shield-halved", cls: "is-good" }); continue; }
		const out = replacedBy(actor.effects, e.data);
		for (const fx of out) await fx.delete();
		// Magias que se anulam: as duas somem
		const annulled = out.some((fx) => magicOf(fx).name !== e.data.flags.trpg.magic.name);
		if (!annulled) {
			const hp = e.data.flags.trpg.hp ? Math.floor(Number(foundry.dice.Roll.safeEval(foundry.dice.Roll.replaceFormulaData(String(e.data.flags.trpg.hp), { nivel: Number(actor.system.details?.level) || 1 }))) || 0) : 0;
			if (hp) { e.data.flags.trpg.hp = hp; await changeHp(actor, hp); }
			await actor.createEmbeddedDocuments("ActiveEffect", [e.data]);
		}
		rows.push({ name: e.name, img: e.img, rollText: effectText(e.data) || "Anotado na ficha", note: e.data.name === title ? "" : e.data.name.slice(title.length).trim().replace(/^\(|\)$/g, ""), outcome: annulled ? "Uma anulou a outra" : durationText(e.rounds), outcomeIcon: annulled ? "fa-ban" : "fa-hourglass-half", cls: e.harm ? "is-bad" : "is-good" });
	}
	const { postResults } = await import("./target-results.js");
	if (rows.length) await postResults({ speaker: {}, data: { kind: "save", icon: "fa-wand-sparkles", title: `${title}: efeito`, rows }, flags: { targetResults: { type: "buff" } } });
}

/** PV que entram e saem com a magia (Vigor do Urso): mexe no máximo temporário e no atual juntos. */
async function changeHp(actor, n) {
	const hp = actor.system.attributes.hp;
	await actor.update({ "system.attributes.hp.tempmax": (Number(hp.tempmax) || 0) + n, "system.attributes.hp.value": (Number(hp.value) || 0) + n });
}

/** Hook deleteActiveEffect: os PV da magia saem junto. Só no computador de quem apagou. */
export async function magicGone(fx, _options, userId) {
	if (userId !== game.user.id || !(Number(fx.flags?.trpg?.hp) > 0) || !magicOf(fx)) return;
	await changeHp(fx.parent, -Number(fx.flags.trpg.hp));
}

/** Hook deleteActiveEffect: acabou a concentração (falhou, soltou ou lançou outra) → os efeitos daquela magia acabam em todos (p. 148). As invocações são com summonGone. */
export async function concentrationGone(fx) {
	const c = fx.flags?.trpg?.concentration, by = fx.parent?.uuid;
	if (!c || !by || !game.users.activeGM?.isSelf) return;
	const loose = [...(game.scenes ?? [])].flatMap((s) => [...s.tokens].filter((t) => !t.actorLink && t.delta?._source?.effects?.length).map((t) => t.actor));
	// A lista é tirada antes de apagar: o efeito que o novo lançamento criar depois não entra
	const gone = [...game.actors, ...loose].flatMap((a) => [...(a?.effects ?? [])].filter((e) => { const m = magicOf(e); return m && !e.flags.trpg.summon && m.caster === by && m.name === c.name; }));
	for (const e of gone) await e.delete();
}

/** Usou a magia de uma vez só (Orientação, Ataque Certeiro) ou atacou invisível: o efeito acaba. */
export async function spendOnce(actor, situations = [], attacked = false) {
	for (const fx of [...(actor?.effects ?? [])]) {
		const f = fx.flags?.trpg;
		if (!magicOf(fx)) continue;
		if ((attacked && f.endsOnAttack) || (f.once && situations?.some((id) => id?.startsWith?.(`${fx.id}.`)))) await fx.delete();
	}
}

/** Reflexos: cada ataque que erra apaga uma imagem. */
export async function fadeOnMiss(actor) {
	const fx = [...(actor?.effects ?? [])].find((e) => e.flags?.trpg?.fade && !e.disabled);
	if (!fx) return;
	if (!actor.isOwner) return void (game.users.activeGM && game.socket.emit("system.trpg", { type: "fade", uuid: actor.uuid }, { recipients: [game.users.activeGM.id] }));
	const list = fx.flags.trpg.fx.map((e) => (e.target === "ac" ? { ...e, value: e.value - fx.flags.trpg.fade } : e));
	if (list.some((e) => e.target === "ac" && e.value > 0)) await fx.update({ "flags.trpg.fx": list });
	else await fx.delete();
}

/** Quanto as proteções com reserva ainda absorvem: { rd, immune: { tipo: n } }. Defesa própria do alvo não tem limite. */
export function poolLimits(actor) {
	const out = { immune: {} }, list = [...(actor?.effects ?? [])].filter((e) => !e.disabled && Array.isArray(e.flags?.trpg?.fx)), has = (e, target) => e.flags.trpg.fx.some((x) => x.target === target), own = actor?.system?.traits?.di?.value ?? [];
	for (const fx of list) {
		const { pool, fx: parts } = fx.flags.trpg; if (!(pool > 0)) continue;
		for (const { target } of parts) {
			if (target === "rd") { const base = Math.max(0, ...parseRD(actor.flags?.trpg?.rd ?? "").map((r) => r.value)); out.rd = Math.max(out.rd ?? 0, pool, base); }
			else if (target.startsWith("imm.")) { const type = target.slice(4); if (![...own].includes(type) && !list.some((e) => !(e.flags.trpg.pool > 0) && has(e, target))) out.immune[type] = Math.max(out.immune[type] ?? 0, pool); }
		}
	}
	return out;
}

/** Pele Rochosa e Proteção contra Energia: o que absorveram sai da reserva. @param {{rd:number, immune:object}} r @returns o que o "Desfazer" devolve */
export async function usePools(actor, r) {
	const used = [];
	for (const fx of [...(actor?.effects ?? [])]) {
		const f = fx.flags?.trpg;
		if (!(f?.pool > 0)) continue;
		const absorbed = f.fx.reduce((s, e) => s + (e.target === "rd" ? Number(r.rd) || 0 : e.target.startsWith("imm.") ? Number(r.immune?.[e.target.slice(4)]) || 0 : 0), 0);
		const left = drainPool(f, absorbed)?.left;
		if (left === undefined) continue;
		used.push({ uuid: fx.uuid, pool: f.pool - left, actor: actor.uuid, ...(left > 0 ? {} : { data: fx.toObject?.() ?? null }) });
		if (left > 0) await fx.update({ "flags.trpg.pool": left });
		else { await fx.delete(); await say(actor, `<p><i class="fas fa-shield-halved" aria-hidden="true"></i> <strong>${esc(fx.name)}</strong> absorveu tudo o que podia e acabou em <strong>${esc(actor.name)}</strong>.</p>`); }
	}
	return used;
}

const IN_ROUNDS = { seconds: 1 / 6, minutes: 10, hours: 600, days: UNITS.day, weeks: UNITS.week, months: UNITS.month, years: UNITS.year };
/** Descanso: magia que dura menos de um dia já acabou. */
export async function clearShortMagic(actor) {
	for (const fx of [...(actor.effects ?? [])]) {
		if (fx.flags?.trpg?.concentration) { await fx.delete(); continue; } // ninguém se concentra dormindo
		const n = Number(fx.duration?.value ?? 0) * (IN_ROUNDS[fx.duration?.units] ?? 1);
		if ((magicOf(fx) || fx.flags?.trpg?.concentration) && n > 0 && n < UNITS.day) await fx.delete();
	}
}

/* ---- Lançar: guarda aberta e concentração ---- */

const hasFeat = (actor, re) => [...(actor?.items ?? [])].some((i) => i.type === "feat" && re.test(i.name));

/** Quem lança magia em combate fica desprevenido até o próximo turno (p. 146). */
export async function castGuard(item) {
	const actor = item.actor;
	if (setting("castFlatFooted") === false || !game.combat?.started || ["free", "reaction", "", undefined].includes(item.system.activation?.type)) return;
	if (hasFeat(actor, /^magias? em combate/i) || actor.statuses?.has("desprevenido") || ![...game.combat.combatants].some((c) => c.actor?.uuid === actor.uuid)) return;
	const { applyCondition } = await import("./condition-effects.js");
	await applyCondition(actor, "desprevenido", 1);
}

/** Magia de concentração: prende o aviso em quem lançou; lançar outra de concentração troca. */
export async function startConcentration(item) {
	if (!item.flags?.trpg?.concentration) return;
	for (const fx of [...item.actor.effects].filter((e) => e.flags?.trpg?.concentration)) await fx.delete();
	await item.actor.createEmbeddedDocuments("ActiveEffect", [{
		name: `Concentrando: ${item.name}`, img: item.img || "icons/svg/eye.svg", description: "<p>Uma ação padrão por rodada para manter. Tire este efeito para encerrar.</p>",
		flags: { trpg: { concentration: { name: item.name, level: Number(item.system.level) || 0 } } },
	}]);
}

/** Levou dano concentrado: botão do teste de Vontade, CD 10 + dano + nível da magia (p. 148). */
export async function concentrationCheck(actor, damage) {
	const fx = [...(actor?.effects ?? [])].find((e) => e.flags?.trpg?.concentration);
	if (!fx) return;
	const c = fx.flags.trpg.concentration;
	const dc = 10 + damage + c.level;
	await say(actor, `<div class="trpg-bleeding"><p><i class="fas fa-brain" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> levou ${damage} de dano concentrado em ${esc(c.name)}. Vontade CD ${dc}: se falhar, a magia acaba.</p>
		<button type="button" data-trpg-conc="${esc(actor.uuid)}" data-dc="${dc}"><i class="fas fa-dice-d20" aria-hidden="true"></i> Testar Vontade</button></div>`);
}

export async function rollConcentration(actor, dc) {
	if (!actor?.isOwner) return void ui.notifications.warn("Só o dono da ficha ou o mestre rola este teste.");
	const fx = [...actor.effects].find((e) => e.flags?.trpg?.concentration);
	if (!fx) return void ui.notifications.info(`${actor.name} já não está concentrado.`);
	const roll = await actor.rollAbilitySave("will", { targetValue: dc });
	if (!roll) return;
	const { naturalD20 } = await import("./target-results.js");
	const nat = naturalD20(roll);
	const kept = nat === 20 || (nat !== 1 && roll.total >= dc);
	if (!kept) await fx.delete();
	await say(actor, `<p><i class="fas fa-brain" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> ${kept ? "manteve a concentração" : `perdeu a concentração: ${esc(fx.flags.trpg.concentration.name)} acabou`}.</p>`);
}

export function bindConcentration(html) {
	for (const btn of html?.querySelectorAll?.("[data-trpg-conc]") ?? []) {
		btn.addEventListener("click", async (ev) => {
			ev.preventDefault();
			btn.disabled = true;
			try { await rollConcentration(await fromUuid(btn.dataset.trpgConc), Number(btn.dataset.dc)); } finally { btn.disabled = false; }
		});
	}
}

/* ---- Dissipar Magia (p. 178) ---- */

export async function requestDispel(item) {
	const targets = [...(game.user?.targets ?? [])].filter((t) => t.actor);
	if (!targets.length) return void ui.notifications.warn("Marque o alvo (T) para dissipar.");
	const msg = { type: "dispel", title: item.name, bonus: dispelBonus(item.actor.system.saves?.will?.save, /maior/i.test(item.name)), uuids: targets.map((t) => t.actor.uuid) };
	if (targets.every((t) => t.actor.isOwner)) return dispel(msg);
	if (!game.users.activeGM) return void ui.notifications.warn("É preciso um mestre conectado para dissipar neste alvo.");
	game.socket.emit("system.trpg", msg, { recipients: [game.users.activeGM.id] });
}

async function dispel({ title, bonus, uuids }) {
	const rows = [];
	for (const uuid of new Set(uuids)) {
		const actor = await fromUuid(uuid);
		if (!actor) continue;
		const list = activeMagic(actor.effects);
		if (!list.length) rows.push({ name: actor.name, img: actor.img, rollText: "Nenhuma magia ativa anotada", outcome: "Nada", outcomeIcon: "fa-minus", cls: "" });
		for (const m of list) {
			const total = (await new foundry.dice.Roll("1d20").evaluate()).total + bonus;
			const gone = total >= m.dc;
			if (gone) await m.effect.delete();
			rows.push({ name: `${m.name}`, img: actor.img, rollText: `${actor.name}: Vontade ${total}`, vsText: `contra CD ${m.dc}`, outcome: gone ? "Dissipada" : "Resistiu", outcomeIcon: gone ? "fa-check" : "fa-xmark", cls: gone ? "is-good" : "is-bad" });
		}
	}
	const { postResults } = await import("./target-results.js");
	await postResults({ speaker: {}, data: { kind: "save", icon: "fa-wand-magic", title, rows }, flags: { targetResults: { type: "dispel" } } });
}

/** Pedidos do jogador recebidos pelo mestre ativo. */
export async function onMagicSocket(msg) {
	if (msg.type === "buff") return applyBuffs(msg);
	if (msg.type === "dispel") return dispel(msg);
	if (msg.type === "fade") return fadeOnMiss(await fromUuid(msg.uuid));
}
