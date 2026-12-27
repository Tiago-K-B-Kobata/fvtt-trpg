/**
 * Perigos na mesa (Básico p. 84 e 235–238): venenos, doenças, armadilhas e ambiente. O mestre (ou o veneno na arma)
 * expõe os alvos; cada um testa, o efeito entra na ficha e o cartão desfaz tudo. Regras em data/livros/basico-perigos.json.
 * O que continua no corpo fica num efeito ativo com flags.trpg.hazard:
 *   { kind: "veneno"|"doenca", id, name, route, dc, save, fail, pass?, left?, unit?, wait?, cure?, streak, care?, magic?, extra?, onDamage? }
 *   fail/pass: { ability: {con:"1d6"}, damage: "1d12", cond: {id, rounds, text} }
 * Testado em trpg-preview/test/perigos.test.mjs.
 */
import { saveOutcome, isNewTurn } from "./combat-rules.js";
import { applyCondition } from "./condition-effects.js";
import { ABILITY_PT, healAbilities, hurtAbilities, lossText } from "./dano-habilidade.js";
import { conditionImmune, defenseProfile } from "./defesas.js";
import { snapshot, undoEntry } from "./desfazer.js";
import { applyDot } from "./dot.js";
import { CONDITIONS } from "./rules.js";
import { GM_SOCKET, applyDamageMessage, lastSaveFor, naturalD20, postResults, userTargets } from "./target-results.js";

const num = (n) => Number(n) || 0;
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SAVES = { fortitude: "Fortitude", reflex: "Reflexos", will: "Vontade" };
export const ROUTES = { contato: "Contato", ferimento: "Ferimento", ingestao: "Ingestão", inalacao: "Inalação" };
export const KINDS = { veneno: "Veneno", doenca: "Doença", magia: "Magia" };
const UNIT_ROUNDS = { rodada: 1, minuto: 10, hora: 600 };
const roll = async (formula) => (await new foundry.dice.Roll(String(formula)).evaluate()).total;

/* ---- Do livro para a mesa ---- */

export const fromPoison = (p) => ({ kind: "veneno", id: p.id, name: p.name, route: p.route, save: p.save ?? "fortitude", dc: p.dc, fail: p.fail, ...(p.pass ? { pass: p.pass } : {}), ...(p.repeat ? { times: p.repeat.times, unit: p.repeat.unit } : {}), ...(p.delay ? { delay: true } : {}), ...(p.magic ? { magic: true } : {}) });
export const fromDisease = (d) => ({ kind: "doenca", id: d.id, name: d.name, route: d.route, save: d.save ?? "fortitude", dc: d.dc, fail: d.fail, cure: d.cure, ...(d.magic ? { magic: true } : {}), ...(d.extra ? { extra: d.extra } : {}), ...(d.onDamage ? { onDamage: d.onDamage } : {}) });

/** Quantos d6 de dano a queda causa ("" = nenhum). Na água, 6m a menos; objeto muito pesado dobra os dados. */
export function fallDice(meters, { water = false, heavy = false } = {}) {
	const steps = Math.min(40, Math.floor(num(meters) / 1.5)) - (water ? 4 : 0);
	return steps > 0 ? `${steps * (heavy ? 2 : 1)}d6` : "";
}

/** "1d6 Constituição", "1d12 PV", "Paralisado (1 hora)" */
export function effectText(e) {
	if (!e) return "";
	const list = Object.entries(e.ability ?? {}).map(([k, f]) => `${f} ${ABILITY_PT[k]}`);
	if (e.damage) list.push(`${e.damage} PV`);
	if (e.cond) list.push(`${CONDITIONS[e.cond.id]?.label ?? e.cond.id}${e.cond.text ? ` (${e.cond.text})` : ""}`);
	return list.join(" e ");
}

/** Frase do que ainda falta ("Falta 1 teste, daqui a 1 minuto"). */
export function hazardStatus(h) {
	if (h.kind === "doenca") {
		if (!h.cure) return "Um teste por dia. Só magia cura";
		if (h.streak) return `Um teste por dia. ${h.cure - h.streak === 1 ? "Falta 1 sucesso seguido" : `Faltam ${h.cure - h.streak} sucessos seguidos`} para curar`;
		return `Um teste por dia. Cura com ${h.cure} sucessos seguidos`;
	}
	return `${h.left === 1 ? "Falta 1 teste" : `Faltam ${h.left} testes`}, ${h.left > 1 || h.unit === "rodada" ? `um por ${h.unit}` : `daqui a 1 ${h.unit}`}`;
}

/** Venenos e doenças que ainda agem nesta ficha. */
export const ailments = (actor) => [...(actor?.effects ?? [])].filter((e) => e.flags?.trpg?.hazard);

