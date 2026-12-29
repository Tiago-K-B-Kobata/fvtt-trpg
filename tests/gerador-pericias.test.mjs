// Gerador de NPC: perícias que combinam com a classe; NPC não é herói (pontos de ação).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareLibrary } from "../module/assistente.js";
import { generateNpc } from "../module/gerador.js";
import { planState } from "../module/plano-ficha.js";
import { lib as base } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, more: ["compilado-talentos", "classes-prestigio", "classes-novas", "racas-outros"].map(read) });
const dice = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const skills = (cls, s, extra = {}) => planState(generateNpc(lib, { race: "humano", class: cls, level: 3, ...extra }, dice(s * 7919)).plan, lib).skills;
const share = (cls, good, extra) => { let hit = 0, all = 0, craft = 0; for (let s = 1; s <= 10; s++) for (const k of skills(cls, s, extra)) { all++; if (good.includes(k)) hit++; if (/^ofi/.test(k)) craft++; } return { hit: hit / all, craft: craft / all }; };
const LIKED = { guerreiro: ["ath", "init", "inti", "cav"], ladino: ["fur", "lad", "prc", "acr", "eng", "init", "obinf", "intu"], mago: ["conArc", "ide", "conHis", "prc"] };
test("a maioria das perícias típicas da classe aparece, bem mais que na Surpresa", () => {
	for (const [cls, good] of Object.entries(LIKED)) { const mean = (extra) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].reduce((t, s) => t + skills(cls, s, extra).filter((k) => good.includes(k)).length, 0) / 10, [fit, wild] = [mean({}), mean({ surprise: true })]; assert.ok(fit >= wild * 1.4 && fit >= 2.3, `${cls}: ${fit} x ${wild}`); }
});
test("sobra acaso para virar gancho: de vez em quando sai um Ofício ou saber fora do comum", () => {
	const odd = []; for (let s = 1; s <= 25; s++) odd.push(...skills("guerreiro", s, { level: 1 }).filter((k) => /^(ofi|con)/.test(k))); assert.ok(odd.length >= 3, `só ${odd.length}`); assert.ok(odd.length <= 38, `demais: ${odd.length}`); // perto de uma por NPC
});
test("ainda há variedade, a Surpresa continua solta e toda classe consegue escolher", () => {
	assert.ok(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => skills("guerreiro", s).toSorted().join())).size >= 4); assert.ok(share("guerreiro", [], { surprise: true }).craft > 0.12);
	for (const c of lib.classes.filter((x) => !x.prestige && !x.ally && !x.hidden)) { const s = skills(c.id, 3, { level: 1 }); assert.equal(new Set(s).size, s.length, c.id); assert.ok(s.length > 0, c.id); }
});
test("NPC gerado não tem pontos de ação; herói tem", async () => {
	globalThis.game = { ...globalThis.game, settings: { get: () => true } }; const P = await import("../module/pontos-acao.js"); const fn = P.pointsOf;
	 assert.notEqual(fn({ type: "character", flags: {}, getFlag: () => 1 }), null); assert.equal(fn({ type: "character", flags: { trpg: { npc: { profile: "comum" } } }, getFlag: () => 1 }), null);
});
