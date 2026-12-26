// Quebrar objetos (Básico p. 231) e painel de efeitos do mestre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OBJECTS, breakItem, itemDurability, objectDamage, objectState } from "../module/objetos.js";
import { effectRows } from "../module/party-summary.js";

const w = (name, p = {}, extra = {}) => ({ type: "weapon", name, system: { properties: p }, flags: { trpg: {} }, ...extra });
const armor = (type, name = "Armadura") => ({ type: "equipment", name, system: { armor: { type } }, flags: { trpg: {} } });
const rp = (o) => o && [o.rd, o.hp];

test("RD e PV pela tabela do livro: arma por mãos e material, escudo, armadura", () => {
	assert.deepEqual([w("Adaga", { lgt: true }), w("Machadinha", { lgt: true }), w("Espada Longa"), w("Clava"), w("Machado de Guerra", { two: true }), w("Arco Longo", { two: true }), w("Bordão", { two: true })].map((i) => rp(itemDurability(i))), [[10, 2], [5, 2], [10, 5], [5, 5], [10, 10], [5, 10], [5, 10]]);
	assert.deepEqual([armor("light"), armor("medium"), armor("heavy"), armor("shield", "Escudo Leve"), armor("shield", "Escudo Pesado")].map((i) => rp(itemDurability(i))), [[5, 20], [10, 30], [10, 40], [5, 10], [10, 20]]);
	assert.equal(itemDurability({ type: "feat", name: "X", system: {} }), null);
	assert.equal(itemDurability(w("Garra", {}, { system: { weaponType: "natural", properties: {} } })), null, "arma natural não é objeto");
});
test("tamanho: metade dos PV por categoria abaixo de Médio, o dobro por categoria acima", () => {
	assert.deepEqual(["tiny", "sm", "med", "lg", "huge"].map((s) => itemDurability(w("Espada Longa"), s).hp), [1, 2, 5, 10, 20]);
});
test("dano no objeto desconta a RD; adamante e aço-rubi não mudam a conta aqui; 0 PV destrói", () => {
	assert.deepEqual(objectDamage({ total: 13, rd: 10, hp: 5, lost: 0 }), { dealt: 3, lost: 3, left: 2, broken: false });
	assert.deepEqual(objectDamage({ total: 13, rd: 10, hp: 5, lost: 3 }), { dealt: 2, lost: 5, left: 0, broken: true });
	assert.deepEqual(objectDamage({ total: 8, rd: 10, hp: 5, lost: 0 }), { dealt: 0, lost: 0, left: 5, broken: false });
	assert.equal(objectDamage({ total: 13, rd: 10, hp: 5, ignoresRd: true }).dealt, 5);
	assert.ok(OBJECTS.some((o) => o.name === "Carroça" && o.ac === 3 && o.rd === 5 && o.hp === 60));
});
test("a arma guarda o dano; quebrada sai de uso; o cartão sabe devolver", async () => {
	const it = w("Espada Longa"); it.system.equipped = true; it.uuid = "I"; it.actor = { system: { traits: { size: "med" } } };
	it.update = async (u) => { for (const [k, v] of Object.entries(u)) { const p = k.split("."), l = p.pop(); p.reduce((x, q) => (x[q] ??= {}), it)[l] = v; } };
	assert.equal(objectState(it), null);
	await breakItem(it, { total: 12, rd: 10, hp: 5 });
	assert.deepEqual([objectState(it).label, it.system.equipped], ["3/5 PV", true]);
	const r = await breakItem(it, { total: 20, rd: 10, hp: 5 });
	assert.deepEqual([r.broken, objectState(it).label, it.system.equipped], [true, "Quebrada", false]);
	assert.deepEqual(r.updates, { "flags.trpg.objDamage": 5, "system.equipped": false });
});
test("painel do mestre: todos os efeitos, com rodadas, origem e o que dá para mexer", () => {
	const fx = (id, o) => ({ id, name: id, statuses: new Set(), ...o });
	const rows = effectRows([
		fx("Abalado", { statuses: new Set(["abalado"]), duration: { units: "rounds", value: 3 }, start: { round: 2, turn: 0 } }),
		fx("Flecha Ácida: dano por turno", { flags: { trpg: { dot: { left: 2 } } } }),
		fx("Fúria", { flags: { trpg: { toggleItem: "x" } }, duration: { units: "rounds", value: 7 }, start: { round: 1, turn: 0 } }),
		fx("Bônus fixo do item", { transfer: true }), fx("Desligado", { disabled: true }),
	], { round: 3, turn: 0 });
	assert.deepEqual(rows.map((r) => [r.name, r.left, r.timed]), [["Abalado", 2, true], ["Flecha Ácida: dano por turno", 2, true], ["Fúria", 5, true]]);
});