/** Imune ao veneno ou à doença? Construtos e mortos-vivos são; "doenças mundanas" não protege das mágicas. */
export function immuneToHazard(actor, h) {
	if (h.kind === "magia") return false;
	const type = actor?.flags?.trpg?.undead ? "mortoVivo" : actor?.system?.details?.type?.value;
	if (type === "construto" || type === "mortoVivo") return true;
	if ((actor?.bookEffects?.list ?? []).some((e) => e.target === `imm.${h.kind}` && !(h.magic && /mundan/.test(plain(e.when))))) return true;
	const t = actor?.system?.traits ?? {};
	return (h.kind === "veneno" ? /venen/ : /doenc/).test(plain(`${t.ci?.custom ?? ""} ${t.di?.custom ?? ""}`));
}

/* ---- Um alvo ---- */

const effectUndo = (fx) => ({ uuid: fx.uuid, remove: true });
const stateUndo = (fx, actor) => ({ uuid: fx.uuid, restore: fx.toObject(), actor: actor.uuid });

/** Aplica { ability, damage, cond } no ator. @returns {Promise<{texts:string[], undo:object[], lost:object}>} */
async function affect(actor, effect, { name = "", kind = "" } = {}) {
	const out = { texts: [], undo: [], lost: {} };
	if (!effect) return out;
	if (effect.ability) {
		const losses = {};
		for (const [k, f] of Object.entries(effect.ability)) losses[k] = await roll(f);
		const r = await hurtAbilities(actor, losses, { perm: Boolean(effect.perm) });
		out.lost = r.lost;
		out.undo.push(...r.undo);
		out.texts.push(r.immune ? "Imune a dano de habilidade" : lossText(r.lost) || "Sem efeito");
		if (r.dead) out.texts.push("morreu");
		for (const id of r.down) out.texts.push(CONDITIONS[id]?.label.toLowerCase() ?? id);
		// Remover Veneno cura o que o veneno tirou: guarda de onde veio
		if (kind === "veneno" && !effect.perm) for (const [k, n] of Object.entries(r.lost)) await actor.update({ [`flags.trpg.poisonHarm.${k}`]: num(actor.flags?.trpg?.poisonHarm?.[k]) + n });
	}
	if (effect.damage) {
		const before = snapshot(actor);
		const n = await roll(effect.damage);
		await actor.applyDamage(n, 1);
		const e = undoEntry(actor, before);
		if (e) out.undo.push(e);
		out.texts.push(`−${n} PV`);
	}
	if (effect.cond) {
		const { id } = effect.cond;
		const label = CONDITIONS[id]?.label ?? id;
		if (conditionImmune(actor, id)) out.texts.push(`imune (${label.toLowerCase()})`);
		else if (actor.statuses?.has(id)) out.texts.push(`já está ${label.toLowerCase()}`);
		else {
			const fx = await applyCondition(actor, id, effect.cond.rounds ? await roll(effect.cond.rounds) : 0, { from: name, ...(kind ? { fromKind: kind } : {}) });
			if (fx?.uuid) out.undo.push(effectUndo(fx));
			out.texts.push(`${label}${effect.cond.text ? ` (${effect.cond.text})` : ""}`);
		}
	}
	return out;
}

/** Teste de resistência com o que se sabe do perigo (bônus contra veneno, armadilha… entram sozinhos). */
async function saveFor(actor, { type, dc, against = [], bonus = 0 }) {
	const r = await actor.rollAbilitySave(type, { fastForward: true, chatMessage: false, against, ...(bonus ? { parts: [String(bonus)] } : {}) });
	const d20 = naturalD20(r);
	const o = saveOutcome({ d20, total: r.total, dc });
	return { success: o.success, text: `${SAVES[type]} ${r.total} (${r.formula}; d20: ${d20})`, vs: `contra CD ${dc}`, label: SAVES[type] };
}

const rowOf = (t, o) => ({ veiled: t.document?.hidden ? t.actor.uuid : "", name: t.name, img: t.document?.texture?.src || t.actor.img, outcomeIcon: o.good ? "fa-shield-halved" : "fa-xmark", cls: o.good ? "is-good" : "is-bad", rollText: "", ...o });

/** Publica as linhas. O que o NPC rolou vai só no cartão do mestre. */
async function publish(title, icon, all, undoAll) {
	if (!all.length) return null;
	// Token escondido: a linha e o desfazer dele vão num cartão só do mestre
	const veil = all.filter((r) => r.veiled).map((r) => r.veiled), his = (e) => veil.some((u) => String(e.actor ?? e.uuid).startsWith(u)), clean = (l) => l.map(({ veiled: _v, ...r }) => r);
	const rows = clean(all.filter((r) => !r.veiled)), undo = undoAll.filter((e) => !his(e));
	if (veil.length) { const own = undoAll.filter(his), m = await postResults({ speaker: {}, data: { kind: "save", icon: "fa-user-secret", title: `${title}: escondidos (só o mestre)`, rows: clean(all.filter((r) => r.veiled)).map(({ test, secret: _s, ...r }) => ({ ...r, ...(test?.text ? { rollText: test.text, vsText: test.vs } : {}) })), undo: own.length > 0 }, flags: { targetResults: { type: "hazard", undo: own } }, whisperGM: true }); if (!rows.length) return m; }
	const secret = rows.filter((r) => r.secret && r.test?.text);
	const open = rows.map(({ secret: hidden, test, ...r }) => ({ ...r, ...(test?.text ? { rollText: hidden ? test.label : test.text, vsText: hidden ? "" : test.vs } : {}) }));
	const m = await postResults({ speaker: {}, data: { kind: "save", icon, title, rows: open, undo: undo.length > 0 }, flags: { targetResults: { type: "hazard", undo } } });
	if (secret.length) await postResults({ speaker: {}, data: { kind: "save", icon: "fa-user-secret", title: `${title}: testes (só o mestre)`, rows: secret.map(({ test, secret: _s, ...r }) => ({ ...r, rollText: test.text, vsText: test.vs })) }, flags: { targetResults: { type: "gm-save" } }, whisperGM: true });
	return m;
}

