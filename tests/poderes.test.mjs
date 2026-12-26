// Usar itens mágicos: poção, pergaminho, varinha, cajado, usos por dia, bastão metamágico, livros, Medalhão de Lena.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeItem, notes, settings } from "./helpers/fake-foundry.mjs";
import { chat, dice, mesa, viva } from "./helpers/viva.mjs";
import { itemFromRef } from "../module/tesouro.js";
const P = await import("../module/poderes.js");
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const lib = { treasure: json("livros/basico-tesouro.json"), gear: json("livros/basico-itens.json"), hazards: json("livros/basico-perigos.json"), forge: json("forja.json"), spells: json("acervo-magias.json").spells, classes: json("livros/basico-classes.json").classes };
const spell = (id) => lib.spells.find((s) => s.id === id);
let n = 0;
mesa();
foundry.applications.handlebars.renderTemplate = async () => "";
game.system = { id: "trpg" };
// Como no Foundry: new Item(dados, { parent }) cria um item passageiro que não entra na ficha
CONFIG.Item = { documentClass: function (data, { parent }) { const i = makeItem(parent, { ...structuredClone(data), id: data._id }); i.img = data.img; i.toObject = () => structuredClone({ ...data, system: i.system }); return i; } };
foundry.applications.ux.TextEditor.enrichHTML = async (t) => t;
foundry.documents.ChatMessage.applyMode ??= () => {};
foundry.utils.randomID ??= () => `r${++n}`;
globalThis.fetch = async (u) => ({ ok: true, json: async () => json(String(u).replace(/^systems\/[^/]+\/data\//, "")) });
beforeEach(() => { chat.length = 0; dice.length = 0; notes.length = 0; });

const ref = (r) => itemFromRef(typeof r === "string" ? { src: "pronto", id: r } : r, lib);
/** Ficha com itens que gravam de verdade. */
function mesaCom(refs, o = {}) {
	const list = refs.map((r) => { const d = r.type ? r : ref(r); return { ...structuredClone(d), id: `i${++n}`, system: { ...structuredClone(d.system), equipped: true } }; });
	const a = viva({ items: list, ...o }, o);
	a.items.has = (id) => a.items.some((i) => i.id === id);
	const live = (i) => {
		i.uuid = `${a.uuid}.Item.${i.id}`;
		i.update = async (u) => { for (const [k, v] of Object.entries(u)) { const p = k.split("."); let at = i; for (const x of p.slice(0, -1)) at = at[x] ??= {}; at[p.at(-1)] = structuredClone(v); } a.prepareDerivedData(); return i; };
		i.delete = async () => { a.items.splice(a.items.indexOf(i), 1); a.prepareDerivedData(); };
	};
	a.items.sort((x, y) => (x.type === "class") - (y.type === "class"));
	a.items.forEach(live);
	a.updateEmbeddedDocuments = async (_t, l) => { for (const { _id, ...u } of l) await a.items.get(_id).update(u); };
	const fx = a.createEmbeddedDocuments;
	a.createEmbeddedDocuments = async (t, l) => { if (t !== "Item") return fx(t, l); for (const d of l) { const i = makeItem(a, { ...d, id: `i${++n}` }); live(i); a.items.push(i); } a.prepareDerivedData(); };
	a.rollSkill = async (id, opt) => { a.tests.push({ id, dc: opt.targetValue }); return { total: dice.shift() ?? 10 }; };
	return a;
}
const gear = (a) => a.items.filter((i) => i.type !== "class");
const card = () => chat.at(-1);

test("poção: bebe, gasta uma, o cartão é o da magia e não soma ½ nível", async () => {
	const a = mesaCom([{ src: "pocao", spell: "curar-ferimentos-leves", level: 1, price: 50 }]);
	const [p] = a.items; p.system.quantity = 2;
	await P.usePower(p);
	assert.equal(p.system.quantity, 1);
	const d = card().flags.trpg.itemData;
	assert.deepEqual([d.name, d.type, d.system.damage.parts[0][0], d.flags.trpg.addHalfLevel, d.flags.trpg.device.item], ["Curar Ferimentos Leves", "spell", "1d8+1", false, "Poção de Curar Ferimentos Leves"]);
	await P.usePower(p);
	assert.equal(gear(a).length, 0, "a última some da mochila");
});

test("poção de reforço vale para quem bebe; com outro marcado, para ele", async () => {
	const a = mesaCom([{ src: "pocao", spell: "invisibilidade", level: 2, price: 150 }]);
	a.items[0].system.quantity = 5;
	await P.usePower(a.items[0]);
	assert.equal(card().flags.trpg.itemData.flags.trpg.buff.who, "eu");
	game.user.targets = new Set([{ actor: { uuid: "outro" } }]);
	await P.usePower(a.items[0]);
	assert.equal(card().flags.trpg.itemData.flags.trpg.buff.who, "alvo");
	game.user.targets = new Set();
});

test("varinha: CD 14 + nível, gasta os PM da magia e avisa quando acaba", async () => {
	const a = mesaCom([{ src: "varinha", spell: "bola-de-fogo", level: 3, price: 3750 }]);
	const w = a.items[0];
	dice.push(25);
	await P.usePower(w);
	assert.deepEqual(a.tests.at(-1), { id: "ide", dc: 25 }, "quem não lança a magia testa Identificar Magia");
	assert.equal(w.flags.trpg.pm.value, 47);
	assert.deepEqual([card().flags.trpg.itemData.system.save.dc, card().flags.trpg.itemData.system.save.scaling], [17, "flat"]);
	assert.match(card().flavor, /Restam 47 de 50 PM/);
	assert.deepEqual(card().flags.trpg.spent, [{ uuid: w.uuid, path: "flags.trpg.pm.value", delta: 3 }]);
	dice.push(24);
	assert.equal(await P.usePower(w), null, "falhou: nada gasto");
	assert.equal(w.flags.trpg.pm.value, 47);
	w.flags.trpg.pm.value = 2;
	assert.equal(await P.usePower(w), null);
	assert.match(notes.map((x) => x[1]).join(" "), /não há PM/);
});

test("quem sabe lançar não testa: classe, círculo e lista certos", () => {
	const cls = (id, levels) => ({ type: "class", name: id, system: { levels }, flags: { trpg: { livro: { id } } } });
	const can = (items, id, level, list) => P.canCast({ items }, { level, ...(list ? { list } : {}) }, spell(id), lib);
	assert.equal(can([cls("mago", 5)], "bola-de-fogo", 3), true);
	assert.equal(can([cls("mago", 4)], "bola-de-fogo", 3), false);
	assert.equal(can([cls("clerigo", 9)], "bola-de-fogo", 3), false);
	assert.equal(can([cls("guerreiro", 20)], "luz", 0), false);
	assert.equal(can([{ type: "spell", system: { level: 4, spellList: "arcana" }, flags: {} }], "bola-de-fogo", 3), true, "ficha feita à mão com magias desse nível");
});

test("cajado: a CD é a de quem usa", async () => {
	const a = mesaCom(["cajado-do-fogo"]);
	dice.push(30);
	await P.usePower(a.items[0], "bola-de-fogo");
	const s = card().flags.trpg.itemData.system.save;
	assert.notEqual(s.scaling, "flat");
	assert.equal(a.items[0].flags.trpg.pm.value, 97);
});

test("usos por dia: gastam, avisam, voltam no descanso; CD escrita no item", async () => {
	const a = mesaCom(["elmo-da-telepatia", "botas-da-velocidade", "diamante-do-caos"]);
	const [helm, boots, gem] = a.items;
	await P.usePower(helm, "sugestao");
	assert.equal(card().flags.trpg.itemData.system.save.dc, 17);
	assert.equal(await P.usePower(helm, "sugestao"), null);
	assert.ok(await P.usePower(helm, "detectar-pensamentos"), "este é à vontade");
	await P.usePower(boots);
	assert.equal(card().flags.trpg.itemData.flags.trpg.buff.who, "eu");
	dice.push(2);
	await P.usePower(gem, "manto-do-caos");
	assert.deepEqual(gem.flags.trpg.powerUse["manto-do-caos"], { used: 1, max: 2 });
	await P.restPowers(a);
	assert.equal(P.powerState(helm, P.itemPowers(helm)[1]).left, 1);
	assert.equal(P.powerState(boots, P.itemPowers(boots)[0]).left, 1);
	boots.system.equipped = false;
	assert.equal(await P.usePower(boots), null, "guardada na mochila não funciona");
});

test("elixir com três cuspidas: o frasco só some depois da terceira", async () => {
	const a = mesaCom(["elixir-de-cuspir-fogo"]);
	const e = a.items[0];
	await P.usePower(e); await P.usePower(e);
	assert.equal(gear(a).length, 1);
	assert.deepEqual([card().flags.trpg.itemData.system.save.dc, card().flags.trpg.itemData.system.damage.parts[0]], [16, ["4d6", "fire"]]);
	await P.usePower(e);
	assert.equal(gear(a).length, 0);
});

test("bastão metamágico: a próxima magia que couber leva a metamagia sem PM a mais", async () => {
	const magia = { name: "Bola de Fogo", type: "spell", system: { level: 3 }, flags: { trpg: {} } };
	const a = mesaCom(["bastao-metamagico-maximizar", magia]);
	const [rod, s] = a.items;
	const cost = s.spellCostPM;
	await P.usePower(rod);
	assert.equal(P.powerState(rod, P.itemPowers(rod)[0]).left, 3, "armar não gasta");
	await P.takeRod(s);
	assert.equal(P.powerState(rod, P.itemPowers(rod)[0]).left, 2);
	assert.equal(s.metaEffects.maximize, true);
	assert.equal(s.spellCostPM, cost);
	await P.takeRod(s);
	assert.equal(s.metaEffects.maximize, false, "só vale para aquele lançamento");
	s.system.level = 4;
	await P.usePower(rod);
	await P.takeRod(s);
	assert.equal(P.powerState(rod, P.itemPowers(rod)[0]).left, 2, "4º nível não cabe no bastão comum");
});

test("manual lido: bônus permanente, no máximo +5 somando os livros", async () => {
	foundry.applications.api.DialogV2.confirm = async () => true;
	const a = mesaCom(["manual-do-bom-exercicio-4", "manual-do-bom-exercicio-3", "cinto-de-forca-2"]);
	const [one, two] = a.items;
	const mod = a.system.abilities.str.mod;
	await P.usePower(one);
	assert.equal(a.system.abilities.str.mod - mod, 2, "+4 soma com o cinto");
	await P.usePower(two);
	assert.deepEqual(a.items.filter((i) => i.flags.trpg?.tome).map((i) => i.flags.trpg.tome.str), [4, 1]);
	assert.equal(gear(a).length, 3);
});

test("Medalhão de Lena cura sozinho quando os PV chegam a 0, uma vez por dia", async () => {
	const a = mesaCom(["medalhao-de-lena"], { hp: 5, max: 40 });
	await a.update({ "system.attributes.hp.value": -3 });
	await P.dropGuard(a);
	assert.equal(a.system.attributes.hp.value, 40);
	await a.update({ "system.attributes.hp.value": -3 });
	await P.dropGuard(a);
	assert.equal(a.system.attributes.hp.value, -3);
});

test("crítico das explosões e avisos do golpe", () => {
	assert.deepEqual(P.critDice(["flamejante"], 2), []);
	assert.deepEqual(P.critDice(["explosaoFlamejante", "trovejante"], 3), [["2d10", "fire"], ["2d10", "thunder"]]);
	assert.deepEqual([2, 3, 4, 5].map((m) => P.critDice(["trovejante"], m)[0][0]), ["1d10", "2d10", "3d10", "3d10"]);
	const sword = { flags: ref("espada-drenante").flags };
	assert.equal(P.hitNotes(sword), "");
	assert.match(P.hitNotes(sword, { crit: true }), /nível negativo/);
	const vorpal = { flags: { trpg: { forged: { sel: { poderes: ["vorpal"] } } } } };
	assert.equal(P.hitNotes(vorpal, { crit: true, d20: 19 }), "");
	assert.match(P.hitNotes(vorpal, { crit: true, d20: 20 }), /cabeça/);
});

test("todo poder de todo item monta um cartão válido", () => {
	for (const x of lib.treasure.items) for (const p of x.powers ?? []) {
		if (p.rod || p.tome) continue;
		const d = P.powerData({ name: x.name, img: "", flags: { trpg: { powers: x.powers, device: x.kind === "cajado" ? "cajado" : "uso" } } }, p, p.spell ? spell(p.spell) : null);
		assert.equal(d.name, p.name);
		assert.ok(!/undefined|NaN/.test(JSON.stringify(d)), `${x.name}: ${p.name}`);
		if (p.dc && !p.weapon) assert.ok(d.system.save.dc === p.dc || d.flags.trpg.hazard?.dc === p.dc, `${x.name}: ${p.name} sem CD ${p.dc}`);
	}
});

test("Cinto do monge: o soco usa o dado de monge cinco níveis acima, ou o de 5º para as outras classes", () => {
	const dice = (id, levels) => { const a = mesaCom(["cinto-do-monge", { type: "class", name: id, system: { levels, bab: "med" }, flags: { trpg: { livro: { id } } } }]); const belt = a.items.find((i) => i.name === "Cinto do monge"); return P.powerData(belt, P.itemPowers(belt)[0]).system.damage.parts[0]; };
	assert.deepEqual(dice("monge", 7), ["2d6", "bludgeoning"]);
	assert.deepEqual(dice("monge", 2), ["1d8", "bludgeoning"]);
	assert.deepEqual(dice("mago", 12), ["1d8", "bludgeoning"]);
});
