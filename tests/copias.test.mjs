import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/fake-foundry.mjs";
const C = await import("../module/copias.js");
const U = await import("../module/copias-ui.js");

let n = 0;
const sheet = (id, name, o = {}) => { const d = { _id: id, name, type: "character", img: "a.png", system: { v: 1 }, items: [], effects: [], flags: { trpg: { rd: "5" } }, ownership: { u1: 3 }, folder: "F" };
	const a = { id, uuid: `Actor.${id}`, name, type: "character", hasPlayerOwner: true, log: [], toObject: () => structuredClone(d), update: async (u) => { a.log.push(u); }, importFromJSON: async (j) => { a.log.push(JSON.parse(j)); }, ...o };
	return a; };
/** Compêndio de mentira. */
function pack() {
	const p = { docs: [], sets: [], failing: false,
		addSet: async (name, flags) => { const s = { id: `s${++n}`, name, flags }; p.sets.push(s); return s; },
		add: async (list, set) => { if (p.failing) throw new Error("disco cheio"); for (const d of list) p.docs.push({ ...structuredClone(d), id: `c${++n}`, set }); },
		dropSet: async (id) => { p.sets = p.sets.filter((s) => s.id !== id); p.docs = p.docs.filter((d) => d.set !== id); } };
	return p;
}
const at = (d) => Date.UTC(2026, 11, d, 12);

test("guarda a cópia inteira da ficha, com o endereço de volta", async () => {
	const p = pack();
	await C.saveCopies([sheet("A", "Valen")], { pack: p, reason: "manual", version: "2.0", now: at(26) });
	const [c] = p.docs;
	assert.equal(c.name, "Valen");
	assert.deepEqual(c.flags.trpg.copy, { of: "A" });
	assert.equal(c.flags.trpg.rd, "5");
	assert.equal("folder" in c || "_id" in c || "ownership" in c, false, "a cópia é só do mestre");
	assert.deepEqual(p.sets[0].flags.trpg, { copies: { reason: "manual", version: "2.0", at: at(26) } });
});

test("guarda as 5 automáticas mais novas; as feitas à mão ficam", async () => {
	const p = pack();
	await C.saveCopies([sheet("A", "V")], { pack: p, reason: "manual", now: at(1) });
	for (let d = 2; d <= 8; d++) await C.saveCopies([sheet("A", "V")], { pack: p, reason: "update", now: at(d) });
	assert.deepEqual(p.sets.map((s) => new Date(s.flags.trpg.copies.at).getUTCDate()), [1, 4, 5, 6, 7, 8]);
	assert.equal(p.docs.length, 6);
});

test("atualizar: copia antes, converte e conta o que mudou nos números", async () => {
	const p = pack();
	const a = sheet("A", "Valen");
	const b = sheet("B", "Lia");
	const order = [];
	const steps = [{ id: "x", run: (d) => { order.push(p.docs.length); return d.name === "Valen" ? { "system.v": 2 } : null; } }];
	const numbers = { A: { CA: 18, Reflexos: 7 }, B: { CA: 12 } };
	const r = await C.runUpdate({ actors: [a, b], pack: p, from: "1.0", to: "2.0", steps, was: numbers, measure: (x) => (x === a ? { CA: 17, Reflexos: 7 } : { CA: 12 }), now: at(26) });
	assert.deepEqual(order, [2, 2], "as duas cópias existem antes de converter");
	assert.deepEqual(a.log, [{ "system.v": 2 }]);
	assert.deepEqual(b.log, []);
	assert.deepEqual(r.sheets, [{ id: "A", name: "Valen", changes: [{ label: "CA", before: 18, after: 17 }] }]);
	assert.deepEqual([r.total, r.compared, r.failed], [2, 2, []]);
});

test("sem cópia não converte nada; erro em uma ficha não para as outras", async () => {
	const p = pack(); p.failing = true;
	const a = sheet("A", "Valen");
	const steps = [{ id: "x", run: () => ({ "system.v": 2 }) }];
	await assert.rejects(C.runUpdate({ actors: [a], pack: p, from: "1", to: "2", steps, was: {}, measure: () => ({}), now: at(26) }), /disco cheio/);
	assert.deepEqual(a.log, []);
	const bad = sheet("A", "Ruim", { update: async () => { throw new Error("x"); } });
	const ok = sheet("B", "Boa");
	const e = console.error; console.error = () => {};
	const r = await C.runUpdate({ actors: [bad, ok], pack: pack(), from: "1", to: "2", steps, was: {}, measure: () => ({}), now: at(26) });
	console.error = e;
	assert.deepEqual(r.failed, ["Ruim"]);
	assert.equal(ok.log.length, 1);
});

test("ficha que nunca foi medida não aparece como mudada", async () => {
	const r = await C.runUpdate({ actors: [sheet("A", "V")], pack: pack(), from: "1", to: "2", steps: [], was: {}, measure: () => ({ CA: 10 }), now: at(26) });
	assert.deepEqual([r.sheets, r.compared], [[], 0]);
});

test("voltar: guarda a de agora, grava a antiga no mesmo endereço; ficha apagada renasce", async () => {
	const p = pack();
	const a = sheet("A", "Valen");
	await C.saveCopies([a], { pack: p, reason: "update", now: at(20) });
	const copy = { ...p.docs[0], toObject: () => structuredClone(p.docs[0]) };
	await C.restoreCopy(copy, { pack: p, find: (id) => (id === "A" ? a : null), create: async () => assert.fail("já existe"), now: at(26) });
	assert.equal(a.log[0]._id, "A");
	assert.equal(a.log[0].flags.trpg.copy, undefined);
	assert.equal(a.log[0].flags.trpg.rd, "5");
	assert.equal(p.sets.at(-1).flags.trpg.copies.reason, "restore");
	const made = [];
	await C.restoreCopy(copy, { pack: p, find: () => null, create: async (l) => made.push(...l), now: at(26) });
	assert.equal(made[0]._id, "A");
});

test("quando perguntar: só versão diferente e já conhecida", () => {
	assert.equal(C.needsUpdate("", "2.0"), false, "mundo novo");
	assert.equal(C.needsUpdate("2.0", "2.0"), false);
	assert.equal(C.needsUpdate("1.9", "2.0"), true);
});

test("a janela conta o que mudou em português e escapa os nomes", () => {
	const html = U.copiesHTML({ report: { from: "1.0", to: "2.0", total: 3, compared: 3, failed: ["Ruim"], sheets: [{ name: "<i>V", changes: [{ label: "CA", before: 18, after: 17 }] }] },
		sets: [{ id: "s1", at: at(26), reason: "update", version: "1.0", copies: [{ id: "c1", name: "<i>V", img: "a.png" }] }] });
	assert.ok(html.includes("CA") && html.includes("18") && html.includes("17"));
	assert.ok(!html.includes("<i>V"));
	assert.match(html, /data-copy-restore="c1"/);
	assert.match(html, /Ruim/);
	assert.match(U.copiesHTML({ report: { from: "1", to: "2", total: 3, compared: 3, failed: [], sheets: [] }, sets: [] }), /Nenhum número mudou/);
	assert.match(U.copiesHTML({ sets: [] }), /Nenhuma cópia ainda/);
});