const titleOf = (h) => (h.kind === "magia" ? h.name : `${KINDS[h.kind]}: ${h.name}`);
const kindIcon = { veneno: "fa-flask", doenca: "fa-virus", magia: "fa-hand-sparkles" };
const seen = (tokens) => { const done = new Set(); return tokens.filter((t) => t?.actor && !done.has(t.actor.uuid) && done.add(t.actor.uuid)); };

/** Um teste e o que ele faz. `state` = o efeito que já está na ficha (null na primeira vez). */
async function oneTest(t, h, known = null) {
	const a = t.actor;
	// Já testou no cartão da magia (known), ou não há teste: vale o que aconteceu
	const test = known ? { success: known.success } : !h.save ? { success: false } : await saveFor(a, { type: h.save, dc: h.dc, against: [h.kind, ...(h.magic ? ["magia"] : [])], bonus: num(h.care) });
	const r = await affect(a, test.success ? h.pass : h.fail, { name: h.name, kind: h.kind });
	// Enjoo cegante: perdeu 2 ou mais de uma vez, testa de novo ou fica com a condição para sempre
	let note = "";
	if (!test.success && h.extra && Object.values(r.lost).some((n) => n >= h.extra.min)) {
		const again = await saveFor(a, { type: h.save, dc: h.dc, against: [h.kind] });
		if (!again.success) { const c = await affect(a, { cond: { id: h.extra.cond } }, { name: h.name, kind: h.kind }); r.undo.push(...c.undo); r.texts.push(...c.texts); }
		note = `Perdeu ${h.extra.min} ou mais: outro teste, ${again.success ? "passou" : "falhou"}.`;
	}
	return { test, texts: r.texts, undo: r.undo, note };
}

const always = () => { const v = globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS; return v === undefined ? {} : { showIcon: v }; };
async function attach(actor, h) {
	const [fx] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: `${KINDS[h.kind]}: ${h.name}`, img: h.kind === "doenca" ? "icons/svg/biohazard.svg" : "icons/svg/poison.svg", description: `<p>${hazardStatus(h)}.</p>`, ...always(), flags: { trpg: { hazard: h } } }]);
	return fx;
}

/**
 * Expõe os alvos a um veneno ou doença: testa, aplica e deixa na ficha o que continua.
 * @param {object[]} tokens  @param {object} h  fromPoison / fromDisease / spellHazard
 * @param {{known?: Object<string,{success:boolean}>}} o  known: quem já testou neste cartão (uuid do ator)
 */
export async function expose(tokens, h, { known = {} } = {}) {
	const rows = [];
	const undo = [];
	for (const t of seen(tokens)) {
		const a = t.actor;
		if (!a.isOwner) { ui.notifications.warn(`Sem permissão para alterar ${t.name}.`); continue; }
		const secret = !a.hasPlayerOwner;
		if (immuneToHazard(a, h)) { rows.push(rowOf(t, { good: true, outcome: "Imune" })); continue; }
		if (h.kind === "doenca" && ailments(a).some((e) => e.flags.trpg.hazard.id === h.id)) { rows.push(rowOf(t, { good: true, outcome: "Já está doente", outcomeIcon: "fa-virus" })); continue; }
		const { times = 1, delay, ...core } = h;
		const base = { ...core, streak: 0 };
		if (delay) {
			undo.push(effectUndo(await attach(a, { ...base, left: times, wait: UNIT_ROUNDS[h.unit] ?? 0 })));
			rows.push(rowOf(t, { good: false, outcome: `Faz efeito em 1 ${h.unit}`, outcomeIcon: "fa-hourglass-half" }));
			continue;
		}
		const r = await oneTest(t, h, known[a.uuid]);
		undo.push(...r.undo);
		const sick = h.kind === "doenca" && !r.test.success;
		const more = h.kind !== "doenca" && times > 1;
		if (sick || more) undo.push(effectUndo(await attach(a, { ...base, ...(more ? { left: times - 1, wait: UNIT_ROUNDS[h.unit] ?? 0 } : {}) })));
		rows.push(rowOf(t, {
			good: r.test.success && !r.texts.length, secret, test: r.test,
			outcome: r.texts.join(", ") || (r.test.success ? (h.kind === "doenca" ? "Não pegou" : "Resistiu") : "Sem efeito"),
			note: [r.note, sick ? "Pegou a doença: um teste por dia." : more ? `${plural(times - 1, "teste")} ainda por vir, daqui a 1 ${h.unit}.` : ""].filter(Boolean).join(" "),
		}));
	}
	return publish(titleOf(h), kindIcon[h.kind] ?? "fa-flask", rows, undo);
}

