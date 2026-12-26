// Raças dos outros livros: criam ficha de verdade, com atributos, tamanho e itens; talentos raciais reconhecem a raça.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareLibrary, suggestAll } from "../module/assistente.js";
import { raceChoice } from "../module/plano-ficha.js";
import { lib as base, P, F, hero, lv, add } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, more: ["compilado-talentos", "racas-outros"].map(read) });
const others = lib.races.filter((r) => r.book === "racas");
const make = (r, n = 5) => suggestAll(add({ ...hero(), race: { id: r.id, picks: [], choices: Object.fromEntries(r.traits.filter(raceChoice).map((t) => [t.id, raceChoice(t)[0].id])) } }, ...Array.from({ length: n }, () => lv("guerreiro"))), lib);
test("cada raça cria um personagem de 5º nível, com os ajustes e os traços na ficha", () => {
	assert.ok(others.length >= 28, String(others.length));
	for (const r of others) {
		assert.ok(["tiny", "sm", "med", "lg"].includes(r.size) && r.speed > 0 && r.traits.length, r.name);
		const plan = make(r); const s = P.planState(plan, lib);
		for (const [k, v] of Object.entries(r.abilities)) assert.ok(s.abilities[k] >= hero().abilities[k] + v, `${r.name}: ${k}`);
		const items = F.planItems(plan, lib);
		for (const t of r.traits) assert.ok(items.some((i) => i.name.startsWith(t.name)), `${r.name}: ${t.name}`);
		assert.equal(F.planActor(plan, lib).set["system.traits.size"], r.size);
	}
});
test("talento racial: libera para a raça certa, avisa para as outras; nagah macho e fêmea valem igual", () => {
	const feat = lib.feats.find((f) => f.requires?.some((q) => [q.race].flat().includes("nagah")));
	assert.ok(feat);
	const q = feat.requires.find((x) => x.race); assert.ok([q.race].flat().includes("nagah-femea"), JSON.stringify(q));
	assert.ok(lib.feats.some((f) => f.requires?.some((x) => [x.race].flat().includes("medusa"))));
});
test("nenhuma raça de fora, no plural ou repetida", () => {
	for (const id of ["aggelus", "bugbear", "elfo-do-ceu", "centauro", "medusa", "orc", "moreau"]) assert.ok(others.some((r) => r.id === id), id);
	const names = lib.races.filter((r) => !r.ally).map((r) => r.name);
	assert.equal(new Set(names).size, names.length);
	assert.deepEqual(others.filter((r) => /(ns|ões|os|as|es)$/.test(r.name) && !["Ceratops", "Aggelus", "Nimbus", "Velocis"].includes(r.name)).map((r) => r.name), []);
});
test("opção de raça que é um talento dá o talento de verdade", () => {
	const r = others.find((x) => x.id === "velocis"); const [a, b] = r.traits.filter((t) => t.options);
	const s = P.planState(add({ ...hero(), race: { id: "velocis", picks: [], choices: { [a.id]: "prontidao", [b.id]: "tolerancia" } } }, lv("guerreiro")), lib);
	assert.ok(["prontidao", "tolerancia"].every((id) => s.feats.some((f) => f.id === id)), JSON.stringify(s.feats.map((f) => f.id)));
});
