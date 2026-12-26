// XP do livro (p. 245), corte pela média do grupo, tabela e ajuste do mestre, estimativa de perigo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crOf, crText, encounter, readTable } from "../module/encontro.js";
const party = (...levels) => levels.map((level) => ({ level }));
test("exemplos do livro: troll para quatro = 375 cada; gnoll não rende para o 6º nível", () => {
	assert.deepEqual([encounter([{ cr: 5, count: 1 }], party(5, 5, 5, 5)).total, encounter([{ cr: 5, count: 1 }], party(5, 5, 5, 5)).each], [1500, 375]);
	assert.equal(encounter([{ cr: 1, count: 1 }], party(6, 6, 6, 6)).total, 0);
	assert.equal(encounter([{ cr: 1, count: 1 }], party(5, 5, 5, 5)).total, 300, "quatro abaixo ainda rende tudo");
});
test("só divide entre quem participou, pela média deles; ND fração", () => {
	assert.equal(encounter([{ cr: "1/2", count: 6 }], party(1, 3)).each, 450);
	assert.equal(encounter([{ cr: "1/3", count: 3 }], party(1)).each, 300);
	assert.equal(encounter([{ cr: 2, count: 1 }], party(9, 3)).total, 600, "média 6: quatro abaixo");
});
test("tabela e ajuste do mestre", () => {
	const t = readTable("100, 80, 50, 0");
	assert.equal(encounter([{ cr: 3, count: 1 }], party(5), t).total, 450);
	assert.equal(encounter([{ cr: 1, count: 1 }], party(9), t).total, 0);
	assert.equal(encounter([{ cr: 4, count: 1, pct: 150 }], party(4)).total, 1800);
	assert.deepEqual(readTable("abc"), [100, 100, 100, 100, 100, 0]);
});
test("perigo estimado e grupo vazio", () => {
	const d = (foes, p) => encounter(foes, p).danger;
	assert.equal(d([{ cr: 5, count: 1 }], party(5, 5, 5, 5)), "na medida"); assert.equal(d([{ cr: 1, count: 1 }], party(5, 5, 5, 5)), "fácil");
	assert.equal(d([{ cr: 5, count: 3 }], party(5, 5, 5, 5)), "mortal"); assert.equal(d([{ cr: 8, count: 1 }], party(5, 5, 5, 5)), "difícil"); assert.equal(d([{ cr: 16, count: 1 }], party(5, 5, 5, 5)), "mortal");
	assert.deepEqual([encounter([{ cr: 1, count: 1 }], []).each, d([], party(1))], [0, ""]);
	assert.deepEqual([crOf("1/3"), crText(0.333), crText(0.5), crText(12)], [1 / 3, "1/3", "1/2", "12"]);
});
