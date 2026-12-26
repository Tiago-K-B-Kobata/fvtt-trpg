// O que o grupo sabe das criaturas: só sai o que o mestre marcou; teste de Conhecimento do livro; pista falsa.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { settings } from "./helpers/fake-foundry.mjs";
import { chat, mesa } from "./helpers/viva.mjs";
const K = await import("../module/conhecimento.js"), { withModel } = await import("../module/modelos.js");
const list = ["basico-criaturas", "bestiario-2"].flatMap((f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8")).creatures).filter((c) => !c.hidden), by = (id) => list.find((c) => c.id === id);
mesa(); foundry.utils.escapeHTML ??= (t) => String(t).replace(/</g, "&lt;"); foundry.applications ??= {}; foundry.applications.api ??= {}; foundry.applications.api.ApplicationV2 ??= class {};
const App = await import("../module/apps/conhecimento.js");
test("só o marcado entra no que é público, em todas as criaturas", () => {
	const leak = []; for (const c of list) { const facts = K.factsOf(c); if (/undefined|NaN|null|\[object/.test(JSON.stringify(facts))) leak.push(`${c.name}: texto`); if (new Set(facts.map((f) => f.id)).size !== facts.length) leak.push(`${c.name}: repetido`); const out = JSON.stringify(K.learn({}, c, ["hp"])); if (out.includes(c.name) || /CA \d/.test(out) || Object.keys(Object.values(JSON.parse(out))[0].facts).join() !== "hp") leak.push(c.name); }
	assert.deepEqual(leak, []);
});
test("marcar soma, desmarcar esquece, sem nada sai do livro; variação é outra espécie", () => {
	const ogre = by("ogro"); let k = K.learn({}, ogre, ["name", "ac", "hp"], { look: " Fede a carniça. " }); const key = K.keyOf(ogre); assert.deepEqual([k[key].name, Object.keys(k[key].facts), k[key].look], ["Ogro", ["ac", "hp"], "Fede a carniça."]);
	k = K.learn(k, by("troll"), ["name"]); k = K.learn(k, ogre, ["ac"]); assert.deepEqual([k[key].name, Object.keys(k[key].facts), Object.keys(k).length], ["Criatura desconhecida", ["ac"], 2]); assert.equal(Object.keys(K.learn(k, ogre, [])).length, 1);
	assert.notEqual(K.keyOf(withModel(ogre, "vampiro")), key); assert.equal(K.keyOf({ ...ogre, id: "ogro~forte~mago3-7" }), K.keyOf({ ...ogre, id: "ogro~forte~mago3-9" }));
});
test("teste do livro: CD 10 + nível; falha por 5 engana; pista falsa nunca é verdade", () => {
	assert.deepEqual([14, 13, 10, 9].map((t) => K.identify(t, 4).result), ["ok", "fail", "fail", "wrong"]); assert.equal(K.identify(0, 4).dc, 14);
	for (const c of list) for (const r of [0, 0.3, 0.7, 0.99]) { const t = K.falseClue(c, () => r), m = /dizem que (?:o|a) (\S+) é a fraqueza/.exec(t); if (m) assert.ok(!String(c.weak ?? "").includes(m[1]), `${c.name}: ${t}`); }
});
const gm = { id: "gm", isGM: true, isSelf: true, name: "Mestre" }, ogro = { uuid: "Actor.o", name: "Ogro", hasPlayerOwner: false, system: { details: { level: 4 } } };
beforeEach(() => { chat.length = 0; settings.set("trpg.knownCreatures", {}); game.user = gm; game.users = Object.assign([gm, { id: "ana", isGM: false }], { activeGM: gm }); });
const roll = (total, more = {}) => ({ flags: { trpg: { roll: { type: "skill", skillId: "conNat" } } }, author: { id: "ana", name: "Ana", isGM: false, targets: new Set([{ actor: ogro }]) }, rolls: [{ total }], ...more });
test("rolou Conhecimento com alvo: só o mestre é avisado, com o atalho certo", async () => {
	for (const [t, re] of [[18, /passou/], [11, /falhou/], [5, /errou feio/]]) { chat.length = 0; await App.onKnowledgeRoll(roll(t)); assert.equal(chat.length, 1); assert.deepEqual(chat[0].whisper, ["gm"]); assert.match(chat[0].content, re); assert.equal(chat[0].content.includes("<button"), t !== 11); }
	chat.length = 0; const a = roll(18); a.flags.trpg.roll.skillId = "fur"; await App.onKnowledgeRoll(a); const b = roll(18); b.author.targets = new Set(); await App.onKnowledgeRoll(b); const c = roll(18); c.author.targets = new Set([{ actor: { ...ogro, hasPlayerOwner: true } }]); await App.onKnowledgeRoll(c); const d = roll(18); d.author.isGM = true; await App.onKnowledgeRoll(d); assert.equal(chat.length, 0);
	game.users.activeGM = { isSelf: false }; await App.onKnowledgeRoll(roll(18)); assert.equal(chat.length, 0, "só um mestre responde");
});
test("criatura sem nível anotado usa o ND, não 0", async () => {
	const made = { ...ogro, system: { details: { cr: 6 } } }, m = roll(18); m.author.targets = new Set([{ actor: made }]); await App.onKnowledgeRoll(m); assert.match(chat.at(-1).content, /CD 16/);
});
