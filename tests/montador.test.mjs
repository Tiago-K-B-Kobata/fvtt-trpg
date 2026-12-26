// Montador de Magias: do formulário à magia pronta, com as regras do livro.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeActor, makeItem } from "./helpers/fake-foundry.mjs";
const { spells } = JSON.parse(fs.readFileSync(new URL("../data/acervo-magias.json", import.meta.url), "utf8"));
const M = await import("../module/montador.js");
const A = await import("../module/acervo.js");
const base = { ...M.BLANK, name: "Lança de Gelo", level: 3, list: "arcana", school: "frio", activation: "action", rangeUnits: "m", range: 30, areaType: "line", area: 30, durationUnits: "inst", save: "reflex", saveEffect: "half", action: "save", damage: [{ formula: "6d6", type: "cold" }], text: "Uma lança de gelo <b>corta</b> o ar." };

test("média de uma fórmula de dano", () => {
	assert.equal(M.average("6d6"), 21);
	assert.equal(M.average("4d8+7"), 25);
	assert.equal(M.average("100"), 100);
	assert.equal(M.average("@x"), null);
});
test("referência por círculo sai das magias do livro", () => {
	const r = M.damageReference(spells);
	assert.ok(r[3].median >= 14 && r[3].median <= 28, JSON.stringify(r[3]));
	assert.ok(r[3].min <= r[3].median && r[3].median <= r[3].max);
	assert.ok(r[3].count > 3);
});
test("monta a magia com todos os campos que o sistema usa", () => {
	const d = M.buildSpell(base);
	assert.equal(d.type, "spell");
	assert.deepEqual(d.system.damage.parts, [["6d6", "cold"]]);
	assert.deepEqual([d.system.target.type, d.system.target.value, d.system.target.width, d.system.target.units], ["line", 30, 1.5, "m"]);
	assert.equal(d.system.save.ability, "reflex");
	assert.equal(d.flags.trpg.saveEffect, "half");
	assert.equal(d.system.level, 3);
});
test("texto no formato do livro, com o que o mestre digitou escapado", () => {
	const h = M.buildSpell(base).system.description.value;
	assert.match(h, /Arcana 3 \(frio\)/);
	assert.match(h, /<strong>Área:<\/strong> linha/);
	assert.match(h, /<strong>Teste de Resistência:<\/strong> Reflexos reduz à metade/);
	assert.match(h, /&lt;b&gt;corta&lt;\/b&gt;/);
	assert.match(h, /6d6 pontos de dano de frio/);
});
test("por turno, continua ativa e segundo dano entram nas mesmas peças das magias do livro", () => {
	const d = M.buildSpell({ ...base, dotFormula: "2d4", dotType: "acid", dotTurns: "2", dotWho: "alvo", activeTurns: 10, activeAction: "ação padrão", activeText: "outra lança", altFormula: "6d10", altLabel: "No gelo" });
	const it = makeItem(makeActor({ classes: [{ levels: 6, bab: "low" }] }), { type: "spell", system: d.system, flags: d.flags });
	assert.deepEqual(it.dotData.formulas, ["2d4"]);
	assert.equal(d.flags.trpg.active.turns, 10);
	assert.equal(d.system.damage.versatile, "6d10");
	const clean = M.buildSpell(base).flags.trpg;
	assert.ok(!clean.dot && !clean.active && !clean.altLabel, "sem sobra do que ficou vazio");
});
test("avisos: o que falta impede criar; fora da curva só avisa", () => {
	const ref = M.damageReference(spells);
	assert.deepEqual(M.checkSpell(base, ref).errors, []);
	assert.equal(M.checkSpell({ ...base, name: " " }, ref).errors.length, 1);
	assert.equal(M.checkSpell({ ...base, damage: [{ formula: "6d", type: "" }] }, ref).errors.length, 1);
	assert.equal(M.checkSpell({ ...base, area: "" }, ref).errors.length, 1);
	const strong = M.checkSpell({ ...base, damage: [{ formula: "30d6", type: "cold" }] }, ref);
	assert.equal(strong.errors.length, 0);
	assert.match(strong.warnings.join(), /acima/);
	assert.match(M.checkSpell({ ...base, save: "", action: "save" }, ref).warnings.join(), /teste/);
});
test("começar de uma magia do livro preenche o formulário e volta igual", () => {
	for (const name of ["Bola de Fogo", "Flecha Ácida", "Convocar Relâmpagos", "Coluna de Chamas", "Curar Ferimentos Graves"]) {
		const s = spells.find((x) => x.name === name);
		const want = A.acervoItemData(s), got = M.buildSpell(M.fromAcervo(s));
		for (const k of ["actionType", "level", "range", "duration", "target"]) assert.deepEqual(got.system[k], want.system[k], `${name}: ${k}`);
		assert.deepEqual(got.system.damage, want.system.damage, name);
		assert.equal(got.system.save.ability, want.system.save.ability, name);
		for (const k of ["active", "saveEffect", "altLabel"]) assert.deepEqual(got.flags.trpg[k], want.flags.trpg[k], `${name}: ${k}`);
		assert.equal(got.flags.trpg.dot?.formula, want.flags.trpg.dot?.formula, name);
		assert.ok(!got.flags.trpg.acervoId, "cópia montada não é a do livro");
	}
});
test("fórmula pode começar por variável da ficha", () => {
	assert.deepEqual(M.checkSpell({ ...base, dotFormula: "@abilities.str.mod" }).errors, []);
	assert.deepEqual(M.checkSpell({ ...base, damage: [{ formula: "@mod + 2d6", type: "cold" }] }).errors, []);
	assert.equal(M.average("@mod+2d6"), null, "variável não tem média");
	assert.equal(M.checkSpell({ ...base, dotFormula: "@" }).errors.length, 1);
});
test("a outra fórmula também é conferida antes de criar", () => {
	assert.equal(M.checkSpell({ ...base, otherFormula: "1d6 +" }).errors.length, 1);
	assert.deepEqual(M.checkSpell({ ...base, otherFormula: "1d10" }).errors, []);
});
test("adaptar magia do livro mantém dano de atributo por turno e margem de crítico", () => {
	const s = { ...spells.find((x) => x.name === "Bola de Fogo"), effect: { action: "rsak", damage: [["4d6", ""]], crit: 19, dot: { formula: "1d4", turns: "3", who: "alvo", attr: "Constituição" } } };
	const want = A.acervoItemData(s), got = M.buildSpell(M.fromAcervo(s));
	assert.equal(got.flags.trpg.dot.attr, "Constituição");
	assert.deepEqual(got.system.critical, want.system.critical);
	assert.match(got.system.description.value, /1d4 de Constituição/);
	assert.ok(!M.buildSpell(base).system.critical, "sem margem própria, vale a regra normal (20)");
	assert.equal(M.checkSpell({ ...base, action: "rsak", critThreshold: 25 }).errors.length, 1);
});
test("texto da magia mostra o atributo por extenso, não o código da ficha", () => {
	const h = M.buildSpell({ ...base, damage: [{ formula: "2d8+@modconj", type: "slashing" }], dotFormula: "1d4+@modconj" }).system.description.value;
	assert.ok(!h.includes("@modconj"), h);
	assert.match(h, /2d8 \+ modificador do atributo de conjuração/);
});
