// As classes de prestígio de todos os livros sobem até o último nível, com PV, magia somada e item de classe na ficha.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareLibrary, suggestAll } from "../module/assistente.js";
import { lib as base, P, F, hero, lv, add } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, more: ["compilado-talentos", "classes-prestigio", "classes-novas"].map(read) });
const build = (levels) => suggestAll(add(hero(), ...levels), lib);

test("prestígio: cada classe sobe até o último nível depois de 10 de uma básica, e as que somam magia aumentam os PM", () => {
	const all = lib.classes.filter((c) => c.book === "prestigio");
	assert.ok(all.length >= 107, String(all.length));
	for (const c of all) {
		const from = c.advances ? (c.advances.magic === "divina" ? ["clerigo"] : Array.isArray(c.advances.magic) ? ["mago", "clerigo"] : ["mago"]) : ["guerreiro"];
		const start = Array.from({ length: 10 }, (_x, i) => lv(from[i % from.length]));
		const before = P.planState(build(start), lib);
		const plan = build([...start, ...Array.from({ length: c.max }, () => lv(c.id))]);
		const s = P.planState(plan, lib);
		assert.equal(s.classes[c.id], c.max, c.name); assert.ok(s.hp > before.hp, `${c.name}: PV`);
		if (c.advances) assert.ok(Object.values(s.mp).reduce((a, b) => a + b, 0) > Object.values(before.mp).reduce((a, b) => a + b, 0), `${c.name}: soma na magia`);
		assert.ok(F.planItems(plan, lib).some((i) => i.type === "class" && i.name === c.name), c.name);
	}
});
test("conferido no livro: PM de quem não conjura, Con permanente nos PV, imunidades por nível", () => {
	const at = (id, n, from = "barbaro", k = 5) => P.planState(build([...Array.from({ length: k }, () => lv(from)), ...Array.from({ length: n }, () => lv(id))]), lib);
	const s = at("renegado-tribal", 1);
	assert.equal(s.mp["renegado-tribal"], 3 * 6 + s.mods.cha, "exemplo da p. 112: 5 + 3 por nível");
	assert.equal(at("mestre-do-iaijutsu", 3, "samurai").mp["mestre-do-iaijutsu"], 6);
	const p = lib.classes.find((c) => c.id === "predador-primal"); const a = at("predador-primal", 2), b = at("predador-primal", 3);
	assert.equal(b.abilities.con - a.abilities.con, 2); assert.equal(p.features.find((f) => f.name === "Físico Selvagem").steps.length, 4);
	const fx = (n) => P.planState(build([...Array.from({ length: 5 }, () => lv("mago")), ...Array.from({ length: n }, () => lv("drogadora"))]), lib).features.find((f) => f.name === "Imunidades").fx.map((e) => e.target);
	assert.deepEqual(fx(1), ["imm.doenca"]); assert.deepEqual(fx(2), ["imm.doenca", "imm.veneno"]); assert.equal(fx(6).length, 6);
});
test("escolhas permanentes das classes de prestígio: aparecem, e o bônus entra", () => {
	const with_ = lib.classes.filter((c) => c.prestige && c.features.some((f) => f.choice)); assert.ok(with_.length >= 22, String(with_.length));
	for (const c of with_) for (const f of c.features.filter((x) => x.choice)) { assert.equal(new Set(f.choice.options.map((o) => o.id)).size, f.choice.options.length, `${c.name}: ${f.name}`); assert.ok(f.choice.options.every((o) => o.summary), `${c.name}: ${f.name}`); }
	const plan = build([...Array.from({ length: 6 }, () => lv("guerreiro")), { ...lv("tirano-do-terceiro"), picks: { "aspecto-de-kallyadranoch": ["vermelho"] } }]);
	assert.ok(P.planState(plan, lib).features.find((f) => f.id === "aspecto-de-kallyadranoch").chosen[0].fx.some((e) => e.target === "imm.fire"));
});
