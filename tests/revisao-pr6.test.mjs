// Regression coverage for the PR 6 review: privacy, loot, presets, warnings and templates on NPCs.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./helpers/fake-foundry.mjs";
import { chat, mesa } from "./helpers/viva.mjs";
import { draft, lib } from "./helpers/livros.mjs";
mesa(); let n = 0; foundry.utils.randomID = () => `id${String(++n).padStart(14, "0")}`; foundry.utils.escapeHTML ??= (t) => String(t); foundry.applications ??= {}; foundry.applications.api ??= {}; foundry.applications.api.ApplicationV2 ??= class {};
const journal = new Map(), packed = new Map(), put = (d, u) => { for (const [k, v] of Object.entries(u)) { let at = d; const p = k.split("."); for (const x of p.slice(0, -1)) at = at[x] ??= {}; at[p.at(-1)] = structuredClone(v); } };
const make = (d) => { const e = { ...structuredClone(d), id: d._id, update: async (u) => put(e, u), createEmbeddedDocuments: async (_t, l) => l.forEach((p) => e.pages.set(p._id, p)) }; e.pages = new Map((d.pages ?? []).map((p) => [p._id, p])); return e; };
CONFIG.JournalEntry = { documentClass: { createDocuments: async (l, o) => l.map((d) => { const e = make(d); (o.pack ? packed : journal).set(d._id, e); return e; }) } }; game.journal = journal; game.packs = { get: () => ({ collection: "world.notas-do-mestre", getDocument: async (id) => packed.get(id) ?? null }) };
const N = await import("../module/notas-mestre.js"), K = await import("../module/conhecimento.js"), A = await import("../module/apps/conhecimento.js"), B = await import("../module/bau.js"), G = await import("../module/gerador.js"), UI = await import("../module/gerador-ui.js"), M = await import("../module/modelos.js"), C = await import("../module/criaturas.js"), F = await import("../module/ficha-itens.js");
const gm = { id: "gm", isGM: true, isSelf: true }, ana = { id: "ana", isGM: false }, bia = { id: "bia", isGM: false }; game.user = gm; game.users = Object.assign([gm, ana, bia], { activeGM: gm });
test("a revealed note never touches the sheet; only the owner can open where it is kept", async () => {
	const log = [], a = { uuid: "Actor.v", id: "v", name: "Valen", flags: { trpg: {} }, testUserPermission: (u) => u === ana, update: async (u) => log.push(u) }; const [one] = await N.addNote(a, "É filho do vilão"); await N.revealNote(a, one.id);
	assert.deepEqual(log, []); const e = [...journal.values()][0]; assert.deepEqual(e.ownership, { default: 0, ana: 2 }); assert.match(e.pages.get(one.id).text.content, /vilão/); assert.deepEqual(chat.at(-1).whisper.toSorted(), ["ana", "gm"]);
	const [two] = await N.addNote(a, "Outra"); await N.revealNote(a, two.id); assert.equal(journal.size, 1); assert.equal(e.pages.size, 2);
});
test("public knowledge carries no trace of what an unnamed creature is", async () => {
	const c = M.withModel(lib.creatures.find((x) => x.id === "ogro"), "vampiro"), key = await A.publicKey(c), out = JSON.stringify(K.learn({}, { ...c, img: "ogro.webp" }, ["hp"], { key })); assert.ok(!/ogro|vampir/i.test(out), out); assert.equal(await A.publicKey(c), key, "same species, same key"); assert.notEqual(await A.publicKey(lib.creatures.find((x) => x.id === "ogro")), key);
});
test("identifying a creature rolls blind; other rolls do not change", () => {
	const foe = { actor: { uuid: "Actor.foe", hasPlayerOwner: false } }, msg = (skillId) => ({ flags: { trpg: { roll: { type: "skill", skillId } } }, updateSource(u) { this.set = u; } }); game.user = { ...ana, targets: new Set([foe]) };
	const a = msg("conArc"), b = msg("prc"), c = msg("conArc"); A.hideKnowledgeRoll(a, {}, {}, "ana"); A.hideKnowledgeRoll(b, {}, {}, "ana"); game.user = { ...ana, targets: new Set() }; A.hideKnowledgeRoll(c, {}, {}, "ana"); game.user = gm; assert.deepEqual([a.set, b.set, c.set], [{ whisper: ["gm"], blind: true, "flags.trpg.identify": "Actor.foe" }, undefined, undefined]);
});
test("loot: one physical weapon per weapon, in every creature", () => {
	const wrong = [], real = (l) => l.filter((i) => i.type === "weapon" && i.system.weaponType !== "natural"); for (const c of lib.creatures.filter((x) => !x.hidden)) { const a = draft(C.creatureData(c, lib, { draft })), names = real([...a.items]).filter((i) => !B.isSpareAttack(a, i)).map((i) => B.weaponName(i.name)); if (names.some((x) => /múltiplo|Tiro (Rápido|Múltiplo)|×/.test(x)) || new Set(names).size !== names.length) wrong.push(`${c.name}: ${names}`); }
	assert.deepEqual(wrong, []); const chief = draft(C.creatureData(lib.creatures.find((c) => c.name === "Centauro Chefe"), lib, { draft })); assert.equal(real([...chief.items]).filter((i) => !B.isSpareAttack(chief, i)).length, 2); const kob = draft(C.creatureData(lib.creatures.find((c) => c.name === "Kobold Herói"), lib, { draft })); assert.equal(real([...kob.items]).filter((i) => !B.isSpareAttack(kob, i)).length, 2);
});
test("a preset keeps the template, and rule problems are shown before creating", () => {
	const s = UI.newGen(); assert.ok("model" in s && "preset" in s); const src = G.generateNpc(lib, { class: "paladino", model: "vampiro", level: 5 }); assert.ok(src.problems.length > 0, "paladin and vampire cannot agree on an alignment");
});
test("templates do the same on NPCs as on creatures", () => {
	const fx = (id) => M.RACE_MODELS.find((m) => m.id === `m-${id}`).traits.flatMap((t) => t.fx ?? []); for (const m of M.npcModels()) if (m.id !== "meio-dragao") { assert.equal(fx(m.id).some((e) => e.target === "fastHeal" && e.value === m.fastHeal), Boolean(m.fastHeal), m.name); assert.equal(fx(m.id).some((e) => e.target === "rm"), Boolean(m.rm), m.name); }
	const mage = G.generateNpc(lib, { class: "mago", model: "criatura-da-tormenta", level: 5 }), items = F.planItems(mage.plan, lib); assert.equal(items.filter((i) => i.type === "spell").length, 0); assert.ok(mage.checks.some((c) => /não lança magias/.test(c))); assert.ok(F.planItems(G.generateNpc(lib, { class: "mago", level: 5 }).plan, lib).some((i) => i.type === "spell"));
});
test("a generated vampire is undead and a champion keeps its critical range", async () => {
	const { makeActor } = await import("./helpers/fake-foundry.mjs"), { defenseProfile } = await import("../module/defesas.js"), E = await import("../module/efeitos.js"); assert.equal(defenseProfile(makeActor({ flags: M.npcFlags("vampiro") })).undead, true); assert.deepEqual(M.npcFlags("campeao"), {});
	const hero = G.generateNpc(lib, { class: "guerreiro", model: "campeao", level: 5 }), body = F.planItems(hero.plan, lib).find((i) => i.name === "Campeão"); assert.deepEqual(body.flags.trpg.threat, { plus: 1 });
	const range = (items) => { const a = makeActor({ level: 5, items: [{ type: "weapon", name: "Espada Longa", id: "w", system: { critical: { threshold: 20, multiplier: 2 }, equipped: true } }, ...items] }); return E.critThreshold(a, a.items.find((i) => i.id === "w")); }; assert.deepEqual([range([]), range([{ ...body, id: "b" }])], [20, 19]);
});
test("a second reveal keeps the first number, even if the creature is debuffed now", () => { const c = lib.creatures.find((x) => x.id === "ogro"), k = K.learn({}, c, ["ac"], { key: "q" }), two = K.learn({ q: { ...k.q, facts: { ...k.q.facts, "sp-9-antigo": { label: "Antigo", text: "x" } } } }, { ...c, ac: 11 }, ["ac", "hp"], { key: "q" }); assert.equal(two.q.facts.ac.text, k.q.facts.ac.text); assert.ok(two.q.facts.hp && two.q.facts["sp-9-antigo"]); });
