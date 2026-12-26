// Liga o sistema inteiro como o Foundry: importa trpg.js, dispara init → i18nInit → setup → ready e depois cada gancho.
import test from "node:test";
import assert from "node:assert/strict";
import { hooks, reg, val, errors, sheets, words, fire, node, Collection, user, T } from "./helpers/mundo.mjs";
import { makeActor } from "./helpers/fake-foundry.mjs";

test("o sistema liga do começo ao fim sem erro", async () => {
	await import("../trpg.js");
	for (const h of ["init", "i18nInit", "setup", "ready"]) await fire(h);
	await new Promise((r) => setTimeout(r, 200));
	assert.deepEqual(errors, []); assert.ok(sheets.length >= 3); assert.ok(reg.size > 20, `${reg.size} ajustes`); assert.equal(CONFIG.TRPG, T);
	assert.ok(CONFIG.statusEffects.find((s) => s.id === "abalado")); assert.equal(CONFIG.time.roundTime, 6);
	const raw = JSON.stringify(CONFIG.TRPG).match(/"TRPG\.[\w.]+"/g) ?? []; assert.deepEqual([...new Set(raw)].map((k) => k.slice(1, -1)).filter((k) => !words[k] && k !== "TRPG.items"), [], "rótulo sem texto em português");
});
test("cada gancho aguenta um disparo comum: mestre, jogador com mestre e jogador sozinho, com e sem combate", async () => {
	errors.length = 0; val.set("trpg.autoDiary", true);
	const a = Object.assign(makeActor({ level: 5 }), { uuid: "Actor.a", id: "a", name: "Valen", isOwner: true, hasPlayerOwner: true, effects: [], getActiveTokens: () => [], update: async () => {}, createEmbeddedDocuments: async () => [], testUserPermission: () => true }); game.actors.set("a", a);
	const fx = { uuid: "e", id: "e", name: "Efeito", parent: a, statuses: new Set(["abalado"]), flags: {}, duration: {}, start: {}, delete: async () => {}, update: async () => {} }, item = a.items[0];
	const cb = { id: "c1", actor: a, actorId: "a", token: null, name: "Valen", update: async () => {}, getFlag: () => null, flags: {} }, combat = { id: "k", started: true, round: 2, turn: 0, combatant: cb, combatants: new Collection([["c1", cb]]), turns: [cb], flags: {}, getFlag: () => null, update: async () => {}, setFlag: async () => {} };
	const args = { updateCombat: [combat, { round: 2, turn: 0 }, { direction: 1 }, "gm"], deleteCombat: [combat, {}, "gm"], createCombatant: [cb, {}, "gm"], updateCombatant: [cb, {}, {}, "gm"], deleteCombatant: [cb, {}, "gm"], updateWorldTime: [600, 600, {}, "gm"], updateActor: [a, { system: { attributes: { hp: { value: 0 } } } }, {}, "gm"], createActor: [a, {}, "gm"], deleteActor: [a, {}, "gm"], preUpdateActor: [a, { system: {} }, {}, "gm"], createItem: [item, {}, "gm"], updateItem: [item, { system: { quantity: 2 } }, {}, "gm"], preUpdateItem: [item, { system: { quantity: 2 } }, {}, "gm"], deleteItem: [item, {}, "gm"], createActiveEffect: [fx, {}, "gm"], deleteActiveEffect: [fx, {}, "gm"], restCompleted: [a, { longRest: true, newDay: true }], createChatMessage: [{ flags: {}, rolls: [], speaker: {}, author: user }, {}, "gm"], updateToken: [{ id: "t", actor: a, parent: null, x: 0, y: 0 }, { x: 1 }, {}, "gm"], canvasReady: [canvas], hotbarDrop: [{}, { type: "Nada" }, 1], dropCanvasData: [canvas, { type: "Nada" }], getChatMessageContextOptions: [{}, []], trpgJourney: [{}] };
	const page = node(); const skip = new Set(["init", "i18nInit", "setup", "ready"]);
	const player = { id: "p", isGM: false, isSelf: false, active: true, targets: new Set(), can: () => false, name: "Jogador" };
	for (const [me, gm] of [[user, user], [player, { ...user, isSelf: false }], [player, null]]) for (const c of [null, combat]) { game.user = me; game.users.activeGM = gm; game.combat = c; game.combats.clear(); if (c) game.combats.set("k", c); for (const h of Object.keys(hooks)) if (!skip.has(h)) await fire(h, ...(args[h] ?? [{ flags: {}, rolls: [], speaker: {}, actor: a, author: user }, page, {}])); }
	await new Promise((r) => setTimeout(r, 200));
	assert.deepEqual([...new Set(errors)], []);
});
