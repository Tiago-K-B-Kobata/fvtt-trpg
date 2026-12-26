/**
 * O que a criatura é e aguenta: imunidades, vulnerabilidades, corpo (incorpóreo, morto-vivo), cura acelerada e
 * sangramento (Básico p. 228, 239 e 277). A primeira parte são regras puras; a segunda liga no combate.
 */
import { ENERGY, durationOf, energyIn, isNewTurn } from "./combat-rules.js";
import { applyCondition } from "./condition-effects.js";

const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const textOf = (trait) => plain(trait?.custom);

/** Tipos de uma lista da ficha (marcados + texto livre). */
function typesOf(trait) {
	const out = new Set(trait?.value ?? []);
	for (const chunk of textOf(trait).split(/[;,/\n]+| e /)) {
		const type = energyIn(chunk);
		if (type) out.add(type);
		if (/essencia/.test(chunk)) out.add("force");
		if (/fisic/.test(chunk)) out.add("physical");
	}
	return out;
}

/** @returns {{immune:Set<string>, vulnerable:Set<string>, undead:boolean, incorporeal:boolean, critImmune:boolean}} */
export function defenseProfile(actor) {
	const t = actor?.system?.traits ?? {};
	const has = (key) => Boolean(actor?.bookEffects?.active?.([key])?.length);
	const immune = typesOf(t.di);
	for (const type of ENERGY) if (has(`imm.${type}`)) immune.add(type);
	return {
		immune,
		vulnerable: typesOf(t.dv),
		undead: actor?.system?.details?.type?.value === "mortoVivo" || Boolean(actor?.flags?.trpg?.undead),
		incorporeal: Boolean(actor?.statuses?.has?.("incorporeo")),
		critImmune: has("imm.critico") || /critico/.test(`${textOf(t.ci)} ${textOf(t.di)}`),
	};
}

const COND_WORDS = { atordoado: /atordoa/, pasmo: /atordoa/, paralisado: /paralisi/, fatigado: /fadiga/, exausto: /fadiga/, inconsciente: /\bsono\b/, fascinado: /encantament/, enjoado: /doenca|enjoo/, abalado: /\bmedo\b/, apavorado: /\bmedo\b/, caido: /\bcaid/ };
const BODILESS = ["atordoado", "pasmo", "paralisado", "fatigado", "exausto", "fascinado"]; // construtos e mortos-vivos (p. 279 e 298)
/** A criatura é imune a esta condição, pelo tipo ou pelo que está escrito nas imunidades? */
export function conditionImmune(actor, id) {
	const type = actor?.flags?.trpg?.undead ? "mortoVivo" : actor?.system?.details?.type?.value;
	if (["construto", "mortoVivo"].includes(type) && BODILESS.includes(id)) return true;
	return Boolean(COND_WORDS[id]?.test(textOf(actor?.system?.traits?.ci)));
}

/** "5/ácido ou fogo" → { value: 5, except: ["acid", "fire"] }. */
export function parseFastHealing(text) {
	const m = plain(text).match(/(\d+)\s*(?:\/\s*(.*))?$/);
	const value = m ? parseInt(m[1]) : 0;
	return value > 0 ? { value, except: (m[2] ?? "").split(/\s+ou\s+|\s+e\s+|[,;/]/).map(energyIn).filter(Boolean) } : null;
}

/**
 * PV que a cura acelerada devolve neste turno.
 * @param {number} [blocked]  PV perdidos para o que ela não recupera
 * @param {number} [cap]      limite opcional do mestre: total até descansar; `healed` é o que já curou
 */
export function fastHealing({ value = 0, hp = 0, max = 0, blocked = 0, dead = false, cap = null, healed = 0 }) {
	if (dead) return 0;
	const room = max - blocked - hp;
	return Math.max(0, Math.min(value, room, cap === null ? Infinity : cap - healed));
}

