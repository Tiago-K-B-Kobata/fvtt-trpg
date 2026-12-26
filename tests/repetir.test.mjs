// Botão "Rolar de novo" dos talentos de perícia; perícias de classe dadas por domínio; PV temporários de Inspirar Grandeza.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canReroll } from "../module/repetir.js";
import { afterToggle } from "../module/habilidade-ativa.js";
import { lib, P, F, hero, lv, add } from "./helpers/ficha.mjs";
test("Atlético criado no assistente deixa repetir Atletismo uma vez, só por quem rolou", () => {
	const items = F.planItems(add(hero(), { ...lv("guerreiro"), feats: [{ id: "atletico" }] }), lib);
	const actor = { isOwner: true, items }, me = { id: "u" };
	const msg = (o = {}) => ({ rolls: [{}], author: { id: "u" }, flags: { trpg: { roll: { type: "skill", skillId: "ath", ...o.roll }, ...o.flags } } });
	assert.equal(canReroll(msg(), actor, me).item.name, "Atlético");
	assert.equal(canReroll(msg({ roll: { skillId: "acr" } }), actor, me), null); assert.equal(canReroll(msg({ roll: { again: true } }), actor, me), null);
	assert.equal(canReroll(msg({ flags: { rerolled: true } }), actor, me), null); assert.equal(canReroll(msg(), actor, { id: "x" }), null); assert.ok(canReroll(msg(), actor, { id: "x", isGM: true }));
});
test("Domínio da Enganação acrescenta as perícias de classe na hora de escolher", () => {
	const list = (l) => P.levelNeeds(add(hero(), l), lib, 0).find((n) => n.key === "skills").list;
	const id = lib.feats.find((f) => f.name === "Domínio da Enganação").id;
	assert.ok(!list(lv("clerigo")).includes("lad")); assert.ok(list({ ...lv("clerigo"), feats: [{ id }] }).includes("lad"));
});
test("PV temporários entram ao ligar, não diminuem os que já tem, e saem ao desligar", async () => {
	const actor = { effects: [], system: { attributes: { hp: { temp: 14 } } }, update: async (u) => { actor.system.attributes.hp.temp = u["system.attributes.hp.temp"]; } };
	const item = { id: "i", name: "Inspirar grandeza", actor, system: {}, flags: { trpg: { tempHp: 10 } }, update: async (u) => { item.flags.trpg.tempGiven = u["flags.trpg.tempGiven"]; } };
	await afterToggle(item, true); assert.equal(actor.system.attributes.hp.temp, 14); await afterToggle(item, false); assert.equal(actor.system.attributes.hp.temp, 14, "eram de outra fonte: ficam"); actor.system.attributes.hp.temp = 0; await afterToggle(item, true); assert.equal(actor.system.attributes.hp.temp, 10);
});
