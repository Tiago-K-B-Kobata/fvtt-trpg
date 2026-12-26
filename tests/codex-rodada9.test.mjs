// Achados do Codex na rodada 9, conferidos no livro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ELITE, F, P, add, hero, lib as book, lv } from "./helpers/ficha.mjs";
const A = await import("../module/assistente.js");
const M = await import("../module/magia-ativa.js");
const lib = A.prepareLibrary(book);
const spell = (name) => book.spells.find((s) => s.name === name);

test("Conhecimento Mágico: a magia fica na mesma classe quando outra passa a lançar círculos maiores", () => {
	const wise = { ...ELITE, int: 16, cha: 16 };
	const arcane = book.spells.find((s) => s.lists.arcana === 1).id;
	const start = add(hero({ abilities: wise }), lv("bardo"), lv("bardo"), lv("bardo", { feats: [{ id: "conhecimento-magico" }], featPicks: { "conhecimento-magico": [arcane] } }));
	const key = (p) => F.planItems(p, lib).find((i) => i.flags.trpg.plan.endsWith(`/${arcane}`)).flags.trpg.plan;
	const later = add(start, ...Array(7).fill(0).map(() => lv("mago")));
	assert.equal(key(start), `spell:bardo/${arcane}`);
	assert.equal(key(later), key(start));
});

test("desfazer o nível devolve a divindade de antes; trocar em cima tira a escolha que não serve", () => {
	const plan = add(hero({ deity: "" }), lv("guerreiro"), lv("clerigo"));
	const need = P.levelNeeds(plan, lib, 1).find((n) => n.kind === "deity");
	const chosen = A.togglePick(plan, lib, 1, need.key, "khalmyr");
	assert.equal(P.planState(chosen, lib).deity, "khalmyr");
	assert.equal(P.planState(P.withoutLastLevel(chosen), lib).deity, "");
	const other = A.togglePick(A.setDeity(plan, lib, "nimb"), lib, 1, need.key, "khalmyr");
	assert.equal(P.planState(other, lib).deity, "khalmyr", "a escolha da habilidade vale mais que a da criação");
	assert.equal(P.planState(P.withoutLastLevel(other), lib).deity, "nimb");
	const pal = add(hero({ deity: "" }), lv("paladino"));
	const n = P.levelNeeds(pal, lib, 0).find((x) => x.kind === "deity");
	if (n?.among) {
		const ok = A.togglePick(pal, lib, 0, n.key, book.deities.find((d) => n.among.includes(d.name)).id);
		const bad = book.deities.find((d) => !n.among.includes(d.name)).id;
		assert.equal(P.planState(A.setDeity(ok, lib, bad), lib).deity, bad);
		assert.equal(P.levelNeeds(A.setDeity(ok, lib, bad), lib, 0).find((x) => x.kind === "deity").missing, 1);
	}
	assert.equal(P.planState(A.setDeity(chosen, lib, ""), lib).deity, "");
});

test("só magia deixa de somar com magia (p. 154): talento e habilidade somam", () => {
	const make = (isSpellLike) => M.buildEffect({ item: { name: "X", isSpellLike, system: {} }, buff: { who: "eu", fx: [{ target: "ac", value: 2 }] } }).flags.trpg.spell;
	assert.equal(make(true), true);
	assert.equal(make(false), false);
});

test("magias que faltavam detalhe do texto", () => {
	const buff = (n) => spell(n).effect.buff;
	assert.match(buff("Apavorante Gás de Luigi").note, /\+8 em Sobrevivência/);
	assert.deepEqual(buff("Âncora Gravitacional").options.map((o) => o.cond ?? []), [["lento"], []]);
	assert.equal(buff("Âncora Gravitacional").cond, undefined);
	assert.match(buff("Transferência de Poder Divino").note, /do alvo/);
	assert.ok(buff("Névoa Mental").fx.some((e) => e.target === "ability" && e.value === -4 && e.when === "de Sabedoria"));
	assert.match(buff("Névoa Mental").note, /2d6 rodadas/);
	for (const [n, re] of [["Manto do Caos", /Leal.*confusa/], ["Aura Sagrada", /Maligna.*cega/], ["Aura Profana", /Bondosa.*1d6/], ["Escudo da Ordem", /Caótica.*lenta/]]) assert.match(buff(n).note, re, n);
});
