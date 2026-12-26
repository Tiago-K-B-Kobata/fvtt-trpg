// Regression coverage for the PR 4 review: each test failed on fee9033 before its fix.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import "./helpers/fake-foundry.mjs";
import { chat, docs, mesa, token, viva } from "./helpers/viva.mjs";
const T = await import("../module/target-results.js"), C = await import("../module/copias.js"), D = await import("../module/defesas.js"), U = await import("../module/desfazer.js"), E = await import("../module/condition-effects.js"), { default: Actor5e } = await import("../module/actor/entity.js");
mesa(); let n = 0; foundry.utils.randomID = () => `r${++n}`;
beforeEach(() => { chat.length = 0; docs.clear(); game.messages.contents = []; game.time = { worldTime: 0 }; });
const attack = (id, hits, timestamp, more = {}) => ({ id, timestamp, speaker: {}, flags: { trpg: { targetResults: { type: "attack", itemId: "sword", ...more, results: hits.map(([a, hit, extra]) => ({ tokenUuid: `Token.${a.uuid}`, hit, ...extra })) } } } });
const damage = (total, type = "slashing", more = {}) => ({ id: "dmg", timestamp: 100, speaker: {}, rolls: [{ total }], flags: { trpg: { roll: { type: "damage", itemId: "sword" }, damageParts: [{ type, total }], ...more } } });
const hp = (a) => a.system.attributes.hp.value, npc = (o = {}) => viva({}, { hp: 10, max: 10, player: false, ...o });

test("restore copies never push out the update backup", async () => {
	const p = { docs: [], sets: [], addSet: async (name, flags) => { const s = { id: `s${++n}`, name, flags }; p.sets.push(s); return s; }, add: async (l, set) => l.forEach((d) => p.docs.push({ ...d, set })), dropSet: async (id) => { p.sets = p.sets.filter((s) => s.id !== id); p.docs = p.docs.filter((d) => d.set !== id); } };
	const sheet = (id) => ({ id, toObject: () => ({ _id: id, name: id, flags: {} }) }), all = [..."ABCDEF"].map(sheet);
	await C.saveCopies(all, { pack: p, reason: "update", now: 1 }); const first = p.sets[0].id;
	for (let i = 0; i < 6; i++) await C.saveCopies([all[i]], { pack: p, reason: "restore", now: 10 + i });
	assert.ok(p.sets.some((s) => s.id === first)); assert.equal(p.docs.filter((d) => d.set === first).length, 6); assert.equal(p.sets.length, 6, "restore copies keep their own limit");
});
test("an attack that misses every marked target damages nobody; a single marked target is still the clicker's call", async () => {
	const a = npc(), b = npc(); game.messages.contents = [attack("x", [[a, false], [b, false]], 1)];
	await T.applyDamageMessage(damage(6), 1, { tokens: [token(a), token(b)] }); assert.deepEqual([hp(a), hp(b)], [10, 10]);
	await T.applyDamageMessage(damage(6), 1, { tokens: [token(a)] }); assert.equal(hp(a), 4);
});
test("a nonlethal knockout leaves the target unconscious and not bleeding", async () => {
	const a = viva({}, { hp: 3, max: 10 }), calls = [], old = a.applyDamage; a.applyDamage = (d, m, o) => { calls.push(o); return old(d, m); }; game.messages.contents = [attack("x", [[a, true, { soft: true }]], 1)];
	await T.applyDamageMessage(damage(20), 1, { tokens: [token(a)] }); assert.equal(calls.at(-1)?.nonlethal, true); a.system.attributes.hp.state = "inconsciente";
	await D.syncVitals(a, 3, { nonlethal: true }); assert.deepEqual([a.statuses.has("inconsciente"), a.statuses.has("sangrando")], [true, false]);
	const lethal = viva({}, { hp: -2, max: 10 }); lethal.system.attributes.hp.state = "inconsciente"; await D.syncVitals(lethal, 3); assert.ok(lethal.statuses.has("sangrando"));
	const seen = []; globalThis.Hooks.call ??= () => true; await Actor5e.prototype._applyDamage.call({ system: { attributes: { hp: { value: 3, max: 10, temp: 0 } } }, update: async (u, o) => seen.push(o) }, 5, 1, { nonlethal: true }); assert.equal(seen[0]?.trpgNonlethal, true, "the context reaches the HP update");
});
test("damage follows the attack made from the same card", async () => {
	const a = npc(), b = npc(); game.messages.contents = [attack("x", [[a, true], [b, false]], 1, { cardId: "A" }), attack("y", [[a, false], [b, true]], 2, { cardId: "B" })];
	await T.applyDamageMessage(damage(6, "slashing", { cardId: "A" }), 1, { tokens: [token(a), token(b)] }); assert.deepEqual([hp(a), hp(b)], [4, 10]);
});
test("a protection pool absorbs only what it has left", async () => {
	const a = npc();
	await a.createEmbeddedDocuments("ActiveEffect", [{ name: "Proteção contra Energia", flags: { trpg: { pool: 1, magic: { name: "Proteção contra Energia" }, fx: [{ target: "imm.fire", value: 1 }] } } }]);
	await T.applyDamageMessage(damage(8, "fire"), 1, { tokens: [token(a)] }); assert.equal(hp(a), 3); assert.equal(a.effects.length, 0);
});
test("a refund from an older preparation gives nothing back", async () => {
	const s = { uuid: "Item.s", isOwner: true, spellCostPM: 1, flags: { trpg: { preparedCount: 1, preparedCosts: [1], prepCycle: 1 } }, update: async (u) => { for (const [k, v] of Object.entries(u)) s.flags.trpg[k.split(".").at(-1)] = v; } }; docs.set(s.uuid, s);
	const spent = U.spentOf(s, { "flags.trpg.preparedCount": 0, "flags.trpg.preparedCosts": [] }), card = () => { const m = { id: "c", flags: { trpg: { spent } }, setFlag: async (_s, k, v) => { m.flags.trpg[k] = v; } }; return m; };
	Object.assign(s.flags.trpg, { preparedCount: 1, preparedCosts: [1], prepCycle: 2 }); await U.undoSpent(card()); assert.deepEqual([s.flags.trpg.preparedCount, s.flags.trpg.preparedCosts], [1, [1]]);
	Object.assign(s.flags.trpg, { preparedCount: 0, preparedCosts: [], prepCycle: 1 }); await U.undoSpent(card()); assert.deepEqual([s.flags.trpg.preparedCount, s.flags.trpg.preparedCosts], [1, [1]]);
});
test("entering combat keeps the time an effect already ran", async () => {
	const a = npc(), make = async (rounds) => (await a.createEmbeddedDocuments("ActiveEffect", [{ name: "x", duration: { value: rounds, units: "rounds" }, start: { round: null, turn: null, combat: null, time: 0 }, flags: { trpg: {} } }]))[0], five = await make(5), three = await make(3);
	game.time.worldTime = 24; await E.tickConditions({ id: "k", started: true, round: 1, turn: 0, combatants: [{ actor: a }] }, { round: 1 }); assert.equal(five.duration.value, 1); assert.ok(!a.effects.includes(three), "already over");
});
test("the public damage card never carries an NPC's exact HP, and undo still works", async () => {
	const a = npc(); await T.applyDamageMessage(damage(6), 1, { tokens: [token(a)] }); const card = chat.at(-1), undo = card.flags.trpg.targetResults.undo; assert.ok(undo.every((e) => !("to" in e)), JSON.stringify(undo));
	await U.undoDamage(card); assert.equal(hp(a), 10);
});
