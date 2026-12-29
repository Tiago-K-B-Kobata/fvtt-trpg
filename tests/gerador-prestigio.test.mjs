// Gerador de NPC: mirar nos pré-requisitos (prestígio, cadeia de talentos, divindade).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { openNeeds, prepareLibrary } from "../module/assistente.js";
import { generateNpc, problemsIn } from "../module/gerador.js";
import { cartEntry, cartItems, shopCatalog, startingMoney } from "../module/loja.js";
import { planState } from "../module/plano-ficha.js";
import { lib as base } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, gear: read("basico-itens"), forge: JSON.parse(fs.readFileSync(new URL("../data/forja.json", import.meta.url), "utf8")), hazards: read("basico-perigos"), treasure: read("basico-tesouro"), more: ["compilado-talentos", "classes-prestigio", "classes-novas", "racas-outros"].map(read) });
const dice = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

const enters = (id, seed = 1, extra = {}) => { const n = generateNpc(lib, { level: 12, prestige: { id, at: 5 }, ...extra }, dice(seed)); return { n, at: n.plan.levels.findIndex((l) => l.class === id) + 1, bad: problemsIn(n.plan, lib) }; };
test("prestígio: monta raça, tendência, perícias e talentos para entrar, inclusive com duas conjurações", () => {
	for (const id of ["algoz", "assassino", "teurgista-mistico", "aeronauta-goblin", "cavaleiro-feerico", "armadilheiro", "carteador", "herdeiro-planar", "engenheiro-de-guerra"]) { const { n, at, bad } = enters(id); assert.ok(at >= 5, `${id} não entrou`); assert.deepEqual([bad, n.unmet], [[], []], id); }
	assert.equal(enters("assassino").n.plan.alignment.includes("g"), false);
});
test("exigência de história vira lista para o mestre confirmar; requisito impossível no nível é avisado", () => {
	const guard = enters("mosqueteiro-imperial"); assert.ok(guard.at && guard.n.checks.some((c) => /Mosqueteiros/.test(c)), "entra e avisa");
	const arch = enters("arquimago"); assert.equal(arch.at, 0); assert.equal(arch.n.unmet.length, 1); assert.deepEqual(arch.bad, []);
});
test("talento pedido puxa a cadeia: Especialização em Arma vem com Foco em Arma antes", () => {
	const n = generateNpc(lib, { race: "humano", class: "guerreiro", level: 6, feats: [{ id: "especializacao-em-arma", at: 4 }] }, dice(9)); assert.deepEqual([n.unmet, problemsIn(n.plan, lib)], [[], []]);
});
test("Devoto só com deus que aceita a raça ou a classe; a divindade fixada pelo mestre vale", () => {
	for (let s = 1; s <= 6; s++) assert.deepEqual(problemsIn(generateNpc(lib, { level: 3, feats: [{ id: "devoto", at: 1 }] }, dice(s * 31)).plan, lib), []);
	const priest = generateNpc(lib, { class: "clerigo", level: 3, deity: "thyatis" }, dice(2)).plan; assert.equal(priest.deity, "thyatis");
});
