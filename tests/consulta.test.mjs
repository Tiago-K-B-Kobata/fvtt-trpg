// Consulta rápida: busca sem acento, nome primeiro, todas as condições explicadas; e o aviso de módulos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ENTRIES, GROUPS, search } from "../module/consulta.js";
import { CONDITIONS } from "../module/rules.js";
import { conflicts } from "../module/modulos.js";

test("busca acha sem acento, põe o nome na frente e filtra por assunto", () => {
	assert.equal(search("misericordia")[0].name, "Golpe de misericórdia"); assert.equal(search("derrubar")[0].name, "Derrubar");
	assert.ok(search("", "condicao").every((e) => e.group === "condicao")); assert.equal(search("xyzxyz").length, 0); assert.equal(search("").length, ENTRIES.length);
});
test("todo texto existe, sem repetir nome no mesmo assunto; toda condição com efeito aparece", () => {
	const seen = new Set();
	for (const e of ENTRIES) { assert.ok(e.text && GROUPS[e.group], e.name); const k = `${e.group}/${e.name}`; assert.ok(!seen.has(k), k); seen.add(k); }
	for (const c of Object.values(CONDITIONS)) assert.ok(seen.has(`condicao/${c.label}`), c.label);
	assert.match(search("abalado", "condicao")[0].text, /−2 em ataques/);
});
test("módulos: avisa só dos ligados que fazem o mesmo, e não repete o que a pessoa já dispensou", () => {
	const on = (ids) => ({ get: (id) => (ids.includes(id) ? { active: true } : undefined) });
	assert.deepEqual(conflicts(on([])), []);
	const got = conflicts(on(["midi-qol", "autoanimations"])); assert.deepEqual(got.map((c) => c.id), ["midi-qol", "autoanimations"]); assert.ok(got.every((c) => c.name && c.does));
	assert.deepEqual(conflicts(on(["midi-qol"]), ["midi-qol"]), []);
});
