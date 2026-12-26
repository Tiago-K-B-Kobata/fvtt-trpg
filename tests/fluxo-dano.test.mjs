// Do ataque ao dano aplicado: quem o ataque errou não sofre, golpe não letal não mata, desfazer tarde não passa do máximo.
import test from "node:test";
import assert from "node:assert/strict";
import { chat, mesa, token, viva } from "./helpers/viva.mjs";
mesa(); globalThis.canvas = { tokens: { controlled: [], placeables: [] } }; globalThis.CONST ??= { ACTIVE_EFFECT_SHOW_ICON: { ALWAYS: 2 } }; Hooks.call = () => true;
const { applyDamageMessage } = await import("../module/target-results.js"), { undoDamage } = await import("../module/desfazer.js");
const real = (o) => { const a = viva({}, { hp: 20, max: 20, ...o }); delete a.applyDamage; return a; };
const attack = (results) => { game.messages.contents = [{ timestamp: 1, flags: { trpg: { targetResults: { type: "attack", itemId: "w", results } } } }]; };
const hit = async (total, on, speaker = {}) => { const n = chat.length; game.user.targets = new Set(on.map(token)); await applyDamageMessage({ id: "d", timestamp: 2, rolls: [{ total, options: {} }], speaker, flags: { trpg: { roll: { type: "damage", itemId: "w" }, damageParts: [{ type: "slashing", total }], attackInfo: { fromWeapon: true } } } }); return chat.slice(n).find((c) => c.flags?.trpg?.targetResults?.undo); };
const pv = (a) => a.system.attributes.hp.value, uuid = (a) => token(a).document.uuid;

test("dois alvos: o errado não sofre; sozinho, vale quem clicou", async () => {
	const a = real({ name: "A" }), b = real({ name: "B" }); attack([{ tokenUuid: uuid(a), hit: true }, { tokenUuid: uuid(b), hit: false }]);
	await hit(8, [a, b]); assert.deepEqual([pv(a), pv(b)], [12, 20]); await hit(8, [b]); assert.equal(pv(b), 12);
});
test("não letal: 2 PV levando 12 cai, mas não morre; letal mata", async () => {
	const a = real({ hp: 2 }), b = real({ hp: 2 }); attack([{ tokenUuid: uuid(a), hit: true, soft: true }, { tokenUuid: uuid(b), hit: true }]);
	await hit(12, [a, b]); assert.deepEqual([pv(a), a.system.attributes.hp.state, pv(b), b.system.attributes.hp.state], [-9, "negativo", -10, "morto"]);
});
test("levou 5, curou 5, desfez o golpe: continua no máximo", async () => {
	const a = real({ hp: 20 }); attack([]); const m = await hit(5, [a]); assert.equal(pv(a), 15); await a.applyDamage(5, -1); assert.equal(pv(a), 20); m.author = game.user; await undoDamage(m); assert.equal(pv(a), 20);
});
test("dois goblins com a mesma espada copiada: o erro de um não apaga o acerto do outro", async () => {
	const a = real({ name: "A" }), b = real({ name: "B" }), card = (token, results, timestamp) => ({ timestamp, speaker: { actor: "g", token }, flags: { trpg: { targetResults: { type: "attack", itemId: "w", results } } } });
	game.messages.contents = [card("g1", [{ tokenUuid: uuid(a), hit: true }, { tokenUuid: uuid(b), hit: true }], 1), card("g2", [{ tokenUuid: uuid(a), hit: false }, { tokenUuid: uuid(b), hit: true }], 1.5)];
	await hit(6, [a, b], { actor: "g", token: "g1" }); assert.deepEqual([pv(a), pv(b)], [14, 14]); await hit(6, [a, b], { actor: "g", token: "g2" }); assert.deepEqual([pv(a), pv(b)], [14, 8]);
});
