// Itens mágicos dos outros livros: viram item de ficha, com base, bônus e preço; desligar o livro tira da busca.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareLibrary } from "../module/assistente.js";
import { itemFromRef, magicCatalog } from "../module/tesouro.js";
import { lib as base } from "./helpers/ficha.mjs";
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const raw = json("livros/itens-outros.json");
const lib = prepareLibrary({ ...base, treasure: json("livros/basico-tesouro.json"), gear: json("livros/basico-itens.json"), hazards: json("livros/basico-perigos.json"), forge: json("forja.json"), spells: json("acervo-magias.json").spells, more: [raw] });
test("cada item novo abre como item, com nome, texto e preço do livro", () => {
	assert.ok(raw.items.length >= 40);
	for (const x of raw.items) {
		const d = itemFromRef({ src: "pronto", id: x.id }, lib);
		assert.ok(d.name && d.system.description.value.length > 20, x.name); assert.ok(!/undefined|NaN/.test(JSON.stringify(d)), x.name);
		if (x.kind === "arma") { assert.equal(d.type, "weapon", x.name); assert.ok(d.system.damage.parts.length, x.name); }
		if (x.price && x.kind !== "municao") assert.equal(d.system.price, x.price, x.name);
	}
});
test("livro desligado some da busca do Tesouro", () => {
	const has = (l) => magicCatalog(l).some((r) => r.id === "pronto:monoculo-da-aguia");
	assert.ok(has(lib)); assert.ok(!has({ ...lib, off: new Set(["itens"]) }));
});
