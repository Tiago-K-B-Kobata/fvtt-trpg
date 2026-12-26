// Bestiário: cada criatura vira uma ficha de NPC com todos os números do livro; busca, recarga e imunidades.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Actor5e, deepMerge, systemFor, template } from "./helpers/fake-foundry.mjs";
import { live } from "./helpers/ficha.mjs";
const C = await import("../module/criaturas.js");
const R = await import("../module/roll20.js");
const D = await import("../module/defesas.js");
const { rechargeLeft, startRecharge } = await import("../module/recarga.js");
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const lib = { treasure: json("livros/basico-tesouro.json"), gear: json("livros/basico-itens.json"), hazards: json("livros/basico-perigos.json"), forge: json("forja.json"), spells: json("acervo-magias.json").spells };
const { creatures } = json("livros/basico-criaturas.json");
Object.getPrototypeOf(Actor5e.prototype).prepareData = () => {};
const draft = (d) => { const a = live({ type: "npc", effects: d.effects, system: deepMerge(systemFor("npc", template.Actor), structuredClone(d.system)), flags: structuredClone(d.flags), items: d.items.map((i, n) => ({ ...structuredClone(i), flags: { trpg: structuredClone(i.flags?.trpg ?? {}) }, system: deepMerge(systemFor(i.type, template.Item), structuredClone(i.system)), _id: `r${n}` })) }); a.type = "npc"; a.statuses = new Set((d.effects ?? []).flatMap((e) => e.statuses)); a.prepareData(); return a; };
const make = (id) => { const c = creatures.find((x) => x.id === id); const data = C.creatureData(c, lib, { draft }); return { c, data, a: draft(data) }; };

