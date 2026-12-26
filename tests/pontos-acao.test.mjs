// Pontos de ação (Básico p. 124–125).
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor } from "./helpers/fake-foundry.mjs";
const made = [], sent = [];
let faces = [];
const gm = { id: "gm", isGM: true, isSelf: false };
Object.assign(game, { user: { id: "p", isGM: false, targets: new Set() }, users: Object.assign([gm, { id: "p", isGM: false }], { activeGM: gm }), socket: { emit: (_c, m) => sent.push(m) }, messages: { contents: [], get: (id) => game.messages.contents.find((m) => m.id === id) }, combat: null });
foundry.utils.escapeHTML = (s) => s;
foundry.applications.handlebars = { renderTemplate: async (_t, x) => JSON.stringify(x) };
foundry.documents.ChatMessage = { getSpeaker: () => ({}), create: async (x) => (made.push(x), x) };
foundry.dice.Roll = class { constructor(f) { this.formula = f; } async evaluate() { this.total = faces.shift() ?? 3; this.dice = []; return this; } };
const A = await import("../module/pontos-acao.js");
const T = await import("../module/target-results.js");
let n = 0;
const pc = (level = 5, flags = {}) => {
	const a = Object.assign(makeActor({ level, flags, classes: [{ levels: level, bab: "high" }] }), { id: "eu", name: "Ana", uuid: "Actor.eu", isOwner: true, hasPlayerOwner: true, img: "", effects: [] });
	a.update = async (u) => { for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(a, k, v); };
	a.createEmbeddedDocuments = async (_t, l) => l.map((e) => { const x = { ...e, id: `e${++n}`, uuid: `E.${n}` }; a.effects.push(x); return x; });
	return a;
};
foundry.utils.setProperty ??= (o, p, v) => { const k = p.split("."); const last = k.pop(); k.reduce((x, q) => (x[q] ??= {}), o)[last] = v; };
const d20 = (total, face, o = {}) => ({ id: `m${++n}`, timestamp: Date.now(), visible: true, speaker: { actor: "eu" }, rolls: [{ total, dice: [{ faces: 20, results: [{ result: face, active: true }] }] }], flavor: "Percepção", flags: {}, ...o });

test("dado e PV por nível, como na tabela da p. 125", () => {
	assert.deepEqual([1, 4, 5, 8, 9, 12, 13, 16, 17, 20].map((l) => A.pointDice(l).die), ["1d4", "1d4", "1d6", "1d6", "1d8", "1d8", "1d10", "1d10", "1d12", "1d12"]);
	assert.deepEqual([1, 5, 9, 13, 17].map((l) => A.pointDice(l).heal), ["1d8+1", "2d8+3", "3d8+5", "4d8+7", "5d8+9"]);
});

test("começa com 1; só personagem de jogador; ajuste desligado some", () => {
	assert.equal(A.pointsOf(pc()), 1);
	assert.equal(A.pointsOf(pc(5, { actionPoints: 3 })), 3);
	assert.equal(A.pointsOf(pc(5, { actionPoints: 0 })), 0);
	assert.equal(A.pointsOf(Object.assign(pc(), { type: "npc" })), null);
	game.settings.set?.("trpg", "actionPoints", false);
});

test("cada benefício uma vez por rodada; fora de combate, sem limite", () => {
	const a = pc(5, { actionPoints: 3 });
	game.combat = { started: true, id: "c", round: 2, turn: 0, combatant: { id: "k" }, turns: [], combatants: [] };
	a.flags.trpg.apRound = { combat: "c", round: 2, used: ["heal"] };
	assert.match(A.options(a).find((o) => o.id === "heal").why, /nesta rodada/);
	assert.equal(A.options(a).find((o) => o.id === "ac").why, "");
	game.combat.round = 3;
	assert.equal(A.options(a).find((o) => o.id === "heal").why, a.system.attributes.hp.value >= a.system.attributes.hp.max ? "Seus PV já estão cheios" : "");
	game.combat = null;
	assert.match(A.options(a).find((o) => o.id === "action").why, /combate/);
});

test("curar: soma sem passar do máximo, gasta 1 e dá para devolver", async () => {
	made.length = 0; faces = [9];
	const a = pc(5); a.system.attributes.hp.value = 10; a.system.attributes.hp.max = 15;
	await A.spendPoint(a, "heal");
	assert.deepEqual([a.system.attributes.hp.value, a.flags.trpg.actionPoints], [15, 0]);
	assert.match(made[0].content, /recupera <strong>5<\/strong>/);
	assert.deepEqual(made[0].flags.trpg.spent.map((s) => [s.path, s.delta]), [["flags.trpg.actionPoints", 1], ["system.attributes.hp.value", -5]]);
	assert.equal(await A.spendPoint(a, "heal"), false, "sem ponto não gasta");
});

test("CA: soma o dado até o começo do próximo turno dele, mesmo gasto na vez do inimigo", async () => {
	made.length = 0; faces = [4];
	const a = pc();
	const mine = { id: "k1", actor: a }, orc = { id: "k2", actor: {} };
	game.combat = { started: true, id: "c", round: 2, turn: 0, combatant: orc, turns: [orc, mine], combatants: [orc, mine] };
	await A.spendPoint(a, "ac");
	const fx = a.effects[0];
	assert.deepEqual(fx.flags.trpg.fx, [{ target: "ac", value: 4 }]);
	assert.deepEqual([fx.start.round, fx.start.turn, fx.duration.value], [1, 1, 1], "acaba quando chegar a vez dela, ainda nesta rodada");
	game.combat = null;
});

