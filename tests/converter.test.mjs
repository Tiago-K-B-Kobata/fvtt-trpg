// Ficha feita à mão → ficha com plano: nada muda sem a pessoa marcar, e dali em diante sobe de nível pelo assistente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { P, F, lib, ELITE, blank, store, live, item, lv } from "./helpers/ficha.mjs";
import { systemFor, template, deepMerge } from "./helpers/fake-foundry.mjs";
const C = await import("../module/converter.js");
const A = await import("../module/assistente.js");
let n = 0;
const it = (type, name, system = {}, flags = {}) => ({ _id: `h${++n}`, type, name, img: "", system: deepMerge(systemFor(type, template.Item), system), flags: { trpg: flags } });
/** Bárbaro 3 / Clérigo 2 digitado à mão, com BBA e perícia errados. */
function byHand(extra = [], o = {}) {
	const doc = blank();
	for (const [k, v] of Object.entries({ ...ELITE, str: 19 })) doc.system.abilities[k].value = v;
	Object.assign(doc.system.attributes.hp, { value: 40, max: 47 });
	Object.assign(doc.system.attributes.mp, { value: 5, max: 6 });
	Object.assign(doc.system.details, { race: "Anão", alignment: "Leal e Bondoso" });
	doc.system.skills.ath.value = 1; doc.system.skills.prc.value = 1;
	doc.system.skills.ani.ability = "wis";
	doc.flags.trpg.deity = "Khalmyr";
	doc.items = [it("class", "Bárbaro", { levels: 3, bab: "med", hitDice: "d6" }), it("class", "Clérigo", { levels: 2, bab: "med" }), it("feat", "Vitalidade"), it("feat", "Fúria", { description: { value: "<p>Minha anotação</p>" } }), it("feat", "Dom do Vovô"), ...extra];
	return Object.assign(doc, o);
}
const take = (doc, choice) => { const r = C.convert(doc, lib); return { r, doc: store(doc, C.conversionChanges(doc, r, choice ?? r.rows.map((x) => x.id), lib)) }; };

test("reconhece raça, classes, perícias, talentos, deus e tendência; o que não acha fica como está", () => {
	const { plan, unknown } = C.convert(byHand(), lib);
	assert.deepEqual(plan.levels.map((l) => l.class), ["barbaro", "barbaro", "barbaro", "clerigo", "clerigo"]);
	assert.deepEqual([plan.race.id, plan.alignment, plan.deity, plan.adopted], ["anao", "lg", "khalmyr", 5]);
	const s = P.planState(plan, lib);
	assert.equal(s.abilities.str, 19, "a conta do plano bate com a ficha");
	assert.equal(s.abilities.con, ELITE.con);
	assert.ok(s.skills.includes("ath") && s.feats.some((f) => f.id === "vitalidade"));
	assert.deepEqual(unknown, ["Dom do Vovô"]);
	assert.equal(A.openNeeds(plan, lib).length, 0, "níveis antigos não cobram escolha");
	assert.equal(JSON.stringify(A.cleanPlan(plan, lib)), JSON.stringify(plan), "nem perdem o que já estava");
});

test("mostra antes e depois; sem marcar nada só guarda o plano", () => {
	const doc = byHand();
	const { r, doc: same } = take(doc, []);
	const by = Object.fromEntries(r.rows.map((x) => [x.label, [x.before, x.after]]));
	assert.deepEqual(by["Bárbaro: bônus de ataque"], ["Médio", "Alto"]);
	assert.deepEqual(by["Adestrar Animais: habilidade"], ["Sabedoria", "Carisma"]);
	assert.equal("Clérigo: bônus de ataque" in by, false, "o que está certo não aparece");
	assert.ok(r.rows.some((x) => x.kind === "auto" && x.label === "Fúria"));
	assert.deepEqual(same.system, doc.system);
	assert.deepEqual(same.items.map((i) => i.system), doc.items.map((i) => i.system));
	assert.equal(live(same).system.attributes.hp.max, 47);
	assert.ok(F.readPlan(same));
});

test("marcado, corrige; a anotação e o que a pessoa escreveu ficam", () => {
	const { doc } = take(byHand());
	assert.equal(item(doc, "class:barbaro").system.bab, "high");
	assert.equal(doc.system.skills.ani.ability, "cha");
	const rage = item(doc, "feature:barbaro/furia");
	assert.match(rage.system.description.value, /Minha anotação/);
	assert.equal(rage.flags.trpg.toggle, true); assert.ok(rage.flags.trpg.fx.length);
	assert.equal(live(doc).system.attributes.bab.total, 3 + 1);
	assert.equal(doc.items.length, 5, "não cria nem apaga item");
	assert.equal(live(doc).system.attributes.hp.max, 47, "Vitalidade já estava no valor digitado: não soma de novo");
});

