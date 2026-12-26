// Ligar/desligar habilidades, carga (Básico p. 141) e reservas extras de PM na ficha.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, notes, settings } from "./helpers/fake-foundry.mjs";
import { carryLimits, mpPoolLabels } from "../module/rules.js";
settings.set("trpg.loadPenalty", true);
const rage = (sys = {}, on = false) => ({ id: "r", type: "feat", name: "Fúria", system: sys, flags: { trpg: { toggle: true, active: on, fx: [{ target: "ac", value: -2 }] } } });
const wire = (i) => { i.update = async (u) => { for (const [k, v] of Object.entries(u)) { const ks = k.split("."); const last = ks.pop(); ks.reduce((o, x) => (o[x] ??= {}), i)[last] = v; } }; Object.defineProperty(i, "isOwner", { value: true, configurable: true }); i.actor.effects = []; i.actor.createEmbeddedDocuments = async (_t, l) => (i.actor.effects.push(...l), l); return i; };

test("ligar gasta 1 uso, desligar não gasta, sem usos avisa e não liga", async () => {
	const a = makeActor({ items: [rage({ uses: { value: 1, max: 2, per: "day" } })] });
	const r = wire(a.items.get("r"));
	assert.equal(await r.toggleActive(), true);
	assert.deepEqual([r.flags.trpg.active, r.system.uses.value], [true, 0]);
	assert.equal(await r.toggleActive(), false);
	assert.deepEqual([r.flags.trpg.active, r.system.uses.value], [false, 0]);
	assert.deepEqual(r.actor.effects.map((e) => e.statuses), [["fatigado"]], "a fúria cansa quando acaba");
	assert.equal(await r.toggleActive(), false);
	assert.equal(r.flags.trpg.active, false);
	assert.match(notes.at(-1)[1], /sem usos/i);
	const plain = wire(makeActor({ items: [rage()] }).items.get("r"));
	assert.equal(await plain.toggleActive(), true, "talento sem limite liga sempre");
});
test("o que está ligado vale nos números; descanso desliga", () => {
	assert.equal(makeActor({ items: [rage({}, true)] }).system.attributes.ac.value, makeActor({ items: [rage()] }).system.attributes.ac.value - 2);
	assert.deepEqual(makeActor({ items: [rage({}, true)] })._getRestItemUsesRecovery(), [{ _id: "r", "flags.trpg.active": false }]);
	assert.deepEqual(makeActor({ items: [rage()] })._getRestItemUsesRecovery(), []);
});
test("carga: 3 × Força sem penalidade, 10 × é o máximo", () => {
	assert.deepEqual(carryLimits(15), { light: 45, max: 150 });
	assert.deepEqual(carryLimits(18), { light: 54, max: 180 });
	assert.deepEqual(carryLimits(0), { light: 0, max: 0 });
});
test("acima do limite: −2 em Acrobacia, Atletismo, Furtividade e Ladinagem e −3 m; anão mantém o deslocamento", () => {
	const make = (kg, race = "Humano") => { const a = makeActor({ abilities: { str: 15 }, items: [{ type: "loot", name: "Peso", system: { quantity: 1, weight: kg } }] }); a.system.attributes.movement.walk = 9; a.system.details.race = race; a.prepareBaseData(); a.system.attributes.movement.walk = 9; a.prepareDerivedData(); return a; };
	const ok = make(45), heavy = make(46), dwarf = make(46, "Anão");
	for (const k of ["acr", "ath", "fur", "lad"]) assert.equal(heavy.system.skills[k].total, ok.system.skills[k].total - 2, k);
	assert.equal(heavy.system.skills.init.total, ok.system.skills.init.total);
	assert.deepEqual([ok, heavy, dwarf].map((a) => a.system.attributes.movement.walk), [9, 6, 9]);
	assert.equal(heavy.system.attributes.encumbrance.heavy, true);
	assert.equal(dwarf.system.skills.acr.total, heavy.system.skills.acr.total, "a penalidade nas perícias vale para o anão");
	settings.set("trpg.loadPenalty", false);
	assert.deepEqual([make(46).system.attributes.movement.walk, make(46).system.skills.acr.total], [9, ok.system.skills.acr.total], "o mestre pode desligar");
	settings.set("trpg.loadPenalty", true);
});
test("PM: nome de cada reserva pela classe", () => {
	const classes = [{ name: "Bardo", flags: { trpg: { livro: { id: "bardo" } } } }, { name: "Feiticeiro Dracônico", flags: { trpg: { livro: { id: "feiticeiro" } } } }];
	assert.deepEqual(mpPoolLabels(classes, "bardo", [{ classId: "feiticeiro", value: 3, max: 8, path: "flags.trpg.mp.feiticeiro" }]), { main: "Bardo", extra: [{ name: "Feiticeiro Dracônico", value: 3, max: 8, path: "flags.trpg.mp.feiticeiro" }] });
	assert.deepEqual(mpPoolLabels(classes, "bardo", []), { main: "", extra: [] }, "com uma reserva só, não precisa de nome");
});
