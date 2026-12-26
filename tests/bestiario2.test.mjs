// Bestiário de Arton 2: toda criatura vira ficha, com PV, CA, ataques e testes iguais aos do livro.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { creatureData } from "../module/criaturas.js";
import { listOf, newState, creatureHTML } from "../module/criaturas-ui.js";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), "utf8"));
const two = read("livros/bestiario-2").creatures, one = read("livros/basico-criaturas").creatures;
const lib = { gear: read("livros/basico-itens"), forge: read("forja") };
test("cada criatura tem números inteiros, nome único e abre como ficha", () => {
	const ids = [...one, ...two].map((c) => c.id); assert.equal(new Set(ids).size, ids.length);
	for (const c of two) {
		assert.ok(c.hp > 0 && c.ac > 0 && c.level > 0 && c.cr >= 0, c.name); assert.ok(["tiny", "sm", "med", "lg", "huge", "grg", "colossal"].includes(c.size), `${c.name}: ${c.size}`);
		assert.ok(["animal", "construto", "espirito", "humanoid", "monstro", "mortoVivo"].includes(c.type), `${c.name}: ${c.type}`);
		for (const [k, v] of [...Object.entries(c.saves), ["init", c.init], ["percepção", c.perception]]) assert.ok(Number.isInteger(v), `${c.name}: ${k}`);
		assert.ok(c.attacks.length || c.specials.length, c.name);
		for (const a of c.attacks) assert.ok(!/^E |\d|^De /.test(a.name), `${c.name}: ${a.name}`);
		const d = creatureData(c, lib); assert.equal(d.system.attributes.hp.max, c.hp, c.name);
		assert.ok(d.items.length >= c.attacks.length, c.name);
		assert.ok(!/undefined|NaN/.test(creatureHTML(c, (x) => x)), c.name);
	}
});
test("filtro por livro", () => {
	const all = [...one, ...two];
	assert.equal(listOf(all, { ...newState(), book: "Bestiário de Arton 2" }).length, two.length); assert.ok(listOf(all, newState()).length > two.length);
});
