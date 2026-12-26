// Tendência exigida pela classe e "Me surpreenda" (o sorteio dentro da criação do jogador).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as A from "../module/assistente.js";
import { alignmentRules, generateNpc, pools, problemsIn, surpriseMe } from "../module/gerador.js";
import { stepIssues, wizardState } from "../module/assistente-ui.js";
import { lib as base } from "./helpers/ficha.mjs";
const json = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), "utf8")), read = (f) => json(`livros/${f}`);
const lib = A.prepareLibrary({ ...base, gear: read("basico-itens"), forge: json("forja"), hazards: read("basico-perigos"), treasure: read("basico-tesouro"), more: ["compilado-talentos", "classes-prestigio", "classes-novas", "racas-outros"].map(read) });
const dice = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), rules = (id) => alignmentRules(lib.classes.find((c) => c.id === id));
test("lê do texto a tendência que cada classe exige", () => {
	assert.deepEqual([rules("paladino"), rules("barbaro"), rules("ilusionista"), rules("necromante"), rules("linhagem-caotica"), rules("linhagem-celestial"), rules("linhagem-demoniaca"), rules("linhagem-diabolica"), rules("linhagem-ordeira"), rules("guerreiro")], [["l", "g"], ["!l"], ["!l"], ["!g"], ["c"], ["g"], ["!g", "!l"], ["e", "!c"], ["l"], []]);
	assert.equal(pools(lib).classes.filter((c) => alignmentRules(c).length).length, 17);
});
test("as 17 classes com exigência saem com tendência que serve, também em grupo de classes", () => {
	const bad = []; for (const c of pools(lib).classes.filter((x) => alignmentRules(x).length)) for (const s of [3, 8]) { const n = generateNpc(lib, { class: c.id, level: 2 }, dice(s * 211)); if (n.problems.length || problemsIn(n.plan, lib).length) bad.push(`${c.id} ${n.plan.alignment}`); }
	assert.deepEqual(bad, []); for (let s = 1; s <= 12; s++) assert.deepEqual(problemsIn(generateNpc(lib, { alignment: "ce", level: 1 }, dice(s * 37)).plan, lib), [], "tendência fixa só sorteia classe que serve");
	const odd = generateNpc(lib, { class: "paladino", alignment: "ce", level: 1 }, dice(5)); assert.equal(odd.plan.alignment, "ce"); assert.ok(odd.checks.some((x) => /tendência/.test(x)), "o mestre pediu os dois: obedece e avisa");
});
const clear = (ui) => Object.entries(stepIssues(ui, lib)).filter(([, l]) => l.length).map(([k, l]) => `${k}: ${l[0]}`);
test("Me surpreenda: do zero, em vários níveis, sai pronto para concluir, em 20 pontos e sem item mágico", () => {
	for (const [i, level] of [1, 1, 1, 4, 9].entries()) { const start = wizardState({ mode: "create", lib }); start.plan = A.setLevelCount(start.plan, lib, level); const ui = { ...start, ...surpriseMe(start, lib, dice(i * 53 + 2)) };
		assert.deepEqual(clear(ui), []); assert.equal(ui.plan.levels.length, level); assert.ok(A.pointCost(ui.plan.abilities) <= 20); assert.ok(Object.keys(ui.cart).length >= 2 && !Object.keys(ui.cart).some((k) => /^(forja|pronto|pocao)/.test(k)), Object.keys(ui.cart).join()); }
});
test("Me surpreenda respeita o que o jogador já escolheu: raça, habilidades, classe, talento, nome e compras", () => {
	let ui = wizardState({ mode: "create", lib, name: "Tork" }); ui.plan = A.setRace(ui.plan, lib, "anao"); ui.plan = A.setAbilities(ui.plan, lib, { str: 14, dex: 10, con: 14, int: 8, wis: 12, cha: 10 }); ui.abilitiesSet = true; ui.plan = A.setLevelClass(ui.plan, lib, 0, "clerigo"); ui.classSet = true; ui.plan = A.togglePick(ui.plan, lib, 0, "feats", "vitalidade"); ui.cart = { "item:tocha": 2 }; const feats = structuredClone(ui.plan.levels[0].feats); assert.ok(feats.length);
	const out = { ...ui, ...surpriseMe(ui, lib, dice(9)) }; assert.deepEqual([out.plan.race.id, out.plan.levels[0].class, out.name, out.cart, out.plan.levels[0].feats], ["anao", "clerigo", "Tork", { "item:tocha": 2 }, feats]); assert.equal(out.plan.abilities.str, 14); assert.deepEqual(clear(out), []);
});
