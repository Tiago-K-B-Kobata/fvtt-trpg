// Baú do grupo: guardar, dividir moedas, entregar, esconder e identificar; o jogador só mexe se o mestre deixar.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { notes, settings } from "./helpers/fake-foundry.mjs";
import { chat, docs, mesa } from "./helpers/viva.mjs";
const B = await import("../module/bau.js");
const { rerollEntry, rollTreasure } = await import("../module/tesouro.js");
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const lib = { treasure: json("livros/basico-tesouro.json"), gear: json("livros/basico-itens.json"), hazards: json("livros/basico-perigos.json"), forge: json("forja.json"), spells: json("acervo-magias.json").spells };
mesa();
let n = 0;
foundry.utils.randomID = () => `r${++n}`;
game.settings.set = async (_s, k, v) => { settings.set(`trpg.${k}`, structuredClone(v)); };
game.users.get = (id) => game.users.find((u) => u.id === id);
const pack = new Map();
const made = [];
game.packs = { get: () => made[0] };
game.actors = Object.assign([], game.actors); // no Foundry a coleção é percorrível
foundry.documents.collections = { CompendiumCollection: { createCompendium: async (m) => { made.push({ ...m, collection: "world.x", configure: async (c) => { made[0].own = c.ownership; }, getDocument: async (id) => pack.get(id) }); return made[0]; } } };
CONFIG.Item = { documentClass: { createDocuments: async (l) => l.map((d) => { const doc = { id: `s${++n}`, name: d.name, toObject: () => structuredClone({ ...d, _id: "x" }), delete: async () => pack.delete(doc.id) }; pack.set(doc.id, doc); return doc; }) } };
function hero(name) {
	const a = { uuid: `Actor.${name}`, name, type: "character", items: [], system: { currency: { pp: 0, gp: 5, sp: 0, cp: 0 } }, testUserPermission: (u) => u.id === `u-${name}` };
	a.update = async (u) => { for (const [k, v] of Object.entries(u)) a.system.currency[k.split(".").at(-1)] = v; };
	a.createEmbeddedDocuments = async (_t, l) => l.map((d) => { const i = { ...structuredClone(d), id: `i${++n}`, actor: a, toObject: () => structuredClone(d), delete: async () => { a.items.splice(a.items.indexOf(i), 1); }, update: async (u) => { i.system.quantity = u["system.quantity"]; } }; i.uuid = `Item.${i.id}`; docs.set(i.uuid, i); a.items.push(i); return i; });
	docs.set(a.uuid, a);
	return a;
}
globalThis.fromUuid = async (u) => docs.get(u) ?? null;
beforeEach(() => { settings.set("trpg.groupChest", {}); settings.set("trpg.chestFree", false); chat.length = 0; notes.length = 0; game.user = { id: "gm", isGM: true }; });
const ready = (id, more = {}) => ({ kind: "item", ref: { src: "pronto", id }, qty: 1, ...more });
const torch = (qty) => ({ kind: "item", ref: { src: "item", id: "tocha" }, qty });

test("guarda moedas e itens; iguais se juntam; duas gravações ao mesmo tempo não se perdem", async () => {
	await Promise.all([B.storeEntries([{ kind: "moeda", coin: "gp", amount: 30 }, torch(2)], lib), B.storeEntries([{ kind: "moeda", coin: "sp", amount: 5 }, torch(3)], lib)]);
	const c = B.chest();
	assert.deepEqual(c.coins, { pp: 0, gp: 30, sp: 5, cp: 0 });
	assert.deepEqual(c.items.map((x) => [x.data.name, x.data.system.quantity]), [["Tocha", 5]]);
});

test("divisão digitada das moedas: partes desiguais, resto no baú; passar do total não entrega nada", async () => {
	const [a, b] = [hero("Brom"), hero("Lyra")];
	await B.storeEntries([{ kind: "moeda", coin: "pp", amount: 1 }, { kind: "moeda", coin: "gp", amount: 20 }], lib);
	assert.equal(await B.giveCoins([{ uuid: a.uuid, amount: 25 }, { uuid: b.uuid, amount: 6 }]), false);
	assert.deepEqual([a.system.currency.gp, b.system.currency.gp, B.chest().coins.gp], [5, 5, 20]);
	assert.equal(await B.giveCoins([{ uuid: a.uuid, amount: 12.5 }, { uuid: b.uuid, amount: 4 }]), true);
	assert.deepEqual([a.system.currency, b.system.currency.gp], [{ pp: 0, gp: 17, sp: 5, cp: 0 }, 9]);
	assert.equal(30 - 16.5, B.chest().coins.pp * 10 + B.chest().coins.gp + B.chest().coins.sp / 10);
	assert.match(chat.at(-1).content, /Brom.*12 TO e 5 TP.*Lyra.*4 TO/);
});

test("entrega parte da pilha e depois o resto", async () => {
	const a = hero("Brom2");
	await B.storeEntries([torch(5)], lib);
	const [row] = B.chest().items;
	await B.giveItem(row.id, a.uuid, 2);
	assert.equal(B.chest().items[0].data.system.quantity, 3);
	await B.giveItem(row.id, a.uuid);
	assert.deepEqual([B.chest().items.length, a.items.map((i) => i.system.quantity)], [0, [2, 3]]);
});

