// Dano de habilidade (Básico p. 27 e 239): muda a ficha, derruba quem chega a 0 e volta 1 por dia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, settings } from "./helpers/fake-foundry.mjs";
import { healAbilities, hurtAbilities, immuneAbilities, lossText } from "../module/dano-habilidade.js";
import { undoDamage } from "../module/desfazer.js";

for (const k of ["autoVitals"]) settings.set(`trpg.${k}`, true);
const gm = { id: "gm", isGM: true, isSelf: true };
Object.assign(game, { user: gm, users: Object.assign([gm], { activeGM: gm }), combat: null });
CONFIG.statusEffects = []; CONFIG.ActiveEffect = {};

/** Ficha real recalculada a cada gravação. */
export function live(o = {}, { type = "", hp = 40 } = {}) {
	const a = makeActor({ level: 5, abilities: { con: 14, str: 16, dex: 12, wis: 10 }, ...o });
	const src = { value: hp, max: 40, temp: 0 };
	Object.assign(a, { uuid: "Actor.a", name: "Brom", isOwner: true, effects: [] });
	if (type) a.system.details.type = { value: type };
	const calc = () => { Object.assign(a.system.attributes.hp, { value: src.value, max: src.max, temp: 0, tempmax: 0 }); a.prepareDerivedData(); };
	a.update = async (u) => {
		for (const [k, v] of Object.entries(u)) {
			if (k === "system.attributes.hp.value") src.value = v;
			else if (k.startsWith("flags.trpg.")) { const path = k.split(".").slice(2); let o2 = a.flags.trpg; for (const p of path.slice(0, -1)) o2 = o2[p] ??= {}; o2[path.at(-1)] = v; }
		}
		calc();
	};
	a.createEmbeddedDocuments = async (_t, l) => l.map((d) => { const fx = { ...d, uuid: `Fx.${a.effects.length}`, statuses: new Set(d.statuses), flags: d.flags ?? {}, delete: async () => { a.effects.splice(a.effects.indexOf(fx), 1); for (const s of fx.statuses) a.statuses.delete(s); calc(); } }; a.effects.push(fx); for (const s of fx.statuses) a.statuses.add(s); calc(); return fx; });
	calc();
	return a;
}
const hp = (a) => [a.system.attributes.hp.value, a.system.attributes.hp.max];

test("dano muda o modificador, mas não os PV (regra da mesa); a perda permanente de Constituição tira PV por nível, e o conserto devolve", async () => {
	const a = live();
	const s = a.system.abilities;
	const r = await hurtAbilities(a, { str: 5, con: 4 });
	assert.deepEqual([s.str.effectiveValue, s.str.mod, s.con.mod], [11, 0, 0]);
	assert.deepEqual(hp(a), [40, 40], "dano temporário não mexe nos PV");
	assert.equal(lossText(r.lost), "−5 Força e −4 Constituição");
	await healAbilities(a, "dia");
	assert.deepEqual([s.str.damage, s.con.damage, ...hp(a)], [4, 3, 40, 40]);
	await healAbilities(a, 99);
	assert.deepEqual([s.str.mod, s.con.mod, ...hp(a)], [3, 2, 40, 40]);
	await hurtAbilities(a, { con: 4 }, { perm: true }); assert.deepEqual(hp(a), [30, 30], "para sempre: −2 por nível em 5 níveis, no máximo e nos atuais");
	await healAbilities(a, { con: 4 }, { perm: true }); assert.deepEqual(hp(a), [40, 40]);
});

test("ninguém fica com menos de 0; Destreza 0 paralisa, Sabedoria 0 desmaia, e a recuperação levanta", async () => {
	const a = live();
	const r = await hurtAbilities(a, { dex: 30, wis: 10 });
	assert.deepEqual(r.lost, { dex: 12, wis: 10 });
	assert.deepEqual([...a.statuses].sort(), ["inconsciente", "paralisado"]);
	await healAbilities(a, { dex: 1 });
	assert.deepEqual([...a.statuses], ["inconsciente"]);
	await healAbilities(a, "dia");
	assert.deepEqual([...a.statuses], []);
});

test("Constituição 0 mata", async () => {
	const a = live();
	const r = await hurtAbilities(a, { con: 14 });
	assert.equal(a.system.attributes.hp.state, "morto");
	assert.ok(r.dead);
});

test("dano permanente não volta com descanso, só com magia", async () => {
	const a = live();
	await hurtAbilities(a, { con: 1 }, { perm: true });
	await healAbilities(a, "dia");
	assert.equal(a.system.abilities.con.effectiveValue, 13);
	await healAbilities(a, 4, { perm: true });
	assert.equal(a.system.abilities.con.effectiveValue, 14);
});

test("a cura rolada (1d4) vai para a habilidade mais ferida primeiro", async () => {
	const a = live();
	await hurtAbilities(a, { str: 2, wis: 5 });
	const r = await healAbilities(a, 4);
	assert.deepEqual(r.healed, { wis: 3, str: 1 });
});

test("construto não sofre; morto-vivo só ignora as físicas; imunidade de poder vale para todas", async () => {
	assert.deepEqual([...immuneAbilities(live({}, { type: "construto" }))], ["str", "dex", "con", "int", "wis", "cha"]);
	assert.deepEqual([...immuneAbilities(live({}, { type: "mortoVivo" }))], ["str", "dex", "con"]);
	const a = live({ items: [{ type: "feat", name: "Corpo", flags: { trpg: { fx: [{ target: "imm.habilidade", value: 1 }] } } }] });
	const r = await hurtAbilities(a, { str: 3 });
	assert.deepEqual([r.lost, r.immune], [{}, true]);
});

test("Desfazer devolve a habilidade, os PV e tira a condição, até de quem morreu", async () => {
	const a = live({}, { hp: 25 });
	const r = await hurtAbilities(a, { con: 14 });
	globalThis.fromUuid = async () => a;
	const m = { id: "m", flags: { trpg: { targetResults: { undo: r.undo } } }, setFlag: async (_s, k, v) => { m.flags.trpg[k] = v; } };
	assert.equal(await undoDamage(m), true);
	assert.deepEqual([a.system.abilities.con.effectiveValue, ...hp(a), a.system.attributes.hp.state], [14, 25, 40, "ok"]);
});
