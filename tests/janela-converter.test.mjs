// Janela real "Preparar para o assistente" (module/apps/converter.js) com um Foundry simulado.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { blank, live, lib, P, F, ELITE } from "./helpers/ficha.mjs";
import { notes, repo, systemFor, template, deepMerge } from "./helpers/fake-foundry.mjs";
import { setPath } from "./helpers/ficha.mjs";
game.system = { id: "trpg" };
globalThis.fetch = async (url) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(url.replace("systems/trpg", repo), "utf8")) });
Object.assign(foundry.utils, { deepClone: (o) => structuredClone(o), setProperty: (o, p, v) => setPath(o, p, v) });
foundry.applications.api.DialogV2.confirm = async () => true;
CONFIG.Actor = { documentClass: function (data) { return live(data); } };
const W = await import("../module/apps/converter.js");
const { levelStatus } = await import("../module/apps/wizard.js");
const { numberChanges, sheetNumbers } = await import("../module/converter.js");

function sheet() {
	const doc = Object.assign(blank(), { name: "Durgan" });
	for (const [k, v] of Object.entries(ELITE)) doc.system.abilities[k].value = v;
	doc.system.details.race = "Anão"; doc.system.details.level = 3; doc.system.attributes.hp.max = 40;
	doc.items = [["class", "Bárbaro", { levels: 3, bab: "low" }], ["feat", "Fúria", {}]].map(([type, name, system], i) => ({ _id: `x${i}`, type, name, img: "", system: deepMerge(systemFor(type, template.Item), system), flags: {} }));
	return { doc, name: "Durgan", uuid: "Actor.d", get flags() { return doc.flags; }, get system() { return doc.system; }, get items() { return doc.items; }, toObject: () => structuredClone(doc),
		async update(u) { for (const [k, v] of Object.entries(u)) setPath(doc, k, v); },
		async updateEmbeddedDocuments(_t, l) { for (const { _id, ...u } of l) for (const [k, v] of Object.entries(u)) setPath(doc.items.find((i) => i._id === _id), k, v); } };
}
async function open(actor) {
	const w = Object.assign(Object.create(W.default.prototype), { actor, close: async () => { w.closed = true; }, render: async () => { w.again = true; } });
	await w._prepareContext();
	return w;
}

test("abre, grava o marcado, libera o assistente e volta atrás", async () => {
	const a = sheet(), start = a.toObject();
	assert.deepEqual([levelStatus(a, true).byHand, levelStatus(a, true).canLevel], [true, false]);
	const w = await open(a);
	await w._confirm(w.result.rows.map((r) => r.id));
	assert.equal(w.closed, true);
	const s = levelStatus(a, true);
	assert.deepEqual([s.byHand, s.canLevel, s.canUndo, s.canRevert], [false, true, false, true]);
	assert.deepEqual(numberChanges(sheetNumbers(live(start)), sheetNumbers(live(a.doc))).map((d) => [d.label, d.before, d.after]), [["Bônus base de ataque", 1, 3]]);
	assert.equal(await W.revertConversion(a), true);
	assert.equal(levelStatus(a, true).byHand, true);
	assert.deepEqual(a.doc.system, start.system);
});

test("ficha mexida com a janela aberta: não grava por cima, mostra de novo", async () => {
	const a = sheet(), w = await open(a);
	a.doc.system.abilities.str.value = 25;
	await w._confirm([]);
	assert.deepEqual([w.again, w.closed, F.readPlan(a)], [true, undefined, null]);
	const two = sheet(), x = await open(two), y = await open(two);
	await x._confirm([]); await y._confirm([]);
	assert.equal(y.closed, undefined, "a segunda janela não prepara de novo");
});
