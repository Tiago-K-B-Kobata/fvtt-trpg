// Perícias do modelo da ficha × livro (Módulo Básico, p. 81–89).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const root = new URL("../", import.meta.url);
const skills = JSON.parse(fs.readFileSync(new URL("template.json", root), "utf8")).Actor.templates.creature.skills;
const config = fs.readFileSync(new URL("module/config.js", root), "utf8");
const block = config.slice(config.indexOf("TRPG.skills = {"));
const ids = [...block.slice(0, block.indexOf("};")).matchAll(/^\t(\w+):/gm)].map((m) => m[1]);
// atributo, só treinada, penalidade de armadura
const LIVRO = {
	acr: ["dex", 0, 1], ani: ["cha", 1, 0], ath: ["str", 0, 1], atu: ["cha", 0, 0], cav: ["dex", 0, 0], cur: ["wis", 0, 0],
	dip: ["cha", 0, 0], eng: ["cha", 0, 0], fur: ["dex", 0, 1], ide: ["int", 1, 0], init: ["dex", 0, 0], inti: ["cha", 0, 0],
	intu: ["wis", 0, 0], lad: ["dex", 1, 1], obinf: ["cha", 0, 0], prc: ["wis", 0, 0], sur: ["wis", 0, 0],
};
test("atributo, treino e penalidade de armadura de cada perícia são os do livro", () => {
	const got = Object.fromEntries(Object.keys(LIVRO).map((k) => [k, [skills[k].ability, +!!skills[k].st, +!!skills[k].pda]]));
	assert.deepEqual(got, LIVRO);
	for (const [k, s] of Object.entries(skills)) if (/^(con|ofi)/.test(k)) assert.equal(s.ability, "int", k);
});
test("toda perícia da lista existe no modelo da ficha e vice-versa", () => {
	assert.deepEqual([...ids].sort(), Object.keys(skills).sort());
});
