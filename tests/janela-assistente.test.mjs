// Janela real do assistente (module/apps/wizard.js) com um Foundry simulado: criar, subir, liberar, desfazer.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { P, F, ELITE, blank, lv, hero, add, check, item } from "./helpers/ficha.mjs";
import { notes, repo, systemFor, template } from "./helpers/fake-foundry.mjs";

game.system = { id: "trpg" };
game.users = [{ id: "gm", isGM: true }, { id: "ana", isGM: false }];
game.user = { isGM: false };
globalThis.fetch = async (url) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(url.replace("systems/trpg", repo), "utf8")) });
const chat = [];
foundry.documents.ChatMessage = { getSpeaker: () => ({}), create: async (d) => chat.push(d) };
let answer = true;
const asked = [];
foundry.applications.api.DialogV2.confirm = async (d) => { asked.push(d); return answer; };
foundry.applications.api.ApplicationV2.prototype.close = async function () { this.closed = true; };
const W = await import("../module/apps/wizard.js");
const lib = await W.loadLibrary();

let n = 0;
const put = (doc, u) => { for (const [k, v] of Object.entries(u)) { const ks = k.split("."); const last = ks.pop(); ks.reduce((o, x) => (o[x] ??= {}), doc)[last] = structuredClone(v); } };
function sheet() {
	const doc = { ...blank(), name: "Novo" };
	const a = {
		doc, uuid: "Actor.x",
		get name() { return doc.name; }, get flags() { return doc.flags; },
		get system() { return { ...doc.system, details: { ...doc.system.details, level: doc.items.filter((i) => i.type === "class").reduce((s, i) => s + i.system.levels, 0) } }; },
		get items() { return Object.assign([...doc.items], { has: (id) => doc.items.some((i) => i._id === id) }); },
		toObject: () => structuredClone(doc),
		async update(u) { put(doc, u); },
		async createEmbeddedDocuments(_t, list) { for (const d of list) doc.items.push({ ...structuredClone(d), system: { ...systemFor(d.type, template.Item), ...structuredClone(d.system) }, _id: `n${++n}` }); },
		async updateEmbeddedDocuments(_t, list) { for (const { _id, ...u } of list) put(doc.items.find((i) => i._id === _id), u); },
		async deleteEmbeddedDocuments(_t, ids) { doc.items = doc.items.filter((i) => !ids.includes(i._id)); },
	};
	return a;
}
const window_ = (actor, mode) => { const w = Object.create(W.default.prototype); return Object.assign(w, { actor, mode, lib, _opened: JSON.stringify(openedPlan(actor) ?? null) }); };
const { readPlan: openedPlan } = await import("../module/ficha-itens.js"); // como o construtor faz ao abrir
const first = P.fillLevel(add(hero(), lv("guerreiro")), lib);

test("criar: grava nome, compras, troco, XP do nível e avisa só o mestre", async () => {
	const a = sheet();
	assert.equal(W.levelStatus(a).empty, true);
	const plan = P.fillLevel(P.withLevel(P.fillLevel(P.withLevel(first, lv("guerreiro")), lib), lv("clerigo")), lib);
	const w = window_(a, "create");
	await w._finish({ plan, name: "Durgan", cart: { "arma:espadaLonga": 1 }, money: 600 });
	check(a.doc, plan, "criado");
	assert.deepEqual([a.name, a.doc.system.currency.gp, a.doc.system.details.xp.value, w.closed], ["Durgan", 585, 3000, true]);
	assert.ok(a.doc.items.some((i) => i.name === "Espada Longa" && !i.flags.trpg.plan));
	assert.deepEqual(chat.at(-1).whisper, ["gm"]);
	assert.match(chat.at(-1).content, /Guerreiro 2 \/ Clérigo 1/);
});

test("subir: jogador precisa de XP ou do mestre; mestre sempre pode", async () => {
	const a = sheet();
	await window_(a, "create")._finish({ plan: first, name: "Ana", cart: {}, money: 100 });
	assert.equal(W.levelStatus(a, false).canLevel, false);
	assert.match(W.levelStatus(a, false).reason, /1\.000 XP/);
	assert.equal(W.levelStatus(a, true).canLevel, true);
	const two = P.fillLevel(P.withLevel(first, lv("ladino")), lib);
	const w = window_(a, "levelup");
	await w._finish({ plan: two, name: "Ana", cart: {}, money: 0 });
	assert.equal(F.readPlan(a).levels.length, 1, "sem XP não grava, mesmo com a janela aberta");
	await W.grantLevel(a);
	assert.deepEqual([W.levelStatus(a, false).canLevel, W.levelStatus(a, true).canGrant], [true, false]);
	await w._finish({ plan: two, name: "Ana", cart: {}, money: 0 });
	check(a.doc, two, "liberado");
	assert.equal(W.levelStatus(a, false).canLevel, false, "a liberação vale um nível só");
	a.doc.system.details.xp.value = 3000;
	assert.equal(W.levelStatus(a, false).ready, true);
});

test("ficha que mudou com a janela aberta não é sobrescrita", async () => {
	const a = sheet();
	await window_(a, "create")._finish({ plan: first, name: "Ana", cart: {}, money: 100 });
	const before = structuredClone(a.doc);
	await window_(a, "create")._finish({ plan: first, name: "Outra", cart: {}, money: 100 });
	assert.deepEqual(a.doc, before);
	assert.match(notes.at(-1)[1], /mudou enquanto/);
});

