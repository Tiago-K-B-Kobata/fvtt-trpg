// Aliados na mesa: criar, subir com o dono, modelos, PV do familiar, morte e pedido do jogador.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lib as base, P, F, blank, live, hero, add, lv, store } from "./helpers/ficha.mjs";
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const gm = { id: "gm", isGM: true, isSelf: true, can: () => true };
const chat = [], sent = [], said = [];
let world = [];
globalThis.fetch = async (p) => ({ ok: true, json: async () => read(p.replace("systems/trpg/data/", "")) });
Object.assign(game, { system: { id: "trpg" }, user: gm, users: Object.assign([gm], { activeGM: gm, get: (id) => ({ gm, p: { id: "p", isGM: false }, x: { id: "x", isGM: false } })[id] }), socket: { emit: (_c, m) => sent.push(m) } });
Object.defineProperty(game, "actors", { get: () => Object.assign([...world], { get: (id) => world.find((a) => a.id === id) }), configurable: true });
foundry.utils.escapeHTML = (s) => s;
foundry.applications = { api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (c) => c, DialogV2: {} }, instances: new Map() };
foundry.documents.ChatMessage.create = async (d) => (chat.push(d), d);
globalThis.ui = { notifications: { warn: (m) => said.push(m), info: (m) => said.push(m), error: (m) => said.push(m) } };
globalThis.fromUuid = async (u) => world.find((a) => a.uuid === u) ?? null;

/** Ficha guardada + calculada, que aceita as mesmas gravações da de verdade. */
let n = 0;
function actor(data) {
	let doc = { ...blank(), name: data.name, flags: structuredClone(data.flags ?? { trpg: {} }) };
	const id = `a${++n}`;
	const a = { id, uuid: `Actor.${id}`, name: data.name, img: data.img, type: "character", ownership: data.ownership ?? {}, prototypeToken: data.prototypeToken, isOwner: true, hasPlayerOwner: true, log: [] };
	const refresh = () => { const l = live(doc); a.system = l.system; a.flags = l.flags; a.items = Object.assign(l.items, { has: (i) => doc.items.some((x) => x._id === i) }); a.bookEffects = l.bookEffects; a.effects = []; a.statuses = new Set(); };
	const put = (o) => { doc = store(doc, { actor: {}, create: [], update: [], delete: [], ...o }); refresh(); };
	a.toObject = () => structuredClone(doc);
	a.update = async (u, o) => { a.log.push([u, o]); put({ actor: u }); };
	a.createEmbeddedDocuments = async (_t, l) => put({ create: l });
	a.updateEmbeddedDocuments = async (_t, l) => put({ update: l });
	a.deleteEmbeddedDocuments = async (_t, l) => put({ delete: l });
	a.testUserPermission = (u) => u.id === "p";
	refresh();
	return a;
}
CONFIG.Actor = { documentClass: { createDocuments: async (l) => l.map((d) => { const a = actor(d); world.push(a); return a; }) } };
const M = await import("../module/aliados-mesa.js");
const { loadLibrary, levelStatus } = await import("../module/apps/wizard.js");
const { pointsOf } = await import("../module/pontos-acao.js");
const { alliesHTML, allyAction } = await import("../module/aliados-ui.js");
const lib = await loadLibrary();
async function owner(name, plan) { const a = actor({ name, ownership: { p: 3 }, prototypeToken: { disposition: 1 } }); world.push(a); await F.applyPlan(a, plan, lib); return a; }
const druid = (levels = 1) => add(hero(), lv("druida", { picks: { "vinculo-natural": ["animal"] } }), ...Array.from({ length: levels - 1 }, () => lv("druida")));
beforeEach(() => { world = []; chat.length = sent.length = said.length = 0; game.user = gm; });

