// Gerador de NPC: todo talento e classe de prestígio sorteado cumpre os pré-requisitos; o que o mestre fixa é respeitado.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { openNeeds, prepareLibrary } from "../module/assistente.js";
import { generateNpc, npcGear, problemsIn } from "../module/gerador.js";
import { cartEntry, cartItems, shopCatalog, startingMoney } from "../module/loja.js";
import { planState } from "../module/plano-ficha.js";
import { lib as base } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, gear: read("basico-itens"), forge: JSON.parse(fs.readFileSync(new URL("../data/forja.json", import.meta.url), "utf8")), hazards: read("basico-perigos"), treasure: read("basico-tesouro"), more: ["compilado-talentos", "classes-prestigio", "classes-novas", "racas-outros"].map(read) });
const dice = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
test("40 NPCs ao acaso: sem pré-requisito faltando e sem escolha em aberto", () => {
	const bad = []; for (let i = 0; i < 40; i++) { const n = generateNpc(lib, { level: 1 + (i % 10) }, dice(i + 1)); const p = problemsIn(n.plan, lib), o = openNeeds(n.plan, lib); if (p.length || o.length) bad.push(`${n.plan.race.id}/${n.plan.levels[0].class} ${n.plan.levels.length}: ${p.slice(0, 2)} ${o.slice(0, 2).map((x) => x.key)}`); }
	assert.deepEqual(bad, []);
});
test("bases do mestre: raça, classe, nível e talento num nível certo", () => {
	const n = generateNpc(lib, { race: "anao", class: "guerreiro", level: 5, feats: [{ id: "ataque-poderoso", at: 3 }] }, dice(5));
	assert.equal(n.plan.race.id, "anao"); assert.ok(n.plan.levels.length === 5 && n.plan.levels.every((l) => l.class === "guerreiro")); assert.deepEqual(n.unmet, []);
	assert.ok(!JSON.stringify(n.plan.levels.slice(0, 2)).includes('"ataque-poderoso"') && JSON.stringify(n.plan.levels.slice(2)).includes('"ataque-poderoso"'));
});

const spellsOf = (p) => p.levels.flatMap((l) => l.spells ?? []);
test("magos diferentes saem com magias e perícias diferentes, sem repetir magia", () => {
	const all = [1, 2, 3, 4, 5, 6].map((s) => generateNpc(lib, { race: "humano", class: "mago", level: 3 }, dice(s * 7919)).plan);
	assert.ok(new Set(all.map((p) => spellsOf(p).toSorted().join())).size >= 5); assert.ok(new Set(all.map((p) => p.levels.flatMap((l) => l.skills ?? []).toSorted().join())).size >= 4);
	for (const p of all) { const s = spellsOf(p); assert.equal(new Set(s).size, s.length); assert.ok(s.every((id) => lib.spells.some((x) => x.id === id && x.lists.arcana <= 2)), "só magia que existe e que o nível alcança"); }
});
test("sorteio coerente: a escola do mago se repete mais que na Surpresa", () => {
	const focus = (surprise) => { let sum = 0; for (let s = 1; s <= 12; s++) { const n = generateNpc(lib, { race: "humano", class: "mago", level: 5, surprise }, dice(s * 104729)); const c = {}; for (const id of spellsOf(n.plan)) { const k = lib.spells.find((x) => x.id === id).school; c[k] = (c[k] ?? 0) + 1; } sum += Math.max(...Object.values(c)) / spellsOf(n.plan).length; } return sum / 12; };
	const [coherent, wild] = [focus(false), focus(true)]; assert.ok(coherent > wild + 0.05, `${coherent.toFixed(2)} x ${wild.toFixed(2)}`);
});
test("talento pedido para um nível nunca vem antes dele, em vários sorteios", () => {
	for (let s = 1; s <= 8; s++) { const n = generateNpc(lib, { class: "guerreiro", level: 6, feats: [{ id: "ataque-poderoso", at: 4 }] }, dice(s * 17)); const at = n.plan.levels.findIndex((l) => JSON.stringify(l).includes('"ataque-poderoso"')) + 1; assert.ok(at >= 4 && !n.unmet.length, `sorteio ${s}: nível ${at}, faltou ${n.unmet}`); }
});
test("segunda classe e classe de prestígio entram no nível pedido, ou o gerador avisa", () => {
	const two = generateNpc(lib, { race: "humano", class: "guerreiro", level: 6, second: { id: "ladino", at: 4 } }, dice(3)); assert.deepEqual(two.plan.levels.map((l) => l.class), ["guerreiro", "guerreiro", "guerreiro", "ladino", "ladino", "ladino"]); assert.deepEqual(problemsIn(two.plan, lib), []);
	const early = generateNpc(lib, { race: "humano", class: "guerreiro", level: 1, prestige: { id: lib.classes.find((c) => c.prestige && !c.hidden && c.requires?.length).id, at: 1 } }, dice(4)); assert.equal(early.unmet.length, 1); assert.ok(early.plan.levels.every((l) => l.class === "guerreiro"), "não burla o requisito");
});