test("as 55 criaturas saem com todos os números do livro", () => {
	assert.equal(creatures.filter((c) => !c.hidden).length, 58); assert.equal(creatures.length, 67);
	assert.deepEqual(differs(creatures), []);
});
test("Bestiário de Arton 2: ficha calculada igual à do livro", () => assert.deepEqual(differs(json("livros/bestiario-2.json").creatures), []));
function differs(list) {
	const wrong = [];
	for (const c of list) {
		const a = draft(C.creatureData(c, lib, { draft }));
		const y = a.system;
		const eq = (what, got, want) => { if (got !== want) wrong.push(`${c.name}: ${what} ${got}, livro ${want}`); };
		eq("CA", y.attributes.ac.value, c.ac); eq("PV", y.attributes.hp.max, c.hp); eq("Iniciativa", y.skills.init.total, c.init); eq("Percepção", y.skills.prc.total, c.perception);
		for (const [k, v] of Object.entries(c.saves)) eq(k, y.saves[k].save, v);
		for (const [k, v] of Object.entries(c.skills)) eq(k, y.skills[k].total, v);
		c.attacks.forEach((x, i) => { eq(`${x.name} ataque`, R.attackOf(a.items[i]), x.bonus); if (x.dice) { eq(`${x.name} dano`, R.damageOf(a.items[i]), x.flat); eq(`${x.name} dado`, a.items[i].system.damage.parts[0][0].startsWith(x.dice), true); } });
	}
	return wrong;
}
test("defesas do tipo e do texto: RD, RE, vulnerável, imune, cura acelerada", () => {
	const dragon = make("dragao-jovem").a, troll = make("troll").a, dead = make("esqueleto").a, ente = make("ente").a, shade = make("sombra").a;
	assert.ok(D.defenseProfile(dragon).immune.has("fire") && D.defenseProfile(dragon).vulnerable.has("cold"));
	assert.equal(D.conditionImmune(dragon, "paralisado"), true); assert.equal(D.conditionImmune(dragon, "atordoado"), false);
	assert.equal(D.conditionImmune(dead, "paralisado"), true); assert.equal(D.conditionImmune(dead, "caido"), false); assert.equal(D.conditionImmune(ente, "atordoado"), true);
	assert.deepEqual(D.parseFastHealing(troll.flags.trpg.fastHeal), { value: 5, except: ["acid", "fire"] });
	assert.equal(D.defenseProfile(shade).incorporeal, true); assert.equal(dead.flags.trpg.rd, "5/esmagamento");
	assert.ok(D.defenseProfile(make("limo-sangrento").a).critImmune);
});
test("ataques, sopro, veneno e magias já vêm prontos", () => {
	const { data } = make("dragao-veneravel");
	const it = (n) => data.items.find((i) => i.name === n) ?? assert.fail(n);
	assert.deepEqual(data.items.filter((i) => i.type === "weapon").map((i) => i.name), ["Mordida", "Mordida (múltiplo)", "Garra ×2 (múltiplo)"]);
	assert.deepEqual([it("Sopro").system.damage.parts[0], it("Sopro").system.save.dc, it("Sopro").system.target.type, it("Sopro").flags.trpg.recharge], [["18d12+15", "fire"], 33, "cone", "1d4"]);
	const spell = data.items.filter((i) => i.type === "spell");
	assert.equal(spell.length, 12); assert.equal(it("Velocidade").system.level, 3);
	assert.deepEqual([spell.find((i) => i.name === "Sugestão").flags.trpg.atWill, spell.find((i) => i.name === "Sugestão").system.save.dc], [true, 31]);
	assert.equal(make("aranha-gigante").data.items[0].flags.trpg.hazard.dc, 15);
	assert.deepEqual(make("rato-gigante").data.items[0].flags.trpg.hazard.id, "febre-do-esgoto");
});
test("equipamento vira saque: armadura vestida, flechas contadas, a arma do ataque não repete nem pesa duas vezes", () => {
	const { data } = make("gnoll");
	const names = data.items.filter((i) => ["equipment", "consumable", "loot"].includes(i.type)).map((i) => [i.name, i.system.quantity]);
	assert.ok(names.some(([n]) => /Couro Batido/i.test(n)) && names.some(([n]) => /Escudo Leve/i.test(n)), JSON.stringify(names));
	assert.ok(names.some(([n, q]) => /Flecha/i.test(n) && q === 20), JSON.stringify(names));
	assert.equal(data.items.filter((i) => /Machado de batalha/i.test(i.name) && i.system.weight > 0).length, 1);
	assert.equal(data.items.filter((i) => i.type === "loot").length, 0, "nada sem par na loja");
});
test("busca por nome, grupo, tipo e ND", () => {
	assert.deepEqual(C.findCreatures(creatures, { q: "goblin" }).map((c) => c.id), ["goblin", "hobgoblin", "bugbear"]);
	assert.ok(C.findCreatures(creatures, { type: "mortoVivo", max: 1 }).every((c) => c.type === "mortoVivo" && c.cr <= 1));
	assert.deepEqual(C.findCreatures(creatures, { min: 13 }).map((c) => c.cr), [13, 16, 22]);
});
test("recarga: sorteia em combate, conta as rodadas e fora dele está pronta", async () => {
	const item = { name: "Sopro", flags: { trpg: { recharge: "1d4" } }, actor: { name: "Dragão", hasPlayerOwner: false }, setFlag: async (_s, k, v) => { item.flags.trpg[k] = v; } };
	foundry.documents.ChatMessage.create = async (d) => d; foundry.utils.escapeHTML ??= (s) => s; game.users ??= [];
	game.combat = null; assert.equal(await startRecharge(item), 0);
	const Roll = foundry.dice.Roll; foundry.dice.Roll = class { async evaluate() { return { total: 3 }; } };
	game.combat = { id: "c", started: true, round: 3 };
	const n = await startRecharge(item);
	assert.ok(n >= 1 && n <= 4); assert.equal(rechargeLeft(item), n);
	foundry.dice.Roll = Roll;
	game.combat.round = 3 + n; assert.equal(rechargeLeft(item), 0);
	game.combat = null;
});