test("chamar: ficha própria com os donos do personagem, token ligado, números do livro e sem ponto de ação", async () => {
	const d = await owner("Lia", druid());
	assert.deepEqual(M.allyRows(d, lib).empty.map((e) => [e.key, e.kind]), [["druida", "Companheiro animal"]]);
	const wolf = await M.requestAlly(d, { key: "druida", species: "companheiro-animal", name: "Fenrir" });
	assert.deepEqual([wolf.name, wolf.ownership, wolf.prototypeToken.actorLink, wolf.system.attributes.hp.max, wolf.system.attributes.ac.value, wolf.system.details.level], ["Fenrir", { p: 3 }, true, 7, 14, 1]);
	assert.equal(pointsOf(wolf), null);
	const { allies: [row], empty } = M.allyRows(d, lib);
	assert.deepEqual([row.name, row.hp, row.max, row.ac, row.level, row.target, row.pending, empty.length], ["Fenrir", 7, 7, 14, 1, 1, 1, 0]);
	assert.equal(await M.requestAlly(d, { key: "druida", species: "companheiro-animal" }), null, "um por vínculo");
	assert.equal(await M.createAlly(d, { key: "paladino", species: "cavalo-de-guerra" }), null, "sem direito, não cria");
});
test("o dono sobe: o aliado fica liberado; o dono volta um nível: a faixa oferece voltar", async () => {
	const d = await owner("Lia", druid(1));
	const wolf = await M.requestAlly(d, { key: "druida", species: "companheiro-animal" });
	assert.equal(wolf.name, "Companheiro animal de Lia");
	assert.deepEqual([levelStatus(wolf).canLevel, levelStatus(wolf).ally.name], [false, "Lia"]);
	await F.applyPlan(d, druid(3), lib); await M.syncAllies(d);
	const s = levelStatus(wolf, false);
	assert.deepEqual([s.canLevel, s.ready, s.next, s.canGrant], [true, true, 2, false]);
	assert.equal(allyAction({ ...M.allyRows(d, lib).allies[0], pending: 0 }).act, "levelup");
	await F.applyPlan(wolf, P.withLevel(P.withLevel(F.readPlan(wolf), lv("companheiro-animal", { ability: "str" })), lv("companheiro-animal")), lib);
	assert.equal(wolf.system.details.level, 3); assert.equal(levelStatus(wolf).canLevel, false);
	await F.applyPlan(d, druid(1), lib); await M.syncAllies(d);
	assert.equal(allyAction({ ...M.allyRows(d, lib).allies[0], pending: 0 }).act, "undo");
});
test("familiar: metade dos PV do mestre, acompanha quando ele sobe, e troca de bicho se a escolha mudar", async () => {
	const mage = (k, bicho = "coruja") => add(hero(), lv("mago", { picks: { "vinculo-arcano": ["familiar"], "familiar-animal": [bicho] } }), ...Array.from({ length: k - 1 }, () => lv("mago")));
	const m = await owner("Nox", mage(1));
	const owl = await M.requestAlly(m, { key: "mago", species: "familiar", choices: { especie: "coruja" } });
	const half = () => Math.floor(m.system.attributes.hp.max / 2);
	assert.deepEqual([owl.system.attributes.hp.max, owl.system.attributes.hp.value, owl.system.attributes.movement.fly], [half(), half(), 12]);
	await owl.update({ "system.attributes.hp.value": 1 });
	const was = half();
	await F.applyPlan(m, mage(5, "gato"), lib); await M.syncAllies(m);
	assert.deepEqual([owl.system.attributes.hp.max, owl.system.attributes.hp.value, owl.system.attributes.movement.fly], [half(), 1 + half() - was, 0]);
	assert.equal(levelStatus(owl).canLevel, false, "o familiar não sobe de nível");
});
test("modelo dado pelo mestre: entra inteiro, pede a energia do sopro e sai sem deixar sobra", async () => {
	const p = add(hero(), ...[1, 2, 3, 4].map(() => lv("paladino")), lv("paladino", { picks: { "vinculo-divino": ["montaria"] } }));
	const d = await owner("Tor", p);
	const horse = await M.requestAlly(d, { key: "paladino", species: "cavalo-de-guerra", name: "Trovão" });
	const before = [horse.system.attributes.hp.max, horse.system.attributes.ac.value, horse.system.abilities.str.value, horse.items.length];
	assert.deepEqual(before.slice(0, 3), [28, 14, 18]);
	await M.setModels(horse, ["meio-dragao"]);
	assert.deepEqual([horse.system.attributes.hp.max, horse.system.attributes.ac.value, horse.system.abilities.str.value, horse.system.attributes.movement.fly], [40, 18, 26, 24]);
	const row = M.allyRows(d, lib).allies[0];
	assert.deepEqual([row.models, row.pending], [["Meio-dragão"], 1]);
	await M.syncAllies(d);
	assert.deepEqual(F.readPlan(horse).models, ["meio-dragao"], "acompanhar o dono não tira o que o mestre deu");
	await M.setModels(horse, []);
	assert.deepEqual([horse.system.attributes.hp.max, horse.system.attributes.ac.value, horse.system.abilities.str.value, horse.items.length], before);
});
test("aliado morreu: aviso com o atordoado do dono; vínculo perdido e solto não quebram a faixa", async () => {
	const d = await owner("Lia", druid());
	const wolf = await M.requestAlly(d, { key: "druida", species: "companheiro-animal", name: "Fenrir" });
	await M.allyDied(wolf);
	assert.match(chat.at(-1).content, /Fenrir[\s\S]*Lia[\s\S]*1d4 rodadas[\s\S]*data-trpg-ally-stun="Actor/);
	await F.applyPlan(d, add(hero(), lv("druida", { picks: { "vinculo-natural": ["natureza"] } })), lib); await M.syncAllies(d);
	assert.equal(M.allyRows(d, lib).allies[0].lost, true);
	await M.releaseAlly(wolf);
	assert.equal(M.linkedAllies(d).length, 0); await M.allyDied(wolf); assert.equal(chat.length, 1);
});
test("jogador sem permissão pede ao mestre, e só quem controla o dono é atendido", async () => {
	const d = await owner("Lia", druid());
	game.user = { id: "p", isGM: false, can: () => false };
	assert.equal(await M.requestAlly(d, { key: "druida", species: "companheiro-animal", name: "Bicho" }), undefined);
	assert.equal(world.length, 1); assert.equal(sent[0].type, "ally");
	game.user = gm;
	assert.equal(await M.onAllySocket({ ...sent[0], userId: "x" }), null);
	assert.equal((await M.onAllySocket(sent[0])).name, "Bicho");
});
test("ficha feita à mão: liga um aliado pelo nível combinado, e só o mestre o sobe", async () => {
	const d = actor({ name: "Velho", prototypeToken: {} }); world.push(d);
	const dog = await M.requestAlly(d, { key: "extra-1", species: "cao-de-guarda", level: 6, manual: true, name: "Rex" });
	assert.equal(dog.system.details.level, 6);
	assert.deepEqual([levelStatus(dog, true).canLevel, levelStatus(dog, false).canLevel], [true, false]);
	assert.equal(M.allyRows(d, lib).allies[0].lost, false);
});
test("faixa: some sem nada, não deixa HTML do nome passar, e quem só olha não vê botões", () => {
	assert.equal(alliesHTML({}), ""); assert.equal(alliesHTML({ empty: [{ key: "a", kind: "Familiar", icon: "x", source: "Mago" }] }), "");
	const row = { uuid: "A", name: "<b>x", img: "i", kind: "Familiar", level: 1, target: 2, hp: 1, max: 2, pct: 50, ac: 14, state: "ok", owned: true, pending: 0, models: [] };
	const h = alliesHTML({ allies: [row], editable: true });
	assert.ok(!h.includes("<b>x")); assert.match(h, /data-ally-act="levelup"/);
	assert.doesNotMatch(alliesHTML({ allies: [row] }), /levelup|transform|release/);
	assert.match(alliesHTML({ editable: true, editing: true }), /Ligar outro aliado/);
});

test("talento que troca o bicho avisa na faixa, sem mexer na ficha antiga", () => {
	const row = { uuid: "x", name: "Lobo", kind: "Companheiro animal", level: 1, target: 1, models: [], hp: 7, max: 7, pct: 100, ac: 14, img: "", owned: true };
	assert.match(alliesHTML({ allies: [{ ...row, swap: "Enxame companheiro" }], editable: true }), /Agora é: Enxame companheiro/);
	assert.doesNotMatch(alliesHTML({ allies: [{ ...row, swap: "" }], editable: true }), /Agora é/);
});