test("não identificado: o segredo fica só no compêndio do mestre, até revelar", async () => {
	const a = hero("Brom3");
	await B.storeEntries([ready("anel-de-protecao-3", { known: false }), ready("lamina-do-sol", { known: false, alias: "Espada dourada" })], lib);
	const c = B.chest();
	assert.deepEqual(c.items.map((x) => x.data.name), ["Anel (não identificado)", "Espada dourada"]);
	assert.ok(!/protecao|proteção|Lâmina do sol/.test(JSON.stringify(c)), "nada no ajuste do mundo entrega o que é");
	assert.deepEqual([made[0].own.PLAYER, made[0].own.TRUSTED], ["NONE", "NONE"]);
	assert.equal(await B.peek(c.items[0].data), "Anel de proteção +3");
	await B.identifyInChest(c.items[1].id);
	assert.equal(B.chest().items[1].data.name, "Lâmina do sol");
	await B.giveItem(c.items[0].id, a.uuid);
	a.items[0].system.equipped = true;
	await B.identify(a.items[0]);
	assert.deepEqual([a.items.length, a.items[0].name, a.items[0].system.equipped, a.items[0].flags.trpg.fx[0].value, pack.size], [1, "Anel de proteção +3", true, 3, 0]);
	assert.equal(a.items[0]._id, undefined);
});

test("jogador: desligado só vê; ligado pega para a própria ficha e guarda", async () => {
	const a = hero("Nix");
	const other = hero("Outro");
	await B.storeEntries([torch(2)], lib);
	const id = B.chest().items[0].id;
	game.users.push({ id: "u-Nix", isGM: false });
	const ask = (op, d) => B.onChestSocket({ op, ...d, userId: "u-Nix" });
	assert.equal(await ask("take", { id, uuid: a.uuid }), null);
	settings.set("trpg.chestFree", true);
	assert.equal(await ask("take", { id, uuid: other.uuid }), null, "só na própria ficha");
	await ask("take", { id, uuid: a.uuid });
	assert.equal(a.items[0].system.quantity, 2);
	await ask("deposit", { uuid: a.items[0].uuid, qty: 1 });
	assert.deepEqual([a.items[0].system.quantity, B.chest().items[0].data.system.quantity], [1, 1]);
});

test("sortear de novo troca só aquela linha, na mesma tabela", () => {
	const script = (...l) => (s) => (l.length ? l.shift() : Math.ceil(s / 2));
	const [e] = rollTreasure([{ nd: 8, count: 1, kind: "dobro" }], lib, script(1, 95));
	const again = rerollEntry({ ...e, known: false }, lib, script(95, 5));
	assert.deepEqual([again.ref.id, again.qty, again.known], ["po-de-apagar-rastros", 2, false]);
});

test("divisão e entrega que falham no meio não criam nem somem com nada", async () => {
	const a = hero("Falha1"), b = hero("Falha2"), total = () => a.system.currency.gp + b.system.currency.gp + B.chest().coins.gp;
	await B.storeEntries([{ kind: "moeda", coin: "gp", amount: 20 }, torch(5)], lib); const before = total();
	assert.equal(await B.giveCoins([{ uuid: a.uuid, amount: 10 }, { uuid: "Actor.sumiu", amount: 10 }]), false); assert.equal(total(), before, "ficha apagada: nada sai");
	const save = b.update, make = b.createEmbeddedDocuments; b.update = async () => { throw new Error("rede"); };
	await B.giveCoins([{ uuid: a.uuid, amount: 10 }, { uuid: b.uuid, amount: 10 }]); assert.equal(total(), before); assert.equal(a.system.currency.gp, 15); assert.equal(B.chest().coins.gp, 10); b.update = save;
	b.createEmbeddedDocuments = async () => { throw new Error("rede"); };
	const row = B.chest().items[0]; await assert.rejects(B.giveItem(row.id, b.uuid, 2)); assert.equal(B.chest().items.reduce((s, x) => s + x.data.system.quantity, 0), 5); b.createEmbeddedDocuments = make;
});
test("pilha não identificada dividida: identificar uma parte não estraga a outra", async () => {
	const a = hero("Parte"); game.actors.push(a);
	await B.storeEntries([ready("anel-de-protecao-3", { known: false })], lib);
	const c = B.chest(); c.items[0].data.system.quantity = 2; settings.set("trpg.groupChest", structuredClone(c));
	await B.giveItem(c.items[0].id, a.uuid, 1);
	const real = await B.identifyInChest(B.chest().items[0].id); assert.match(real.name, /prote/i);
	const other = await B.identify(a.items[0]); assert.ok(other && /prote/i.test(other.name), "a parte da ficha ainda se revela");
	assert.equal([...pack.values()].some((d) => d.name === real.name), false, "sem ninguém apontando, o segredo sai");
	game.actors.length = 0;
});