const asToken = (a) => a.token?.object ?? { name: a.token?.name ?? a.name, actor: a, document: { uuid: a.uuid, texture: { src: a.token?.texture?.src ?? a.img } } };

/** O próximo teste de um veneno ou doença que já está na ficha. */
export async function testHazard(fx) {
	const a = fx?.parent;
	const h = fx?.flags?.trpg?.hazard;
	if (!a || !h || fx._testing) return null;
	fx._testing = true; // dois cliques não testam duas vezes
	try {
		const t = asToken(a);
		const undo = [stateUndo(fx, a)];
		const r = await oneTest(t, h);
		undo.push(...r.undo);
		let end = "";
		let next = { ...h, care: 0 };
		if (h.kind === "doenca") {
			const streak = r.test.success ? num(h.streak) + 1 : 0;
			if (h.cure && streak >= h.cure) end = "Curado";
			else next = { ...next, streak };
		} else if (num(h.left) <= 1) end = "O veneno acabou";
		else next = { ...next, left: h.left - 1, wait: UNIT_ROUNDS[h.unit] ?? 0 };
		if (end) await fx.delete();
		else await fx.update({ "flags.trpg.hazard": next });
		const cured = end === "Curado";
		return await publish(titleOf(h), kindIcon[h.kind] ?? "fa-flask", [rowOf(t, {
			good: cured || (r.test.success && !r.texts.length), secret: !a.hasPlayerOwner, test: r.test,
			outcome: r.texts.join(", ") || (cured ? "Curado" : r.test.success ? "Resistiu" : "Sem efeito"),
			note: [r.note, end ? (cured ? "" : `${end}.`) : `${hazardStatus(next)}.`].filter(Boolean).join(" "),
		})], undo);
	} finally { fx._testing = false; }
}

/** Tratado com a perícia Cura (p. 84): +5 no próximo teste. */
export const markCared = (fx) => fx.update({ "flags.trpg.hazard.care": 5 });

/** Botão "Tratar": quem trata é o personagem de quem clicou. */
export async function treat(fx, healer) {
	const h = fx?.flags?.trpg?.hazard;
	if (!h || !healer) return void ui.notifications.warn("Selecione o token de quem vai tratar.");
	const r = await healer.rollSkill("cur", { targetValue: h.dc });
	if (!r) return null;
	const ok = r.total >= h.dc;
	if (ok) await markCared(fx);
	ui.notifications.info(ok ? `${fx.parent.name} recebe +5 no próximo teste contra ${h.name}.` : `O tratamento não ajudou (CD ${h.dc}).`);
	return ok;
}

/** Dano sofrido por quem tem Febre demoníaca: outro teste, ou perde Constituição para sempre. */
export async function hurtWhileSick(actor) {
	for (const fx of ailments(actor).filter((e) => e.flags.trpg.hazard.onDamage)) {
		const h = fx.flags.trpg.hazard;
		const t = asToken(actor);
		const test = await saveFor(actor, { type: h.save, dc: h.dc, against: [h.kind] });
		const r = test.success ? { texts: [], undo: [] } : await affect(actor, { ability: h.onDamage, perm: true });
		await publish(`${h.name}: sofreu dano`, "fa-virus", [rowOf(t, { good: test.success, secret: !actor.hasPlayerOwner, test, outcome: test.success ? "Resistiu" : `${r.texts.join(", ")} para sempre` })], r.undo);
	}
}

/** Descanso de um dia: os venenos terminam de agir, cada doença pede o teste do dia e o ambiente recomeça do zero. */
export async function restHazards(actor) {
	if (Object.keys(actor.flags?.trpg?.exposure ?? {}).length) await actor.unsetFlag("trpg", "exposure");
	for (const fx of ailments(actor)) {
		if (fx.flags.trpg.hazard.kind === "doenca") { await testHazard(fx); continue; }
		for (let n = num(fx.flags.trpg.hazard.left); n > 0; n--) await testHazard(fx);
	}
}

const lastTurn = new Map();
/** Hook updateCombat: no início do turno, conta as rodadas dos venenos e testa quando chega a hora. */
export async function tickHazards(combat, changed, options = {}) {
	if (!game.users.activeGM?.isSelf || !isNewTurn(lastTurn, combat, changed, options)) return;
	for (const fx of ailments(combat.combatant?.actor)) {
		const h = fx.flags.trpg.hazard;
		if (h.kind === "doenca" || !(h.wait > 0)) continue;
		if (h.wait > 1) await fx.update({ "flags.trpg.hazard.wait": h.wait - 1 });
		else await testHazard(fx);
	}
}