test("dado na última rolagem: soma no total e refaz o acerto com a CA que só o mestre tem", async () => {
	made.length = 0; sent.length = 0; faces = [4];
	const a = pc();
	const roll = d20(16, 9, { flavor: "Espada Longa" });
	const card = { id: "atk", timestamp: Date.now(), flags: { trpg: { targetResults: { type: "attack", itemId: "i", actorId: "eu", results: [{ tokenUuid: "T.orc", actorUuid: "Actor.orc", hit: false }] } } } };
	game.messages.contents = [roll, card];
	assert.equal(A.lastRoll(a).message.id, roll.id);
	await A.spendPoint(a, "die");
	assert.match(made[0].content, /16 \+ 4 = <strong>20<\/strong>/);
	assert.deepEqual(sent.map((s) => [s.type, s.attackId, s.bonus]), [["actionPoint", "atk", 4]]);
	assert.equal(A.lastRoll(a), null, "a mesma rolagem não recebe dois pontos");
	// Do lado do mestre: a CA está só no cartão dele
	made.length = 0;
	const secret = { id: "g", flags: { trpg: { targetResults: { type: "gm-attack", vs: [{ tokenUuid: "T.orc", name: "Orc", need: 19, total: 16, d20: 9 }], of: "atk" } } } };
	game.messages.contents = [roll, card, secret];
	await T.boostAttack({ attackId: "atk", bonus: 4 });
	const pub = JSON.parse(made[0].content);
	assert.equal(pub.rows[0].outcome, "Acertou");
	assert.doesNotMatch(made[0].content, /19/, "a CA não vaza");
	assert.equal(made[0].flags.trpg.targetResults.results[0].hit, true);
	made.length = 0;
	await T.boostAttack({ attackId: "atk", bonus: 2 });
	assert.equal(JSON.parse(made[0].content).rows[0].outcome, "Ainda errou");
	secret.flags.trpg.targetResults.vs[0].d20 = 1;
	made.length = 0; await T.boostAttack({ attackId: "atk", bonus: 10 });
	assert.equal(JSON.parse(made[0].content).rows[0].outcome, "Ainda errou", "1 natural continua errando");
});

test("dado na resistência contra magia: refaz o resultado; rolagem velha ou de outro não serve", async () => {
	made.length = 0; faces = [3];
	const a = pc();
	const save = { id: "s", timestamp: Date.now(), flags: { trpg: { targetResults: { type: "save", itemId: "i", actorId: "mago", cardId: "c", effect: "half", results: [{ tokenUuid: "T", actorUuid: "Actor.eu", success: false, total: 14, dc: 17, d20: 8, label: "Fortitude" }] } } } };
	game.messages.contents = [d20(5, 2, { speaker: { actor: "outro" } }), d20(5, 2, { timestamp: Date.now() - 3600e3 }), save];
	assert.equal(A.lastRoll(a).kind, "save");
	await A.spendPoint(a, "die");
	const card = made.find((m) => m.flags?.trpg?.targetResults);
	assert.deepEqual([card.flags.trpg.targetResults.cardId, card.flags.trpg.targetResults.results[0].success], ["c", true]);
	assert.equal(T.lastSaveFor("i", "Actor.eu", "c").success, false);
	game.messages.contents = [save, { id: "z", ...card }];
	assert.equal(T.lastSaveFor("i", "Actor.eu", "c").success, true, "o dano usa o resultado novo");
	game.messages.contents = [];
	assert.match(A.options(a).find((o) => o.id === "die").why, /rolagem/);
});

test("segundo teste contra efeito que continua: passou, o efeito sai", async () => {
	made.length = 0;
	const a = pc();
	const gone = [];
	a.effects = [{ id: "x", name: "Dominar Pessoa", delete: async () => gone.push("x"), flags: { trpg: { magic: { name: "Dominar Pessoa", dc: 15, save: "will" } } } }, { id: "y", name: "Bênção", flags: { trpg: { magic: { name: "Bênção", dc: 0 } } } }];
	assert.deepEqual(A.resistable(a).map((e) => e.name), ["Dominar Pessoa"]);
	a.rollAbilitySave = async (id) => ({ total: id === "will" ? 16 : 0, dice: [{ results: [{ result: 10, active: true }] }] });
	await A.spendPoint(a, "save", { effect: "x" });
	assert.deepEqual([gone, a.flags.trpg.actionPoints], [["x"], 0]);
	a.flags.trpg.actionPoints = 1;
	a.rollAbilitySave = async () => null;
	assert.equal(await A.spendPoint(a, "save", { effect: "x" }), false);
	assert.equal(a.flags.trpg.actionPoints, 1, "fechou a janela do teste: não gasta");
});

test("ação extra devolve a que já foi gasta; nova sessão põe todos em 1", async () => {
	const a = pc();
	const cb = { id: "k", actor: a, isOwner: true, uuid: "C.k", flags: { trpg: { turn: { round: 1, std: true, move: true } } }, update: async (u) => { cb.flags.trpg.turn = u["flags.trpg.turn"]; } };
	game.combat = { started: true, id: "c", round: 1, turn: 0, combatant: cb, turns: [cb], combatants: [cb] };
	assert.equal(A.options(a).find((o) => o.id === "action").why, "");
	await A.spendPoint(a, "action", { action: "std" });
	assert.deepEqual([cb.flags.trpg.turn.std, cb.flags.trpg.turn.move], [false, true]);
	game.combat = null;
	const list = [pc(5, { actionPoints: 0 }), pc(5, { actionPoints: 4 })];
	made.length = 0;
	await A.newSession(list);
	assert.deepEqual(list.map((x) => A.pointsOf(x)), [1, 1]);
	assert.equal(made.length, 1);
	await A.givePoint(list[0], 1); assert.equal(A.pointsOf(list[0]), 2);
	await A.givePoint(list[0], -5); assert.equal(A.pointsOf(list[0]), 0);
});
