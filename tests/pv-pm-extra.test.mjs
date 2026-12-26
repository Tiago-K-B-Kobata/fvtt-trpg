// Talento, item ou habilidade posto à mão que muda PV e PM máximos: entra no total sem ser gravado como valor da ficha.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, template, systemFor, deepMerge } from "./helpers/fake-foundry.mjs";
import { P, F, lib, hero, lv, add, apply, blank, live } from "./helpers/ficha.mjs";
const { vitalInputs, dropVitalTotals } = await import("../module/form-overrides.js");
const feat = (name, fx, extra = {}) => ({ name, type: "feat", system: {}, flags: { trpg: { fx, ...extra } } });
const base = (mp = 10) => deepMerge(systemFor("character", template.Actor), { attributes: { hp: { value: 30, max: 30 }, mp: { value: mp, max: mp } } });

test("PV fixo, PV por nível e PM entram no máximo; tirar o item tira o bônus", () => {
	const a = makeActor({ system: base(), items: [feat("Couro Duro", [{ target: "hp", value: 3 }]), feat("Vigor", [{ target: "hp.level", value: 1 }]), feat("Fonte", [{ target: "mp", value: "@car + 2" }])] });
	assert.equal(a.system.attributes.hp.max, 30 + 3 + 5);
	assert.equal(a.system.attributes.mp.max, 12);
	assert.deepEqual([a.system.attributes.hp.base, a.system.attributes.hp.extra], [30, 8]);
	assert.equal(a.system.attributes.hp.deathAt, -19, "o limite de morte acompanha");
	assert.equal(makeActor({ system: base() }).system.attributes.hp.max, 30);
});

test("não vale: situação, habilidade desligada, quem não tem PM, nível em branco", () => {
	const off = makeActor({ system: base(0), items: [feat("A", [{ target: "hp", value: 5, when: "em fúria" }]), feat("B", [{ target: "hp", value: 5 }], { toggle: true, active: false }), feat("C", [{ target: "mp", value: 4 }])] });
	assert.deepEqual([off.system.attributes.hp.max, off.system.attributes.mp.max], [30, 0]);
	const blankLevel = makeActor({ system: base(), classes: [{ levels: 3, bab: "high" }], items: [{ name: "Em branco", type: "class", system: { levels: 2, bab: "none" }, flags: { trpg: { plan: "class:em-branco" } } }, feat("Vigor", [{ target: "hp.level", value: 1 }])] });
	assert.equal(blankLevel.system.attributes.hp.max, 33);
});

test("ficha do assistente não conta duas vezes (Vitalidade já está no total)", () => {
	const plan = P.fillLevel(add(hero(), lv("guerreiro", { feats: [{ id: "vitalidade" }] })), lib);
	const a = live(apply(blank(), plan));
	assert.equal(a.system.attributes.hp.max, P.planState(plan, lib).hp);
	assert.equal(a.system.attributes.hp.extra, 0);
});

test("na ficha: jogando mostra o total e não grava; editando mostra e grava só o valor da ficha", () => {
	const a = makeActor({ system: base(), items: [feat("Couro Duro", [{ target: "hp", value: 3 }])] });
	assert.deepEqual(vitalInputs(a, true).hp, { shown: 33, extra: 3, hint: "30 na ficha + 3 de Couro Duro" });
	assert.equal(vitalInputs(a, false).hp.shown, 30);
	assert.equal(vitalInputs(makeActor({ system: base() }), true).hp.hint, "");
	const form = () => ({ system: { attributes: { hp: { value: 20, max: 33 }, mp: { max: 10 } } } });
	assert.deepEqual(dropVitalTotals(form(), a, true), { system: { attributes: { hp: { value: 20 }, mp: {} } } });
	assert.deepEqual(dropVitalTotals(form(), a, false), form(), "editando, 33 digitado é 33");
	assert.deepEqual(dropVitalTotals({ name: "x" }, a, true), { name: "x" });
});