/* ---- Armadilhas ---- */

/** Rola as partes do dano: [{type,total}] */
async function rollParts(damage, times = 1) {
	const parts = [];
	for (let i = 0; i < times; i++) for (const [f, type] of damage ?? []) parts.push({ type, total: await roll(f) });
	return parts;
}

/** Dano comum (com RD, RE e o resto) sem cartão próprio: as linhas vêm para cá. */
async function strike(t, parts, multiplier) {
	const out = { rows: [], gmRows: [], undo: [] };
	await applyDamageMessage({ rolls: [{ total: parts.reduce((s, p) => s + p.total, 0) }], speaker: {}, flags: { trpg: { roll: { type: "damage" }, damageParts: parts, attackInfo: {} } } }, multiplier, { tokens: [t], collect: out });
	return out;
}

/**
 * Dispara a armadilha nos alvos: teste, dano (um só para todos, se for de área), condição e veneno.
 * @param {object[]} tokens  @param {object} trap  @param {{book?: object}} o  book: para achar o veneno da agulha
 */
export async function springTrap(tokens, trap, { book = null } = {}) {
	const rows = [];
	const gmRows = [];
	const undo = [];
	const poisoned = [];
	const shared = trap.area !== undefined && trap.damage ? await rollParts(trap.damage) : null;
	const against = ["armadilha", ...(trap.magic ? ["magia"] : []), ...(trap.gas ? ["veneno"] : [])];
	for (const t of seen(tokens)) {
		const a = t.actor;
		if (!a.isOwner) { ui.notifications.warn(`Sem permissão para alterar ${t.name}.`); continue; }
		if (trap.gas && immuneToHazard(a, { kind: "veneno" })) { rows.push(rowOf(t, { good: true, outcome: "Imune" })); continue; }
		const tests = [];
		for (let i = 0; i < (trap.save ? trap.save.times ?? 1 : 0); i++) tests.push(await saveFor(a, { ...trap.save, against }));
		const failed = tests.length ? tests.filter((x) => !x.success).length : 1;
		const half = trap.save?.effect === "half" && !failed;
		const test = tests.length ? { label: tests[0].label, text: tests.map((x) => x.text).join("; "), vs: tests[0].vs } : null;
		const secret = !a.hasPlayerOwner;
		if (!failed && !half) { rows.push(rowOf(t, { good: true, secret, test, outcome: "Escapou" })); continue; }
		const texts = [];
		let note = half ? "Passou no teste: metade." : "";
		if (trap.damage) {
			const hit = await strike(t, shared ?? await rollParts(trap.damage, Math.max(1, failed)), half ? 0.5 : 1);
			undo.push(...hit.undo);
			gmRows.push(...hit.gmRows);
			for (const r of hit.rows) { texts.push(r.outcome); note = [note, `${r.rollText}.`, r.note === "Passou no teste: metade do dano." ? "" : r.note].filter(Boolean).join(" "); }
		}
		if (trap.cond && failed) { const r = await affect(a, { cond: trap.cond }, { name: trap.name }); undo.push(...r.undo); texts.push(...r.texts); }
		if (trap.dot) {
			const formula = half ? `floor((${trap.dot.formula}) / 2)` : trap.dot.formula;
			const [r] = await applyDot([t], { ...trap.dot, formulas: [formula], name: trap.name, img: "", heal: false, save: null, magic: false, attr: "", note: trap.dot.note ?? "" });
			if (r?.effectUuid) undo.push({ uuid: r.effectUuid, remove: true });
			texts.push(`${trap.dot.formula}${half ? " ÷ 2" : ""} por turno`);
		}
		if (trap.poison && failed) poisoned.push(t);
		rows.push(rowOf(t, { good: false, secret, test, outcome: texts.join(", ") || "Falhou", outcomeIcon: "fa-burst", note }));
	}
	const m = await publish(trap.name, "fa-land-mine-on", rows, undo);
	if (gmRows.length) await postResults({ speaker: {}, data: { kind: "damage", icon: "fa-user-secret", title: "Defesas dos alvos (só o mestre)", rows: gmRows }, flags: { targetResults: { type: "gm-damage" } }, whisperGM: true });
	const venom = trap.poison && (typeof trap.poison === "object" ? trap.poison : book?.poisons?.find((p) => p.id === trap.poison));
	if (venom && poisoned.length) await expose(poisoned, fromPoison(venom));
	return m;
}

/* ---- Ambiente ---- */

const envKey = (env, option) => (option ? `${env.id}-${option}` : env.id);
export const exposureCount = (actor, env, option = "") => num(actor?.flags?.trpg?.exposure?.[envKey(env, option)]?.n);

