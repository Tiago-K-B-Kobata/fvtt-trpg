/**
 * Dano de habilidade (Básico p. 27 e 239): venenos, doenças e magias tiram pontos de Força, Constituição…
 * Fica em flags.trpg.abilityDamage (volta 1 por dia de descanso) e flags.trpg.abilityLoss (permanente, só magia cura).
 * A ficha desconta sozinha (Actor5e#prepareDerivedData). Testado em trpg-preview/test/dano-habilidade.test.mjs.
 */
import { applyCondition } from "./condition-effects.js";

export const ABILITY_PT = { str: "Força", dex: "Destreza", con: "Constituição", int: "Inteligência", wis: "Sabedoria", cha: "Carisma" };
const KEYS = Object.keys(ABILITY_PT);
const HP = "system.attributes.hp.value";
const num = (n) => Number(n) || 0;
const modOf = (v) => Math.floor((v - 10) / 2);
/** Com 0 nesta habilidade (p. 239): Força e Destreza paralisam, as mentais derrubam. Constituição 0 mata. */
const AT_ZERO = { str: "paralisado", dex: "paralisado", int: "inconsciente", wis: "inconsciente", cha: "inconsciente" };

const plain = (t) => String(t ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const BY_NAME = Object.fromEntries(Object.entries(ABILITY_PT).map(([k, v]) => [plain(v), k]));
/** "1d6 Inteligência, Sabedoria e Carisma" → { int: "1d6", wis: "1d6", cha: "1d6" } */
export function parseAbilityDamage(text) {
	const dice = String(text ?? "").match(/^\s*(\d+(?:d\d+)?)/)?.[1];
	const names = plain(text).split("(")[0].match(/[a-z]+/g) ?? [];
	const out = Object.fromEntries(names.filter((n) => BY_NAME[n]).map((n) => [BY_NAME[n], dice]));
	return dice && Object.keys(out).length ? out : null;
}

/** "−5 Força e −4 Constituição" */
export function lossText(o, sign = "−") {
	const parts = KEYS.filter((k) => o?.[k] > 0).map((k) => `${sign}${o[k]} ${ABILITY_PT[k]}`);
	const last = parts.pop();
	return parts.length ? `${parts.join(", ")} e ${last}` : last ?? "";
}

/** Níveis que contam para os PV da Constituição (o nível em branco não dá PV). */
export function hpLevels(actor) {
	if (actor.type === "npc") return num(actor.system.details?.level);
	return [...(actor.items ?? [])].reduce((n, i) => n + (i.type === "class" && i.flags?.trpg?.plan !== "class:em-branco" ? parseInt(i.system.levels) || 0 : 0), 0);
}

/** PV perdidos pela Constituição perdida para sempre: o modificador que caiu, por nível (p. 26). Dano temporário, bônus, magia e item não mudam PV nem PM (regra da mesa). Sempre sobra 1 PV por nível. */
export function conHpLoss({ value, hurt, levels, max }) {
	if (!(hurt > 0) || !(value > 0)) return 0;
	const loss = (modOf(value) - modOf(Math.max(0, value - hurt))) * levels;
	return Math.max(0, Math.min(loss, Math.max(0, max - levels)));
}

/** Habilidades que esta criatura não perde (construtos: todas; mortos-vivos: as físicas). */
export function immuneAbilities(actor) {
	const type = actor?.flags?.trpg?.undead ? "mortoVivo" : actor?.system?.details?.type?.value;
	if (type === "construto" || actor?.bookEffects?.active?.(["imm.habilidade"])?.length) return new Set(KEYS);
	return new Set(type === "mortoVivo" ? ["str", "dex", "con"] : []);
}

const store = (perm) => (perm ? "abilityLoss" : "abilityDamage");
const current = (actor, perm) => actor.flags?.trpg?.[store(perm)] ?? {};

/** Grava o novo dano de cada habilidade e acerta os PV atuais junto com o máximo. */
async function write(actor, next, perm, extra = {}) {
	const hp = actor.system.attributes.hp;
	const before = num(hp?.conLoss);
	const updates = Object.fromEntries(Object.entries(next).map(([k, v]) => [`flags.trpg.${store(perm)}.${k}`, v]));
	if (hp && perm && "con" in next) { // só a perda permanente muda os PV (regra da mesa)
		const con = actor.system.abilities.con;
		const after = conHpLoss({ value: num(con.value), hurt: next.con, levels: hpLevels(actor), max: num(hp.max) + before });
		if (after !== before) updates[HP] = num(hp.value) + before - after;
	}
	await actor.update({ ...updates, ...extra });
}

/** Tira a queda de quem voltou a ter pelo menos 1. */
async function wake(actor) {
	const zero = (k) => !(num(actor.system.abilities[k]?.left) > 0);
	for (const fx of [...(actor.effects ?? [])]) {
		const k = fx.flags?.trpg?.abilityZero;
		if (!k || zero(k)) continue;
		const other = Object.keys(AT_ZERO).find((x) => AT_ZERO[x] === AT_ZERO[k] && zero(x)); // Força voltou, mas a Destreza segue em 0
		await (other ? fx.update({ "flags.trpg.abilityZero": other }) : fx.delete());
	}
}

/**
 * Tira pontos de habilidade.
 * @param {Object<string,number>} losses
 * @returns {Promise<{lost:object, immune:boolean, dead:boolean, down:string[], undo:object[]}>}
 */
export async function hurtAbilities(actor, losses, { perm = false } = {}) {
	const safe = immuneAbilities(actor);
	const lost = {};
	const next = {};
	for (const [k, n] of Object.entries(losses ?? {})) {
		const room = num(actor.system.abilities?.[k]?.left);
		const take = safe.has(k) ? 0 : Math.min(Math.max(0, Math.floor(num(n))), room);
		if (!take) continue;
		lost[k] = take;
		next[k] = num(current(actor, perm)[k]) + take;
	}
	const keys = Object.keys(lost);
	const immune = !keys.length && Object.keys(losses ?? {}).some((k) => safe.has(k));
	if (!keys.length) return { lost, immune, dead: false, down: [], undo: [] };
	const before = num(actor.system.attributes.hp?.value);
	await write(actor, next, perm);
	const down = [];
	for (const k of keys.filter((x) => AT_ZERO[x] && !(num(actor.system.abilities[x].left) > 0))) {
		down.push(AT_ZERO[k]);
		if (!actor.statuses?.has(AT_ZERO[k])) await applyCondition(actor, AT_ZERO[k], 0, { abilityZero: k });
	}
	const dead = Boolean(lost.con) && !(num(actor.system.abilities.con.left) > 0);
	if (dead) {
		const { max, deathAt, value } = actor.system.attributes.hp;
		const end = num(deathAt) || -Math.ceil(num(max) / 2);
		if (value > end) await actor.update({ [HP]: end });
	}
	return { lost, immune, dead, down, undo: [{ uuid: actor.uuid, ability: lost, perm, hp: before - num(actor.system.attributes.hp?.value) }] };
}

/**
 * Devolve pontos de habilidade.
 * @param {"dia"|number|Object<string,number>} amount  "dia" = 1 em cada (descanso); número = total, da mais ferida para a menos
 * @param {{perm?:boolean, hp?:number}} o  hp: PV exatos a devolver (desfazer)
 */
export async function healAbilities(actor, amount, { perm = false, hp = null } = {}) {
	const now = Object.fromEntries(Object.entries(current(actor, perm)).map(([k, v]) => [k, num(v)]).filter(([, v]) => v > 0));
	const healed = {};
	if (amount === "dia") for (const k of Object.keys(now)) healed[k] = 1;
	else if (typeof amount === "object") for (const [k, n] of Object.entries(amount)) { if (now[k]) healed[k] = Math.min(now[k], num(n)); }
	else {
		// Total rolado: um ponto por vez, sempre na mais ferida
		let left = Math.max(0, Math.floor(num(amount)));
		while (left > 0) {
			const [k, v] = Object.entries(now).map(([x, y]) => [x, y - num(healed[x])]).sort((a, b) => b[1] - a[1])[0] ?? [];
			if (!(v > 0)) break;
			healed[k] = num(healed[k]) + 1; left--;
		}
	}
	if (!Object.keys(healed).length) return { healed };
	const base = num(actor.system.attributes.hp?.value);
	await write(actor, Object.fromEntries(Object.entries(healed).map(([k, n]) => [k, now[k] - n])), perm, hp === null ? {} : { [HP]: base + hp });
	await wake(actor);
	return { healed };
}