test("desfazer: mostra o que sai, cancelar não muda nada, confirmar volta", async () => {
	const a = sheet();
	await window_(a, "create")._finish({ plan: first, name: "Ana", cart: {}, money: 100 });
	assert.equal(W.levelStatus(a).canUndo, false, "o 1º nível não se desfaz");
	const one = structuredClone(a.doc);
	const two = P.fillLevel(P.withLevel(first, lv("barbaro")), lib);
	await W.grantLevel(a);
	await window_(a, "levelup")._finish({ plan: two, name: "Ana", cart: {}, money: 0 });
	const after = structuredClone(a.doc);
	answer = false;
	assert.equal(await W.undoLevel(a), false);
	assert.deepEqual(a.doc, after);
	assert.match(asked.at(-1).content, /Fúria/);
	answer = true;
	assert.equal(await W.undoLevel(a), true);
	check(a.doc, first, "desfeito");
	assert.equal(item(a.doc, "class:barbaro"), undefined);
	assert.deepEqual(a.doc.items.map((i) => i.name).sort(), one.items.map((i) => i.name).sort());
});

test("erro ao gravar: avisa, não fecha, e tentar de novo não duplica nada", async () => {
	const a = sheet();
	const real = a.update;
	a.update = async () => { throw new Error("queda"); };
	const w = window_(a, "create");
	const log = console.error; console.error = () => {};
	await w._finish({ plan: first, name: "Ana", cart: { "arma:adaga": 1 }, money: 100 });
	console.error = log;
	assert.equal(w.closed, undefined);
	a.update = real;
	await w._finish({ plan: first, name: "Ana", cart: { "arma:adaga": 1 }, money: 100 });
	check(a.doc, first, "segunda tentativa");
	assert.equal(new Set(a.doc.items.map((i) => i.flags.trpg.plan ?? i.name)).size, a.doc.items.length);
});

test("ícone trocado pelo jogador (classe, talento, arma, retrato) sobrevive a subir e a desfazer nível", async () => {
	const { default: IconPicker } = await import("../module/apps/icon-picker.js");
	const a = Object.assign(sheet(), { documentName: "Actor", isOwner: true });
	Object.defineProperty(a, "img", { get: () => a.doc.img });
	Object.defineProperty(a, "prototypeToken", { get: () => a.doc.prototypeToken });
	Object.assign(a.doc, { img: "icons/svg/mystery-man.svg", prototypeToken: { texture: { src: "icons/svg/mystery-man.svg" } } });
	await window_(a, "create")._finish({ plan: first, name: "Ana", cart: { "arma:adaga": 1 }, money: 100 });
	const picker = (doc) => Object.assign(Object.create(IconPicker.prototype), { doc });
	const chosen = new Map();
	for (const i of a.doc.items) {
		const doc = { documentName: "Item", isOwner: true, get img() { return i.img; }, async update(u) { put(i, u); } };
		const w = picker(doc);
		await w.pick(`https://x.com/${i._id}.gif`);
		assert.equal(w.closed, true);
		chosen.set(i._id, i.img);
	}
	await picker(a).pick("https://x.com/ana.webp");
	assert.equal(a.doc.prototypeToken.texture.src, "https://x.com/ana.webp");
	assert.ok(["class", "feat", "weapon"].every((t) => a.doc.items.some((i) => i.type === t)));
	const same = (when) => { for (const [id, img] of chosen) assert.equal(a.doc.items.find((i) => i._id === id)?.img, img, when); assert.equal(a.doc.img, "https://x.com/ana.webp"); };
	await W.grantLevel(a);
	await window_(a, "levelup")._finish({ plan: P.fillLevel(P.withLevel(first, lv("guerreiro")), lib), name: "Ana", cart: {}, money: 0 });
	same("subiu");
	assert.equal(await W.undoLevel(a), true);
	same("desfez");
	// quem não é dono não grava; recusa do Foundry deixa a janela aberta
	const other = picker({ documentName: "Item", isOwner: false, img: "a.webp", update: () => assert.fail("gravou sem ser dono") });
	await other.pick("b.webp");
	assert.equal(other.closed, undefined);
	const log = console.error; console.error = () => {};
	const refused = picker({ documentName: "Item", isOwner: true, img: "a.webp", update: async () => { throw new Error("inválido"); } });
	await refused.pick("b.webp");
	console.error = log;
	assert.equal(refused.closed, undefined);
	assert.match(notes.at(-1)[1], /não aceitou/);
});

test("janela velha: outra pessoa mudou as escolhas do mesmo nível, então não grava por cima", async () => {
	const a = sheet(); const plan = first;
	await window_(a, "create")._finish({ plan, name: "Ana", cart: {}, money: 100 });
	const old = window_(a, "complete");
	const other = structuredClone(plan); other.identity = { ...other.identity, trait: "mudou" };
	a.doc.flags.trpg.plano = JSON.stringify(other); const before = JSON.stringify(a.doc);
	await old._finish({ plan, name: "Ana", cart: {}, money: 0 });
	assert.equal(JSON.stringify(a.doc), before);
});