/** Um teste (ou uma rodada) de calor, fumaça, lava… A CD sobe a cada teste já feito. @returns {Promise<{success:boolean}[]>} */
export async function testEnvironment(tokens, env, option = "", { formula = "" } = {}) {
	const rows = [];
	const undo = [];
	const out = [];
	const choice = env.options?.find((o) => o.id === option);
	const damage = formula ? [[formula, ""]] : choice?.damage ?? env.damage;
	for (const t of seen(tokens)) {
		const a = t.actor;
		if (!a.isOwner) { ui.notifications.warn(`Sem permissão para alterar ${t.name}.`); continue; }
		const key = envKey(env, option);
		const state = a.flags?.trpg?.exposure?.[key] ?? { n: 0, fails: 0 };
		// Já desmaiou sem ar: 1 de Constituição por rodada, sem teste
		if (env.breath && state.out) {
			const r = await affect(a, { ability: { con: "1" } });
			undo.push(...r.undo); out.push({ success: false });
			rows.push(rowOf(t, { good: false, outcome: r.texts.join(", "), note: "Desmaiado sem ar." }));
			continue;
		}
		const test = env.save ? await saveFor(a, { type: env.save.type, dc: env.save.dc + num(env.save.step) * num(state.n), against: env.tag ? [env.tag] : [] }) : null;
		const success = Boolean(test?.success);
		out.push({ success });
		const fails = success ? 0 : num(state.fails) + 1;
		const texts = [];
		let note = "";
		const take = async (list) => { const hit = await strike(t, await rollParts(list), 1); undo.push(...hit.undo); for (const r of hit.rows) { texts.push(r.outcome); note = r.rollText; } };
		if (!success) {
			if (damage) await take(damage);
			if (env.ability || env.cond) { const r = await affect(a, { ability: env.ability, cond: env.cond }, { name: env.name }); undo.push(...r.undo); texts.push(...r.texts); }
			if (env.failText) note = env.failText;
			if (env.streak && fails >= env.streak.fails) await take(env.streak.damage);
			if (env.dot) { const [r] = await applyDot([t], { turns: "", attr: "", ...env.dot, formulas: [env.dot.formula], name: env.name, img: "icons/svg/fire.svg", heal: false, save: null, magic: false }); if (r?.effectUuid) undo.push({ uuid: r.effectUuid, remove: true }); texts.push("Pegou fogo"); note = env.dot.note; }
		}
		if (test) {
			undo.push({ uuid: a.uuid, set: { [`flags.trpg.exposure.${key}`]: { out: false, ...state } } });
			await a.update({ [`flags.trpg.exposure.${key}`]: { n: num(state.n) + 1, fails, ...(env.breath && !success ? { out: true } : {}) } });
		}
		rows.push(rowOf(t, { good: success, secret: !a.hasPlayerOwner, test, outcome: texts.join(", ") || (success ? "Resistiu" : "Falhou"), note }));
	}
	await publish(`${env.name}${choice ? `: ${choice.label.replace(/ \(.*/, "")}` : ""}`, "fa-triangle-exclamation", rows, undo);
	return out;
}

/** Saiu do perigo: a contagem de testes recomeça. */
export async function leaveEnvironment(tokens, env) {
	for (const t of seen(tokens)) for (const key of Object.keys(t.actor.flags?.trpg?.exposure ?? {}).filter((k) => k === env.id || k.startsWith(`${env.id}-`))) await t.actor.update({ [`flags.trpg.exposure.-=${key}`]: null });
}

/* ---- Remédios (Remover Veneno, Restauração…) ---- */

/** @param {{name:string, poison?:boolean, disease?:boolean, ability?:string, perm?:string, cond?:string[], negative?:boolean}} c */
export async function cleanse(tokens, c) {
	const rows = [];
	const undo = [];
	for (const t of seen(tokens)) {
		const a = t.actor;
		if (!a.isOwner) { ui.notifications.warn(`Sem permissão para alterar ${t.name}.`); continue; }
		const texts = [];
		const give = async (amount, perm) => {
			const hp = num(a.system.attributes.hp.value);
			const { healed } = await healAbilities(a, amount, { perm });
			if (!Object.keys(healed).length) return;
			texts.push(lossText(healed, "+"));
			undo.push({ uuid: a.uuid, unheal: healed, perm, hp: hp - num(a.system.attributes.hp.value) });
		};
		const kinds = [c.poison ? "veneno" : "", c.disease ? "doenca" : ""].filter(Boolean);
		for (const fx of ailments(a).filter((e) => kinds.includes(e.flags.trpg.hazard.kind))) { undo.push(stateUndo(fx, a)); texts.push(`curado de ${fx.flags.trpg.hazard.name}`); await fx.delete(); }
		for (const fx of [...a.effects].filter((e) => (c.poison && e.flags?.trpg?.fromKind === "veneno") || [...(e.statuses ?? [])].some((s) => c.cond?.includes(s)))) { undo.push(stateUndo(fx, a)); texts.push(`sem ${fx.name ?? "condição"}`); await fx.delete(); }
		if (c.poison && a.flags?.trpg?.poisonHarm) { undo.push({ uuid: a.uuid, set: { "flags.trpg.poisonHarm": structuredClone(a.flags.trpg.poisonHarm) } }); await give(structuredClone(a.flags.trpg.poisonHarm), false); await a.unsetFlag("trpg", "poisonHarm"); }
		if (c.rest) {
			const tired = [...a.effects].find((e) => e.statuses?.has?.("exausto")) ?? [...a.effects].find((e) => e.statuses?.has?.("fatigado"));
			if (tired) {
				const was = tired.statuses.has("exausto");
				undo.push(stateUndo(tired, a));
				await tired.delete();
				if (was && !a.statuses?.has("fatigado")) { const fx = await applyCondition(a, "fatigado"); if (fx?.uuid) undo.push(effectUndo(fx)); }
				texts.push(was ? "de exausto para fatigado" : "sem fadiga");
			}
		}
		if (c.ability) await give(c.ability === "tudo" ? 9999 : await roll(c.ability), false);
		if (c.perm) await give(await roll(c.perm), true);
		if (c.negative && num(a.flags?.trpg?.negativeLevels)) { undo.push({ uuid: a.uuid, set: { "flags.trpg.negativeLevels": a.flags.trpg.negativeLevels } }); texts.push("sem níveis negativos"); await a.update({ "flags.trpg.negativeLevels": 0 }); }
		rows.push(rowOf(t, { good: true, outcomeIcon: "fa-heart", outcome: texts.join(", ").replace(/^./, (x) => x.toUpperCase()) || "Nada para curar" }));
	}
	return publish(c.name, "fa-hand-holding-medical", rows, undo);
}

/* ---- Pelos cartões: magias, venenos comprados e armas envenenadas ---- */

/** O perigo de uma magia ou habilidade, com o nome e a CD dela. */
export function itemHazard(item) {
	const h = item.flags?.trpg?.hazard;
	return h ? { kind: "magia", ...h, name: h.name ?? item.name, id: h.id ?? item.id ?? item.name, dc: num(h.dc) || num(item.system.save?.dc) || 10, ...(item.isSpellLike ? { magic: true } : {}) } : null;
}

/** Texto do botão do cartão. */
export const hazardLabel = (h) => (!h ? "" : h.kind === "veneno" ? "Envenenar alvos" : h.kind === "doenca" ? `Contagiar: ${h.name}` : h.fail?.ability ? `Dano de ${Object.keys(h.fail.ability).map((k) => ABILITY_PT[k]).join(", ")}: ${Object.values(h.fail.ability)[0]}${h.when ? ` (${h.when})` : ""}` : "Aplicar nos alvos");

const targetsOf = (docs) => docs.filter((d) => d?.actor).map((d) => d.object ?? { name: d.name, actor: d.actor, document: d });
/** Faz agora se quem clicou manda em todos os alvos; senão pede ao mestre conectado. */
function runOrAsk(targets, msg, run) {
	if (targets.every((t) => t.actor.isOwner)) return run(targets);
	const gm = game.users.activeGM;
	if (!gm) return void ui.notifications.warn("É preciso um mestre conectado para aplicar neste alvo.");
	game.socket.emit(GM_SOCKET, { type: "hazard", ...msg, tokens: targets.map((t) => t.document.uuid) }, { recipients: [gm.id] });
}
export async function onHazardSocket(msg) {
	const targets = targetsOf(await Promise.all((msg.tokens ?? []).map((u) => fromUuid(u))));
	if (msg.op === "cleanse") return cleanse(targets, msg.data);
	return expose(targets, msg.data, { known: msg.known });
}

/** Botão do cartão: os alvos marcados sofrem. Quem já testou neste cartão não testa de novo. */
export function requestHazard(item, { cardId = null } = {}) {
	const h = itemHazard(item);
	const targets = userTargets();
	if (!h) return;
	if (!targets.length) return void ui.notifications.warn("Marque os alvos (T) antes.");
	const known = {};
	if (h.save && h.save === item.system.save?.ability) for (const t of targets) { const r = lastSaveFor(item.id, t.actor.uuid, cardId, t.document?.uuid); if (r) known[t.actor.uuid] = { success: r.success }; }
	return runOrAsk(targets, { op: "expose", data: h, known }, (l) => expose(l, h, { known }));
}

/** Remover Veneno, Restauração…: com mais de um uso possível, pergunta qual. Sem alvo marcado, vale para quem lançou. */
export async function requestCleanse(item) {
	const c = item.flags?.trpg?.cleanse;
	if (!c) return;
	const targets = userTargets();
	if (!targets.length && item.actor) targets.push(asToken(item.actor));
	let pick = c;
	if (c.options) {
		const id = await foundry.applications.api.DialogV2.prompt({
			window: { title: item.name }, classes: ["dnd5e", "trpg-config-app"], rejectClose: false,
			content: `<div class="form-group"><label>Usar para</label><div class="form-fields"><select name="use">${c.options.map((o, i) => `<option value="${i}">${esc(o.label)}</option>`).join("")}</select></div></div>`,
			ok: { label: "Aplicar", icon: "fas fa-check", callback: (_e, b) => b.form.elements.use.value },
		});
		if (id === null || id === undefined) return;
		pick = c.options[Number(id)];
	}
	const data = { ...pick, name: item.name };
	return runOrAsk(targets, { op: "cleanse", data }, (l) => cleanse(l, data));
}

const ARMS = ["contato", "ferimento"];
/** Armas e munições que podem receber o veneno. */
const coatable = (actor) => [...actor.items].filter((i) => (i.type === "weapon" && i.system.equipped && !/desarmad/i.test(i.name)) || (i.type === "consumable" && i.system.consumableType === "ammo" && num(i.system.quantity) > 0));

/** Usar um frasco de veneno: passa na arma (10% de se envenenar sem o talento), arremessa ou dá a quem está marcado. */
export async function usePoison(item) {
	const actor = item.actor;
	const h = item.flags?.trpg?.poison;
	if (!h || !actor) return;
	if (!(num(item.system.quantity) > 0)) return void ui.notifications.warn(`${item.name} acabou.`);
	const spend = () => (actor.items.get(item.id) ? item.update({ "system.quantity": num(item.system.quantity) - 1 }) : null);
	if (!ARMS.includes(h.route)) {
		const targets = userTargets();
		if (!targets.length) return void ui.notifications.warn(h.route === "inalacao" ? "Marque (T) todos que estão no cubo de 3m." : "Marque (T) quem comeu ou bebeu o veneno.");
		await spend();
		return runOrAsk(targets, { op: "expose", data: h, known: {} }, (l) => expose(l, h));
	}
	const arms = coatable(actor);
	if (!arms.length) return void ui.notifications.warn("Equipe uma arma para passar o veneno.");
	const id = arms.length === 1 ? arms[0].id : await foundry.applications.api.DialogV2.prompt({
		window: { title: `Passar ${item.name}` }, classes: ["dnd5e", "trpg-config-app"], rejectClose: false,
		content: `<div class="form-group"><label>Em qual arma</label><div class="form-fields"><select name="arm">${arms.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select></div></div>`,
		ok: { label: "Passar o veneno", icon: "fas fa-flask", callback: (_e, b) => b.form.elements.arm.value },
	});
	const arm = actor.items.get(id);
	if (!arm) return;
	await spend();
	await arm.update({ "flags.trpg.coat": h });
	const safe = [...actor.items].some((i) => i.type === "feat" && /^usar venenos/i.test(i.name));
	const d100 = safe ? 100 : await roll("1d100");
	const slip = d100 <= 10;
	await postResults({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), data: { kind: "save", icon: "fa-flask", title: `${item.name} na arma`, rows: [rowOf(asToken(actor), { good: !slip, outcome: slip ? "Encostou no veneno!" : "Pronto", rollText: `${arm.name}: envenena o próximo que ela acertar`, note: safe ? "Usar Venenos: sem risco." : `Risco de 10%: tirou ${d100} no d100.` })] }, flags: { targetResults: { type: "hazard" } } });
	if (slip) await expose([asToken(actor)], h);
}