/** Condições que mudam com os PV: cair com 0 ou menos; estancar com qualquer cura; acordar com 1 ou mais. */
export function vitalConditions({ before, now, state, bleeds = true, wasDead = false }) {
	if (state === "ok") return { add: [], remove: before <= 0 ? ["sangrando", "inconsciente"] : [] };
	if (state === "morto") return { add: [], remove: before <= 0 ? ["sangrando"] : [] };
	if (before > 0) return { add: ["inconsciente", ...(bleeds ? ["sangrando"] : [])], remove: [] };
	return { add: wasDead ? ["inconsciente"] : [], remove: now > before ? ["sangrando"] : [] }; // voltou da morte ainda negativo: desmaiado
}

export const BLEED_DC = 15;
export const bleedOutcome = (total) => (total >= BLEED_DC ? "estabilizou" : "perde");

/* -------------------------------------------- */
/*  No combate                                  */
/* -------------------------------------------- */

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const setting = (key) => { try { return game.settings.get("trpg", key); } catch { return undefined; } };

function post(actor, content) {
	return foundry.documents.ChatMessage.create({
		...(actor.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }), // NPC: segredo do mestre
		speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
		content,
	});
}

/** Construto e morto-vivo não sangram; o mestre escolhe se NPC sangra ou só cai. */
export function bleeds(actor) {
	const mode = setting("bleeding") ?? "all";
	if (mode === "off" || ["construto", "mortoVivo"].includes(actor.system?.details?.type?.value) || defenseProfile(actor).undead) return false;
	return mode === "all" || Boolean(actor.hasPlayerOwner);
}

/** Efeito com causa própria (magia, veneno, habilidade em 0, prazo em rodadas): recuperar PV não o tira. */
const ownCause = (fx) => { const f = fx.flags?.trpg ?? {}; return Boolean(f.magic || f.abilityZero || f.hazard || f.dot) || durationOf(fx).rounds > 0; };

/** Depois que os PV mudaram: liga ou tira Inconsciente e Sangrando. Roda no computador de quem fez a mudança. */
export async function syncVitals(actor, before, { nonlethal = false } = {}) {
	if (setting("autoVitals") === false) return;
	const hp = actor.system.attributes.hp;
	const { add, remove } = vitalConditions({ before, now: Number(hp.value) || 0, state: hp.state, bleeds: !nonlethal && bleeds(actor), wasDead: Number(hp.deathAt) < 0 && before <= hp.deathAt });
	for (const fx of [...actor.effects].filter((e) => remove.some((id) => e.statuses?.has?.(id)) && !ownCause(e))) await fx.delete();
	for (const id of add) if (!actor.statuses?.has(id)) await applyCondition(actor, id);
	if (before > 0 && (Number(hp.value) || 0) <= 0) await (await import("./poderes.js")).dropGuard(actor); // Medalhão de Lena
}

const lastTurn = new Map();

/** Hook updateCombat: no início do turno, cura acelerada age sozinha e quem sangra recebe o botão do teste. */
export async function tickVitals(combat, changed, options = {}) {
	if (!game.users.activeGM?.isSelf || !isNewTurn(lastTurn, combat, changed, options)) return;
	const actor = combat.combatant?.actor;
	if (!actor) return;
	const healed = await tickFastHealing(actor);
	if (!healed && actor.statuses?.has("sangrando") && setting("bleeding") !== "off") {
		await post(actor, `<div class="trpg-bleeding"><p><i class="fas fa-droplet" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> está sangrando com ${Number(actor.system.attributes.hp.value) || 0} PV. Teste de Constituição CD ${BLEED_DC}: se falhar, perde 1d4 PV.</p>
			<button type="button" data-trpg-bleed="${esc(actor.uuid)}"><i class="fas fa-dice-d20" aria-hidden="true"></i> Testar Constituição</button></div>`);
	}
}

