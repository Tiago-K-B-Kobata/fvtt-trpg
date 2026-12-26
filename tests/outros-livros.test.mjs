// Outros livros nos assistentes: entram depois do Básico, o mestre desliga, repetido vale o do Básico, dados bem formados.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareLibrary, needOptions } from "../module/assistente.js";
import { isKnownTarget } from "../module/livros.js";
import { lib as base, lv, add, hero } from "./helpers/ficha.mjs";
const more = JSON.parse(fs.readFileSync(new URL("../data/livros/compilado-talentos.json", import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, more: [more] });
const need = { kind: "feat", key: "feats", index: 0 };
const plan = add(hero(), lv("guerreiro"));
test("os talentos do compilado aparecem com o nome do livro; os do Básico continuam os do Básico", () => {
	const all = needOptions(plan, lib, 0, need);
	assert.ok(all.some((o) => o.book === "Compilado de Talentos")); assert.equal(new Set(lib.feats.map((f) => f.id)).size, lib.feats.length, "sem repetidos");
	assert.equal(lib.feats.find((f) => f.id === "ataque-poderoso").book, undefined);
	assert.ok(!all.some((o) => ["desvantagem", "epico"].includes(o.type)), "desvantagens e épicos não aparecem para um 1º nível");
});
test("livro desligado some das escolhas, mas continua conhecido (quem já tem não perde)", () => {
	const off = { ...lib, off: new Set(["talentos"]) };
	assert.ok(needOptions(plan, off, 0, need).every((o) => o.book === "Módulo Básico")); assert.equal(off.feats.length, lib.feats.length);
});
test("dados: todo talento tem nome, página, texto e efeitos que o sistema entende; pré-requisito aponta para talento que existe", () => {
	const ids = new Set(lib.feats.map((f) => f.id)); const bad = [];
	for (const f of more.feats) {
		if (!f.name || !(f.page > 0) || !f.summary || !f.type || !f.id) bad.push(f.name);
		for (const e of [...(f.fx ?? []), ...(f.toggle?.fx ?? [])]) if (!isKnownTarget(e.target) || e.value === "") bad.push(`${f.name}: ${e.target}`);
		for (const r of f.requires ?? []) for (const x of r.any ?? [r]) if (x.feat && !ids.has(x.feat)) bad.push(`${f.name} pede ${x.feat}`);
	}
	assert.deepEqual(bad, []);
});
test("desvantagens: só se o mestre ligar, não obrigam, e cada uma dá um talento a mais", async () => {
	const { levelNeeds, planState } = await import("../module/plano-ficha.js");
	const keys = (p, l) => levelNeeds(p, l, 0).filter((n) => /desvantagem|troca/.test(n.key)).map((n) => `${n.key.split(":")[1]} ${n.missing}/${n.count}`);
	assert.deepEqual(keys(plan, lib), []);
	const on = { ...lib, drawbacks: 2 };
	assert.deepEqual(keys(plan, on), ["desvantagem 0/2"]);
	const flawed = structuredClone(plan); flawed.levels[0].raceFeats = { ...flawed.levels[0].raceFeats, "race-feats:desvantagem": [{ id: "tolo" }] };
	assert.deepEqual(keys(flawed, on), ["desvantagem 0/2", "troca 1/1"]);
	assert.ok(planState(flawed, on).feats.some((f) => f.id === "tolo"));
	assert.ok(needOptions(plan, on, 0, { kind: "feat", key: "race-feats:desvantagem", index: 0, types: ["desvantagem"] }).length > 15);
});
