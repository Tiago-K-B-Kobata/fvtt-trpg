// Forma selvagem do druida (Básico p. 54–55): escolher, virar, lutar, voltar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lib, P, F, blank, apply, live, hero, add, lv, store } from "./helpers/ficha.mjs";
const gm = { id: "gm", isGM: true };
const said = [];
Object.assign(game, { user: gm, users: Object.assign([gm], { activeGM: gm }) });
foundry.utils.escapeHTML = (s) => s; foundry.utils.randomID = () => "abc";
foundry.documents.ChatMessage.create = async (d) => d;
globalThis.ui = { notifications: { warn: (m) => said.push(m), info: (m) => said.push(m) } };
const S = await import("../module/forma.js");
const opts = (n) => S.formOptions(lib.wildShapes, P.planState(add(hero(), ...Array.from({ length: n }, () => lv("druida"))), lib).features.find((f) => f.id === "forma-selvagem").forms);

test("lista por nível; não repete o mesmo nome; um tamanho só; elemental só combina com agilidade, brutalidade e tamanhos", () => {
	assert.equal(opts(5).list.length, 10); assert.equal(opts(5).pick, 1); assert.equal(opts(20).list.length, 34); assert.equal(opts(20).pick, 4);
	const o = opts(20);
	const why = (picks, key) => S.blockedForm(o, picks, key);
	assert.match(why(["basica:agilidade"], "aprimorada:agilidade"), /uma vez/);
	assert.match(why(["basica:tamanho-grande"], "aprimorada:tamanho-enorme"), /um tamanho/i);
	assert.match(why(["maior:elemental-fogo"], "basica:nadar"), /elemental/i);
	assert.match(why(["basica:nadar"], "maior:elemental-fogo"), /elemental/i);
	assert.equal(why(["maior:elemental-fogo"], "aprimorada:brutalidade"), ""); assert.equal(why(["maior:elemental-fogo"], "maior:tamanho-descomunal"), "");
	assert.match(why(["basica:nadar", "basica:escalar", "basica:rapidez", "aprimorada:bote"], "aprimorada:teia"), /4/);
	assert.deepEqual(S.validForms(o, ["basica:nadar", "sumiu:x", "aprimorada:nadar"]), ["basica:nadar"], "forma salva antiga perde o que não vale mais");
});
test("nome do botão: aprimorado aparece no nome quando há dois iguais", () => {
	assert.deepEqual(opts(11).list.filter((x) => x.id === "nadar").map((x) => x.name), ["Nadar", "Nadar (aprimorada)"]);
});

const druid = (n) => add(hero({ alignment: "tn" }), ...Array.from({ length: n }, () => lv("druida")));
function table(n, extra = []) {
	let doc = apply(blank(), druid(n));
	doc.items.push(...extra.map((i, k) => ({ _id: `x${k}`, flags: {}, ...i })));
	const a = { uuid: "Actor.d", name: "Lia", type: "character", isOwner: true, img: "lia.png", effects: [], statuses: new Set(), tokens: [{ texture: { src: "lia.png" }, width: 1, height: 1, async update(u) { for (const [k, v] of Object.entries(u)) k === "texture.src" ? (this.texture.src = v) : (this[k] = v); } }] };
	const refresh = () => {
		const l = live(doc); a.system = l.system; a.flags = l.flags; a.items = l.items; a.live = l;
		a.sys = () => { l.effects = a.effects; l.prepareDerivedData(); return l; };
	};
	const put = (o) => { doc = store(doc, { actor: {}, create: [], update: [], delete: [], ...o }); refresh(); };
	a.getActiveTokens = () => a.tokens.map((document) => ({ document }));
	a.update = async (u) => put({ actor: u });
	a.updateEmbeddedDocuments = async (_t, l) => { await null; put({ update: l }); };
	a.createEmbeddedDocuments = async (t, l) => { if (t === "Item") return put({ create: l }); const fx = { ...structuredClone(l[0]), id: "e1", parent: a, statuses: new Set(), delete: async () => { a.effects.splice(a.effects.indexOf(fx), 1); void S.shapeGone(fx, {}, "gm"); } }; a.effects.push(fx); return [fx]; };
	a.deleteEmbeddedDocuments = async (_t, ids) => { await null; put({ delete: ids }); };
	refresh();
	a.shape = () => { const i = a.items.find((x) => x.flags?.trpg?.forms); return Object.create(i, { actor: { value: a } }); };
	return a;
}
const armor = { type: "equipment", name: "Gibão de peles", system: { equipped: true, armor: { type: "medium", value: 4, dex: 4 } } };
const club = { type: "weapon", name: "Bordão", system: { equipped: true, weaponType: "simpleM", damage: { parts: [["1d6", "bludgeoning"]] } } };
const spare = { type: "weapon", name: "Adaga guardada", system: { equipped: false, weaponType: "simpleM", damage: { parts: [["1d4", "piercing"]] } } };