async function tickFastHealing(actor) {
	const text = actor.getFastHealing?.();
	const rule = parseFastHealing(text);
	if (!rule || setting("fastHealing") === false) return 0;
	const hp = actor.system.attributes.hp;
	const max = (Number(hp.max) || 0) + (Number(hp.tempmax) || 0);
	const f = actor.flags?.trpg ?? {};
	const total = Number(f.fastHealed) || 0;
	const n = fastHealing({ value: rule.value, hp: Number(hp.value) || 0, max, blocked: Number(f.noFastHeal) || 0, dead: hp.state === "morto", cap: setting("fastHealingCap") ? max : null, healed: total });
	if (!n) return 0;
	await actor.applyDamage(n, -1);
	if (setting("fastHealingCap")) await actor.setFlag("trpg", "fastHealed", total + n);
	await post(actor, `<p><i class="fas fa-heart-pulse" aria-hidden="true"></i> Cura acelerada: <strong>${esc(actor.name)}</strong> recupera <strong>${n} PV</strong>.</p>`);
	return n;
}

/** Botões dos avisos deste arquivo: teste de sangramento e Fortitude do golpe de misericórdia. */
export function bindVitals(html) {
	for (const [sel, fn] of [["[data-trpg-bleed]", (b, a) => rollBleeding(a)], ["[data-trpg-coup]", (b, a) => rollCoup(a, Number(b.dataset.dc))]]) {
		for (const btn of html?.querySelectorAll?.(sel) ?? []) {
			btn.addEventListener("click", async (ev) => {
				ev.preventDefault();
				btn.disabled = true; // dois cliques não rolam duas vezes
				try { await fn(btn, await fromUuid(btn.dataset.trpgBleed ?? btn.dataset.trpgCoup)); } finally { btn.disabled = false; }
			});
		}
	}
}

/** Golpe de misericórdia (p. 227): quem sofreu o dano testa Fortitude, CD 10 + dano; se falhar, morre. */
export async function askCoup(actor, damage) {
	const dc = 10 + damage;
	await post(actor, `<div class="trpg-bleeding"><p><i class="fas fa-skull" aria-hidden="true"></i> Golpe de misericórdia: <strong>${esc(actor.name)}</strong> sofreu ${damage} de dano. Fortitude CD ${dc} ou morre.</p>
		<button type="button" data-trpg-coup="${esc(actor.uuid)}" data-dc="${dc}"><i class="fas fa-dice-d20" aria-hidden="true"></i> Testar Fortitude</button></div>`);
}

export async function rollCoup(actor, dc) {
	if (!actor?.isOwner) return ui.notifications.warn("Só o dono da ficha ou o mestre rola este teste.");
	const roll = await actor.rollAbilitySave("fortitude", { targetValue: dc });
	if (!roll) return null;
	const nat = roll.dice?.[0]?.total;
	const alive = nat === 20 || (nat !== 1 && roll.total >= dc);
	await post(actor, `<p><i class="fas ${alive ? "fa-shield-heart" : "fa-skull"}" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> ${alive ? "resistiu ao golpe de misericórdia" : "morreu com o golpe de misericórdia"}.</p>`);
	if (!alive) {
		const hp = actor.system.attributes.hp;
		const deathAt = Number(hp.deathAt) || -Math.ceil((Number(hp.max) || 0) / 2);
		if (hp.value > deathAt) await actor.update({ "system.attributes.hp.value": deathAt });
	}
	return alive;
}

/** Botão "Testar Constituição" do aviso de sangramento. */
export async function rollBleeding(actor) {
	if (!actor?.isOwner) return ui.notifications.warn("Só o dono da ficha ou o mestre rola este teste.");
	if (!actor.statuses?.has("sangrando")) return ui.notifications.info(`${actor.name} já não está sangrando.`);
	const roll = await actor.rollAbilityTest("con", { targetValue: BLEED_DC });
	if (!roll) return null;
	if (bleedOutcome(roll.total) === "estabilizou") {
		for (const fx of [...actor.effects].filter((e) => e.statuses?.has?.("sangrando"))) await fx.delete();
		await post(actor, `<p><i class="fas fa-shield-heart" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> estabilizou e parou de sangrar.</p>`);
		return "estabilizou";
	}
	const loss = await new foundry.dice.Roll("1d4").evaluate();
	await loss.toMessage({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor: "Sangramento: PV perdidos", ...(actor.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }) });
	await actor.applyDamage(loss.total, 1);
	return "perde";
}