/** Tira o veneno que ainda está na arma. */
export const wipeArm = (arm) => arm.update({ "flags.trpg.coat": null });

/** O que a arma leva junto no dano: o veneno passado nela (vale uma vez) ou o que ela sempre tem (mordida de cobra). */
export function armHazard(arm, ammo = null) {
	for (const i of [ammo, arm]) if (i?.flags?.trpg?.coat) return { hazard: i.flags.trpg.coat, once: true, item: i };
	const own = arm?.type === "weapon" ? itemHazard(arm) : null;
	return own ? { hazard: own, once: false, item: null } : null;
}

/** Depois do dano: quem foi ferido (ou só tocado, se o veneno é de contato) testa. */
export async function poisonHit(hits, attack) {
	const h = attack.hazard;
	const list = h ? hits.filter((x) => x.dealt > 0 || h.route === "contato").map((x) => x.token) : [];
	if (list.length) await expose(attack.hazardOnce ? list.slice(0, 1) : list, h);
}

/** Arma do sangramento: cada acerto tira 1 de Constituição; quem é imune a crítico não sofre (p. 254). */
export async function bleedHit(hits) {
	const list = hits.filter((x) => x.dealt > 0 && !defenseProfile(x.token.actor).critImmune).map((x) => x.token);
	if (list.length) await expose(list, { kind: "magia", id: "sangramento", name: "Sangramento", fail: { ability: { con: "1" } }, magic: true });
}

/** Dano de habilidade avulso, com cartão e Desfazer (dano por turno de magia). @param {object} t token */
export async function hurtCard(t, title, ability) {
	const r = await affect(t.actor, { ability });
	return publish(title, "fa-hand-sparkles", [rowOf(t, { good: false, outcome: r.texts.join(", ") })], r.undo);
}