test("virar: gasta 1 uso, guarda o equipamento, traz números, ataques e tamanho; voltar devolve tudo igual", async () => {
	const a = table(8, [armor, club, spare]);
	const item = a.shape();
	assert.deepEqual([item.flags.trpg.forms.pick, item.flags.trpg.toggle], [2, true]);
	const was = { str: a.sys().system.abilities.str.value, uses: item.system.uses.value, items: a.items.length };
	await S.takeShape(item, lib.wildShapes, { picks: ["basica:garras-presas", "basica:tamanho-grande"], name: "Urso", img: "urso.png" });
	assert.equal(a.shape().system.uses.value, was.uses - 1);
	assert.equal(a.shape().flags.trpg.active, true);
	const eq = (n) => a.items.find((i) => i.name === n).system.equipped;
	assert.deepEqual([eq("Gibão de peles"), eq("Bordão"), eq("Adaga guardada")], [false, false, false]);
	const l = a.sys();
	assert.deepEqual([l.system.abilities.str.mod, l.system.attributes.sizeMods.ac, l.bookEffects.sum(["size"]).total], [Math.floor((was.str + 4 - 10) / 2), -1, 1]);
	assert.deepEqual(a.items.filter((i) => i.type === "weapon" && i.system.equipped).map((i) => [i.name, i.system.damage.parts[0]]), [["Garra (Urso)", ["1d4", "slashing"]], ["Mordida (Urso)", ["1d6", "piercing"]]]);
	assert.deepEqual([a.tokens[0].texture.src, a.tokens[0].width], ["urso.png", 2]);
	assert.equal(S.currentShape(a).flags.trpg.form.name, "Urso");
	assert.deepEqual(a.shape().flags.trpg.savedForms.map((x) => x.name), ["Urso"], "fica salva para a próxima vez");
	await S.leaveShape(a);
	assert.deepEqual([eq("Gibão de peles"), eq("Bordão"), eq("Adaga guardada"), a.items.length, a.effects.length], [true, true, false, was.items, 0]);
	assert.deepEqual([a.tokens[0].texture.src, a.tokens[0].width, a.shape().flags.trpg.active, a.sys().system.abilities.str.value], ["lia.png", 1, false, was.str]);
});
test("sem usos não vira; já transformado troca de forma sem perder o equipamento", async () => {
	const a = table(5, [armor]);
	await a.updateEmbeddedDocuments("Item", [{ _id: a.shape().id, "system.uses.value": 0 }]);
	assert.equal(await S.takeShape(a.shape(), lib.wildShapes, { picks: ["basica:nadar"], name: "Lontra" }), false);
	await a.updateEmbeddedDocuments("Item", [{ _id: a.shape().id, "system.uses.value": 2 }]);
	await S.takeShape(a.shape(), lib.wildShapes, { picks: ["basica:nadar"], name: "Lontra" });
	await S.takeShape(a.shape(), lib.wildShapes, { picks: ["basica:escalar"], name: "Macaco" });
	assert.deepEqual([a.effects.length, a.sys().system.attributes.movement.climb, S.currentShape(a).flags.trpg.form.absorbed.length], [1, 9, 1]);
	await S.leaveShape(a);
	assert.equal(a.items.find((i) => i.name === "Gibão de peles").system.equipped, true);
});
test("não lança magia transformado (só com Magia Natural); inconsciente ou morto volta ao normal", async () => {
	const a = table(5);
	assert.equal(S.shapeStopsSpell(a), "");
	await S.takeShape(a.shape(), lib.wildShapes, { picks: ["basica:nadar"], name: "Lontra" });
	assert.match(S.shapeStopsSpell(a), /forma selvagem/);
	assert.equal(S.shapeStopsSpell({ ...a, items: [...a.items, { type: "feat", name: "Magia Natural" }] }), "");
	await S.shapeOnStatus({ parent: a, statuses: new Set(["abalado"]) }, {}, "gm"); assert.equal(a.effects.length, 1);
	await S.shapeOnStatus({ parent: a, statuses: new Set(["inconsciente"]) }, {}, "gm"); assert.equal(a.effects.length, 0);
});
test("poderes com teste viram item para usar (veneno, atropelar) e somem ao voltar", async () => {
	const a = table(17);
	await S.takeShape(a.shape(), lib.wildShapes, { picks: ["aprimorada:veneno", "maior:atropelar", "maior:elemental-fogo"].slice(0, 2), name: "Fera" });
	const made = a.items.filter((i) => i.flags?.trpg?.form);
	assert.deepEqual(made.map((i) => [i.name, i.system.actionType, i.system.save?.ability, i.system.save?.scaling]), [["Veneno (Fera)", "save", "fortitude", "con"], ["Atropelar (Fera)", "save", "reflex", "str"]]);
	await S.leaveShape(a);
	assert.equal(a.items.filter((i) => i.flags?.trpg?.form).length, 0);
});
test("veneno com ataque natural: a garra e a presa já levam o veneno, com a CD da ficha", async () => {
	const a = table(17);
	await S.takeShape(a.shape(), lib.wildShapes, { picks: ["basica:garras-presas", "aprimorada:veneno"], name: "Víbora" });
	const made = a.items.filter((i) => i.flags?.trpg?.form);
	assert.ok(made.length && made.every((i) => i.type === "weapon"));
	const h = made[0].flags.trpg.hazard;
	assert.deepEqual([h.kind, h.save, h.fail.damage, h.dc], ["veneno", "fortitude", "2d12", 18 + a.sys().system.abilities.con.mod]);
});

test("Lança animalesca: na forma, os ataques naturais levam o +2 e o dado sobe uma categoria", async () => {
	const spear = { type: "weapon", name: "Lança animalesca +2", flags: { trpg: { beast: true, magic: { kind: "arma" }, forged: { sel: { bonus: 2 } } } }, system: { equipped: true, weaponType: "simpleM", damage: { parts: [["1d8 + 2", "piercing"]] } } };
	const claws = async (extra) => { const a = table(8, extra); await S.takeShape(a.shape(), lib.wildShapes, { picks: ["basica:garras-presas"], name: "Urso" }); return a.items.find((i) => /^Garra/.test(i.name)); };
	const [was, now] = [await claws([]), await claws([spear])];
	const { stepDamage } = await import("../module/rules.js");
	assert.equal(now.system.damage.parts[0][0], `${stepDamage(was.system.damage.parts[0][0], 1)} + 2`);
	assert.equal(now.system.attackBonus, 2);
	assert.ok(now.flags.trpg.magic);
	assert.equal((await claws([{ ...spear, system: { ...spear.system, equipped: false } }])).system.damage.parts[0][0], was.system.damage.parts[0][0], "guardada não vale");
});