test("depois sobe e desfaz pelo assistente, somando só a diferença", () => {
	const { doc } = take(byHand());
	const old = F.readPlan(doc);
	const next = P.fillLevel(P.withLevel(old, lv("barbaro")), lib);
	const up = store(doc, F.planChanges(doc, next, lib));
	assert.equal(item(up, "class:barbaro").system.levels, 4);
	assert.equal(up.items.filter((i) => i.type === "class").length, 2);
	assert.equal(up.system.attributes.hp.max - 47, P.planState(next, lib).hp - P.planState(old, lib).hp);
	const back = store(up, F.planChanges(up, P.withoutLastLevel(next), lib));
	assert.equal(back.system.attributes.hp.max, 47);
	assert.equal(back.items.length, doc.items.length);
	assert.throws(() => P.withoutLastLevel(old), /feito à mão/);
});

test("classe de fora dos livros: conta no nível, avisa e não vira nível em branco", () => {
	const doc = byHand([it("class", "Shinkan", { levels: 2 })]);
	const { r, doc: out } = take(doc);
	assert.deepEqual(r.outside, ["Shinkan"]);
	assert.equal(P.planState(r.plan, lib).level, 7);
	assert.equal(F.planItems(r.plan, lib).some((i) => i.flags.trpg.plan === "class:em-branco"), false);
	const more = store(out, F.planChanges(out, P.withLevel(r.plan, { class: null }), lib));
	assert.equal(live(more).system.details.level, 8);
});

test("ficha vazia, nível acima de 20, raça desconhecida e nomes repetidos não quebram", () => {
	assert.equal(C.convert(blank(), lib), null);
	const big = byHand([it("class", "Guerreiro", { levels: 30 })]);
	assert.ok(C.convert(big, lib).problem);
	const odd = byHand([it("feat", "Vitalidade"), it("feat", "VITALIDADE ")]); odd.system.details.race = "Centauro de fogo";
	const { r, doc } = take(odd);
	assert.equal(r.plan.race.id, "");
	const keys = doc.items.map((i) => i.flags.trpg.plan).filter(Boolean);
	assert.equal(new Set(keys).size, keys.length, "cada item com a sua marca");
	assert.equal(P.planState(r.plan, lib).feats.filter((f) => f.id === "vitalidade").length, 3);
});

test("desfazer a preparação devolve tudo; depois de subir de nível, primeiro desfaz o nível", () => {
	const start = byHand();
	const { r, doc } = take(start);
	const back = store(doc, C.revertChanges(doc));
	assert.deepEqual(back.system, start.system);
	assert.equal(F.readPlan(back), null);
	assert.deepEqual(back.items.map((i) => i.system.description?.value), start.items.map((i) => i.system.description?.value));
	assert.equal(live(back).system.attributes.bab.total, live(start).system.attributes.bab.total);
	const up = store(doc, F.planChanges(doc, P.fillLevel(P.withLevel(r.plan, lv("barbaro")), lib), lib));
	assert.equal(C.revertChanges(up), null);
	assert.equal(C.revertChanges(start), null);
});

test("números antes e depois mostram só o que muda; a tela explica em português", async () => {
	const U = await import("../module/converter-ui.js");
	const start = byHand([it("class", "Shinkan", { levels: 1 })]);
	const { r, doc } = take(start);
	const diff = C.numberChanges(C.sheetNumbers(live(start)), C.sheetNumbers(live(doc)));
	assert.ok(diff.some((d) => d.label === "Bônus base de ataque" && d.after === d.before + 1));
	assert.ok(diff.some((d) => d.label === "Adestrar Animais"));
	assert.equal(diff.some((d) => d.label === "PV máximo"), false);
	const ctx = U.converterContext(r, lib);
	assert.equal(ctx.summary, "Anão, Bárbaro 3, Clérigo 2, Shinkan 1");
	assert.deepEqual(ctx.groups.map((g) => g.title), ["Diferente do livro", "Automatizar"]);
	assert.match(ctx.notes.join(" "), /Shinkan: fora dos livros.*Dom do Vovô/);
	assert.doesNotMatch(JSON.stringify(ctx), /undefined|null|NaN/);
});
