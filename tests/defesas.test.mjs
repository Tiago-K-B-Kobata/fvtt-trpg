// Imunidade, vulnerabilidade, incorpóreo, morto-vivo, cura acelerada e sangramento (Básico p. 228, 239 e 277).
import { test } from "node:test";
import assert from "node:assert/strict";
import { reduceDamage, isTouchAttack } from "../module/combat-rules.js";
import { bleedOutcome, defenseProfile, fastHealing, parseFastHealing, vitalConditions } from "../module/defesas.js";

const hit = (total, type, o = {}) => reduceDamage({ parts: [{ type, total }], ...o });
test("imunidade: o tipo some; os outros tipos passam", () => {
	const r = reduceDamage({ parts: [{ type: "slashing", total: 8 }, { type: "fire", total: 6 }], immune: ["fire"] });
	assert.deepEqual([r.base, r.final, r.immune], [14, 8, { fire: 6 }]);
	assert.equal(hit(9, "piercing", { immune: ["physical"] }).final, 0);
	assert.equal(hit(9, "fire", { immune: ["physical"] }).final, 9);
});
test("vulnerabilidade: 20 de frio viram 30 (exemplo do livro), só naquele tipo e arredondando para baixo", () => {
	assert.equal(hit(20, "cold", { vulnerable: ["cold"] }).final, 30);
	assert.equal(hit(7, "cold", { vulnerable: ["cold"] }).final, 10);
	const r = reduceDamage({ parts: [{ type: "slashing", total: 8 }, { type: "cold", total: 6 }], vulnerable: ["cold"], re: "frio 5" });
	assert.deepEqual([r.final, r.vulnerable, r.re.cold], [8 + 9 - 5, { cold: 3 }, 5]);
	assert.equal(hit(20, "cold", { vulnerable: ["cold"], multiplier: 0.5 }).final, 15);
});
test("incorpóreo: arma comum não atinge; mágica tem 50%; essência ignora; toque espectral não falha", () => {
	const inc = (attack, d100, type = "slashing") => hit(10, type, { incorporeal: true, d100, attack });
	assert.equal(inc({ fromWeapon: true }, 99).final, 0);
	assert.equal(inc({ fromWeapon: true, magic: true }, 50).final, 0);
	assert.equal(inc({ fromWeapon: true, magic: true }, 51).final, 10);
	assert.equal(inc({ magic: true }, 1, "force").final, 10);
	assert.equal(inc({ fromWeapon: true, magic: true, ghostTouch: true }, 1).final, 10);
	assert.equal(inc({ fromWeapon: true, incorporeal: true }, 1).final, 10);
	assert.match(inc({ fromWeapon: true }, 99).ghost, /comum/);
	assert.match(inc({ magic: true }, 12).ghost, /12/);
	const mixed = reduceDamage({ parts: [{ type: "fire", total: 6 }, { type: "force", total: 4 }], incorporeal: true, d100: 10, attack: { magic: true } });
	assert.equal(mixed.final, 4);
});
test("morto-vivo: energia negativa cura em vez de ferir; vivos não mudam", () => {
	const r = reduceDamage({ parts: [{ type: "necrotic", total: 9 }, { type: "slashing", total: 4 }], undead: true });
	assert.deepEqual([r.final, r.heal], [4, 9]);
	assert.deepEqual([hit(9, "necrotic").final, hit(9, "necrotic").heal], [9, 0]);
});
test("perfil: junta as listas da ficha, o texto livre, o tipo de criatura e a condição", () => {
	const actor = { type: "npc", statuses: new Set(["incorporeo"]), system: { details: { type: { value: "mortoVivo" } }, traits: { di: { value: ["cold"], custom: "Veneno; Fogo" }, dv: { value: [], custom: "ácido" }, ci: { value: [], custom: "Acertos críticos" } } } };
	const p = defenseProfile(actor);
	assert.deepEqual([[...p.immune].sort(), [...p.vulnerable], p.undead, p.incorporeal, p.critImmune], [["cold", "fire"], ["acid"], true, true, true]);
	const empty = defenseProfile({ system: {} });
	assert.deepEqual([empty.immune.size, empty.undead, empty.incorporeal, empty.critImmune], [0, false, false, false]);
	assert.equal(defenseProfile({ type: "character", flags: { trpg: { undead: true } }, system: {} }).undead, true);
});
test("ataque de criatura incorpórea é sempre de toque", () => {
	const claw = { system: { actionType: "mwak" }, actor: { statuses: new Set(["incorporeo"]) } };
	assert.equal(isTouchAttack(claw), true);
	claw.actor.statuses.clear();
	assert.equal(isTouchAttack(claw), false);
});
test("cura acelerada: lê '5' e '5/ácido ou fogo'; para no máximo e não recupera o que não pode", () => {
	assert.deepEqual(parseFastHealing("5/ ácido ou fogo"), { value: 5, except: ["acid", "fire"] });
	assert.deepEqual(parseFastHealing("cura acelerada 3"), { value: 3, except: [] });
	assert.equal(parseFastHealing(""), null);
	assert.equal(fastHealing({ value: 5, hp: 20, max: 40 }), 5);
	assert.equal(fastHealing({ value: 5, hp: 38, max: 40 }), 2);
	assert.equal(fastHealing({ value: 5, hp: 20, max: 40, blocked: 18 }), 2);
	assert.equal(fastHealing({ value: 5, hp: 40, max: 40 }), 0);
	assert.equal(fastHealing({ value: 5, hp: -30, max: 40, dead: true }), 0);
	assert.equal(fastHealing({ value: 5, hp: 20, max: 40, healed: 38, cap: 40 }), 2, "limite opcional até descansar");
});
test("0 PV ou menos: inconsciente e sangrando; curar 1 PV estanca; com 1 PV ou mais acorda", () => {
	assert.deepEqual(vitalConditions({ before: 5, now: 0, state: "negativo" }), { add: ["inconsciente", "sangrando"], remove: [] });
	assert.deepEqual(vitalConditions({ before: -3, now: -5, state: "negativo" }), { add: [], remove: [] }, "já estava caído: não volta a sangrar quem estabilizou… a não ser por novo golpe");
	assert.deepEqual(vitalConditions({ before: -5, now: -4, state: "negativo" }), { add: [], remove: ["sangrando"] });
	assert.deepEqual(vitalConditions({ before: -5, now: 3, state: "ok" }), { add: [], remove: ["sangrando", "inconsciente"] });
	assert.deepEqual(vitalConditions({ before: -5, now: -20, state: "morto" }), { add: [], remove: ["sangrando"] });
	assert.deepEqual(vitalConditions({ before: 5, now: -20, state: "morto" }), { add: [], remove: [] });
	assert.deepEqual(vitalConditions({ before: 5, now: 0, state: "negativo", bleeds: false }), { add: ["inconsciente"], remove: [] });
});
test("teste para parar de sangrar: Constituição CD 15", () => {
	assert.equal(bleedOutcome(15), "estabilizou");
	assert.equal(bleedOutcome(14), "perde");
});
