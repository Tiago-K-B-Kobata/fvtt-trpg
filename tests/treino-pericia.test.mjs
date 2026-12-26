// Treino em Perícia no assistente: a perícia escolhida fica, e só sai se outra fonte já a treina.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as A from "../module/assistente.js";
import * as P from "../module/plano-ficha.js";
import { lib as base } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = A.prepareLibrary({ ...base, more: [read("compilado-talentos")] }), ID = "treino-em-pericia";
const hero = () => { const p = A.suggestAll({ ...P.newPlan({ race: { id: "humano", picks: ["str", "con"], choices: {} }, abilities: { str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8 } }), levels: [{ class: "guerreiro" }, { class: "guerreiro" }, { class: "guerreiro" }] }, lib); return { ...p, levels: p.levels.map((l, i) => (i === 2 ? { ...l, feats: [] } : l)) }; };
const need = (p) => P.levelNeeds(p, lib, 2).find((n) => n.key === "feats"), option = (p) => A.needOptions(p, lib, 2, need(p)).find((o) => o.id === ID);
test("escolher a perícia pela tela grava, treina e não fica pendente", () => {
	const p = A.setPickChoice(A.togglePick(hero(), lib, 2, "feats", ID), lib, 2, "feats", 0, "prc");
	assert.deepEqual(p.levels[2].feats, [{ id: ID, choice: "prc" }]); assert.ok(P.planState(p, lib).skills.includes("prc")); assert.equal(need(p).missing, 0);
	const o = option(p); assert.equal(o.choice, "prc"); assert.ok(o.choices.some((c) => c.id === "prc"), "a lista mostra a que está escolhida"); assert.ok(o.choices.some((c) => c.id === "fur"), "e deixa trocar");
	assert.equal(A.setPickChoice(p, lib, 2, "feats", 0, "fur").levels[2].feats[0].choice, "fur");
	assert.deepEqual(A.cleanPlan(p, lib).levels[2].feats, p.levels[2].feats, "limpar de novo não perde");
});
test("perícia que outra fonte já treina continua recusada", () => {
	const p = hero(), known = P.planState(p, lib).skills[0];
	assert.deepEqual(A.togglePick(p, lib, 2, "feats", ID, known).levels[2].feats, [{ id: ID }]);
});