/** Inimigo caído com espada mágica, tochas e moedas. */
async function foe(name) {
	const { npcItems } = await import("../module/gerador.js"), { forgedId } = await import("../module/loja.js"), a = hero(name); a.hasPlayerOwner = false;
	await a.createEmbeddedDocuments("Item", npcItems({ gear: { cart: { [forgedId({ kind: "arma", baseId: "espadaLonga", bonus: 1 })]: 1, "item:tocha": 3 } } }, lib)).then((l) => { if (!a.items.length) a.items.push(...l); });
	a.items.get ??= (id) => a.items.find((i) => i.id === id); a.deleteEmbeddedDocuments = async (_t, ids) => { for (const id of ids) a.items.splice(a.items.findIndex((i) => i.id === id), 1); };
	return a;
}
test("recolher de quem caiu: itens e moedas saem da ficha e entram no baú; o mágico chega disfarçado", async () => {
	const a = await foe("Drog"), sword = a.items.find((i) => B.isEnchanted(i)); assert.ok(sword && a.items.length === 2);
	assert.equal(await B.collectFrom(a, a.items.map((i) => i.id), {}, lib), true); const c = B.chest();
	assert.deepEqual([a.items.length, a.system.currency.gp, c.coins.gp, c.items.length], [0, 0, 5, 2]); const kept = c.items.find((x) => x.data.type === "weapon").data;
	assert.ok(kept.flags.trpg.unknown && !kept.name.includes("+1") && !kept.system.equipped); assert.ok(!chat.at(-1).content.includes("+1"), "o chat não entrega o segredo"); assert.match(chat.at(-1).content, /Drog/);
});
test("recolher só o marcado; sem nada marcado não faz nada", async () => {
	const a = await foe("Hurk"), torchId = a.items.find((i) => !B.isEnchanted(i)).id;
	assert.equal(await B.collectFrom(a, [], { coins: false }, lib), false); await B.collectFrom(a, [torchId], { coins: false, hide: false }, lib);
	assert.deepEqual([a.items.length, a.system.currency.gp, B.chest().coins.gp ?? 0, B.chest().items.length], [1, 5, 0, 1]);
});
test("recolher com queda no meio: nada some, nada duplica e não sobra segredo órfão", async () => {
	for (const step of ["update", "deleteEmbeddedDocuments"]) {
		const a = await foe(`Queda${step}`), secretsBefore = pack.size, was = a[step]; let calls = 0; a[step] = async (...x) => { if (calls++ === 0) throw new Error("rede"); return was(...x); };
		await assert.rejects(B.collectFrom(a, a.items.map((i) => i.id), {}, lib), /rede/); assert.deepEqual([a.items.length, a.system.currency.gp, B.chest().items.length, B.chest().coins.gp ?? 0, pack.size], [2, 5, 0, 0, secretsBefore], step);
	}
});
test("aviso no chat falhou depois de recolher: o que já foi feito vale, sem erro para quem clicou", async () => {
	const a = await foe("Mudo"), Chat = foundry.documents.ChatMessage, was = Chat.create, log = console.error; Chat.create = async () => { throw new Error("chat"); }; console.error = () => {};
	try { assert.equal(await B.collectFrom(a, a.items.map((i) => i.id), {}, lib), true); } finally { Chat.create = was; console.error = log; }
	assert.equal(a.items.length, 0); assert.ok(B.chest().items.length > 0);
});
test("falha dupla: as moedas que não voltaram para a ficha ficam no baú", async () => {
	const a = await foe("Azar"), was = a.update; let n = 0; a.update = async (...x) => { if (n++ === 1) throw new Error("sem volta"); return was(...x); }; a.deleteEmbeddedDocuments = async () => { throw new Error("rede"); }; const had = B.chest().coins.gp ?? 0;
	await assert.rejects(B.collectFrom(a, a.items.map((i) => i.id), {}, lib)); assert.deepEqual([a.system.currency.gp, (B.chest().coins.gp ?? 0) - had, a.items.length], [0, 5, 2]);
});
test("dois mestres: quem não é o principal pede a ele, e só um mestre pode pedir", async () => {
	const a = await foe("Pedido"), sent = [], was = { active: game.users.activeGM, emit: game.socket.emit }; game.users.activeGM = { id: "outro", isSelf: false }; game.socket.emit = (...x) => sent.push(x);
	try { assert.equal(await B.askCollect(a, ["x"], {}, lib), true); } finally { game.users.activeGM = was.active; game.socket.emit = was.emit; }
	assert.equal(a.items.length, 2); assert.deepEqual([sent[0][1].op, sent[0][1].ids, sent[0][2].recipients], ["collect", ["x"], ["outro"]]);
	const get = game.users.get; game.users.get = () => ({ id: "p", isGM: false }); const find = globalThis.fromUuid; globalThis.fromUuid = async () => a; try { assert.equal(await B.onChestSocket({ op: "collect", uuid: a.uuid, ids: a.items.map((i) => i.id), o: {}, userId: "p" }), null); } finally { game.users.get = get; globalThis.fromUuid = find; } assert.equal(a.items.length, 2);
});
