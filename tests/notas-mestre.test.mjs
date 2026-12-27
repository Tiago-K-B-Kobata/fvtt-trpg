// Notas do mestre: ficam no compêndio dele, nunca na ficha nem nos ajustes; revelar é nota por nota e uma vez só.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import "./helpers/fake-foundry.mjs";
import { chat, mesa } from "./helpers/viva.mjs";
const N = await import("../module/notas-mestre.js");
const U = await import("../module/notas-mestre-ui.js");
mesa(); let n = 0, made = null, docs = [], own = null; foundry.utils.randomID = () => `n${++n}`;
foundry.documents.collections = { CompendiumCollection: { createCompendium: async (m) => (made = { ...m, collection: `world.${m.name}`, configure: async (c) => { own = c.ownership; }, getDocument: async (id) => { await gate; return docs.find((d) => d.id === id) ?? null; } }) } };
let gate = null;
game.packs = { get: () => made };
const put = (doc, u) => { for (const [k, v] of Object.entries(u)) { const m = /^flags\.trpg\.notes\.(-=)?(\w+)(?:\.(\w+))?$/.exec(k); if (!m) continue; const all = doc.flags.trpg.notes; if (m[1]) delete all[m[2]]; else if (m[3]) all[m[2]][m[3]] = v; else all[m[2]] = structuredClone(v); } };
CONFIG.JournalEntry = { documentClass: { createDocuments: async (l, o) => l.map((d) => { assert.equal(o.keepId, true); if (docs.some((x) => x.id === d._id)) throw new Error("código repetido"); const doc = { ...structuredClone(d), id: d._id, update: async (u) => put(doc, u), delete: async () => { docs = docs.filter((x) => x !== doc); } }; docs.push(doc); return doc; }) } };
let kept = new Map(); const entry = (d) => { const e = { ...d, pages: new Map(d.pages.map((p) => [p._id, p])), update: async () => {}, createEmbeddedDocuments: async (_t, l) => l.forEach((p) => e.pages.set(p._id, p)) }; return e; };
const packDocs = CONFIG.JournalEntry.documentClass.createDocuments; CONFIG.JournalEntry.documentClass.createDocuments = async (l, o) => { if (o.pack) return packDocs(l, o); if (failing) throw new Error("rede"); l.forEach((d) => kept.set(d._id, entry(d))); return l; }; let failing = false; game.journal = { get: (id) => kept.get(id) };
const gm = { id: "gm", isGM: true, isSelf: true, name: "Mestre" }, ana = { id: "ana", isGM: false, name: "Ana" }, bia = { id: "bia", isGM: false, name: "Bia" };
const hero = () => { const a = { uuid: "Actor.v", id: "v", name: "Valen", type: "character", flags: { trpg: {} }, log: [], testUserPermission: (u) => u === ana, update: async (u) => { a.log.push(u); } }; return a; };
beforeEach(() => { game.user = gm; game.users = Object.assign([gm, ana, bia], { activeGM: gm, get: (id) => [gm, ana, bia].find((u) => u.id === id) }); docs = []; kept = new Map(); failing = false; chat.length = 0; });
test("anotar, mudar e apagar: nada disso toca na ficha, e o compêndio é só do mestre", async () => {
	const a = hero(); await N.addNote(a, "  A espada é amaldiçoada "); const [one] = await N.addNote(a, "É filho do vilão"); await N.addNote(a, "   ");
	assert.deepEqual((await N.readNotes(a)).map((x) => x.text), ["É filho do vilão", "A espada é amaldiçoada"]); await N.editNote(a, one.id, "É neto do vilão"); await N.editNote(a, one.id, " "); assert.equal((await N.readNotes(a))[0].text, "É neto do vilão");
	await N.dropNote(a, one.id); assert.equal((await N.readNotes(a)).length, 1); assert.deepEqual([a.log, chat.length, own.PLAYER, own.TRUSTED], [[], 0, "NONE", "NONE"]);
	game.user = ana; assert.deepEqual(await N.readNotes(a), [], "o jogador não lê"); assert.deepEqual(await N.addNote(a, "x"), []);
});
test("revelar: vai só para o dono e o mestre, vai para o diário só dele, uma vez só; as outras continuam secretas", async () => {
	const a = hero(); await N.addNote(a, "Segredo dois"); const [one] = await N.addNote(a, "Sua <b>irmã</b> está viva");
	await Promise.all([N.revealNote(a, one.id), N.revealNote(a, one.id)]); await N.revealNote(a, one.id);
	assert.equal(chat.length, 1); assert.deepEqual(chat[0].whisper.toSorted(), ["ana", "gm"]); assert.ok(!chat[0].content.includes("<b>irmã") && !chat[0].content.includes("Segredo dois")); assert.equal(a.log.length, 0, "nada na ficha"); assert.match(JSON.stringify([...[...kept.values()][0].pages.values()]), /irmã/);
	const l = await N.readNotes(a); assert.ok(l[0].shown && !l[1].shown);
});
test("sem jogador dono não revela; falha no Diário não marca como revelada; apagar a ficha apaga as notas", async () => {
	const a = hero(); const [one] = await N.addNote(a, "x"); a.testUserPermission = () => false; await N.revealNote(a, one.id); assert.equal(chat.length, 0);
	a.testUserPermission = (u) => u === ana; failing = true; await assert.rejects(N.revealNote(a, one.id)); assert.ok(!(await N.readNotes(a))[0].shown && chat.length === 0);
	await N.forgetNotes(a); assert.equal(docs.length, 0);
});
test("a tela escapa o texto, pede confirmação e trava sem jogador", () => {
	const s = { ...U.newNotes(), list: [{ id: "a", t: 0, text: "<img src=x>" }, { id: "b", t: 0, text: "já", shown: 1 }], asking: "a" }; const h = U.notesHTML(s, ["Ana"]); assert.ok(!h.includes("<img") && /Mostrar a Ana\?/.test(h) && /Revelada em/.test(h)); assert.match(U.notesHTML({ ...s, asking: "" }, []), /data-gm="ask" disabled/);
});
test("dois mestres ao mesmo tempo: nenhuma nota se perde, nem na primeira", async () => {
	const other = await import("../module/notas-mestre.js?outro"), a = hero(); await N.addNote(a, "base"); docs = [];
	let open; gate = new Promise((r) => { open = r; }); const both = Promise.all([N.addNote(a, "do primeiro"), other.addNote(a, "do segundo")]); setTimeout(open, 5); await both; gate = null;
	assert.equal(docs.length, 1); assert.deepEqual((await N.readNotes(a)).map((x) => x.text).sort(), ["do primeiro", "do segundo"]);
});
test("revelar de novo depois de uma falha não repete a página", async () => {
	const a = hero(), [one] = await N.addNote(a, "Segredo"), Chat = foundry.documents.ChatMessage, was = Chat.create; Chat.create = async () => { throw new Error("rede"); };
	await assert.rejects(N.revealNote(a, one.id)); Chat.create = was; await N.revealNote(a, one.id); assert.equal([...kept.values()][0].pages.size, 1); assert.ok((await N.readNotes(a))[0].shown);
});
