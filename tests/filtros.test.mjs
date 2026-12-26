import test from "node:test";
import assert from "node:assert/strict";
import { countTags, matchesFilter, plain } from "../module/filtros.js";

test("busca ignora acento e maiúscula, no nome e na tag", () => {
	const e = { name: "Perícia Treinada", tags: ["Racial", "Poder Concedido"] };
	assert.equal(plain("  Ação "), "acao");
	for (const q of ["pericia", "PERÍCIA", "concedido", ""]) assert.ok(matchesFilter(e, { q }), q);
	assert.ok(!matchesFilter(e, { q: "combate" }));
});
test("tag escolhida é comparada inteira e soma com a busca", () => {
	const e = { name: "Esquiva", tags: ["Combate"] };
	assert.ok(matchesFilter(e, { tag: "combate" }));
	assert.ok(!matchesFilter(e, { tag: "comb" }), "pedaço de tag não vale como tag");
	assert.ok(!matchesFilter(e, { q: "furia", tag: "Combate" }));
});
test("conta quantos talentos têm cada tag, sem repetir grafia nem o mesmo talento", () => {
	assert.deepEqual(countTags([["Racial", "racial"], ["Combate"], ["combate", "Ágil"]]), [
		{ name: "Ágil", count: 1 },
		{ name: "Combate", count: 2 },
		{ name: "Racial", count: 1 },
	]);
	assert.deepEqual(countTags([]), []);
});
