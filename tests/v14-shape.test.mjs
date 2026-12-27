// Defeitos que só aparecem com o formato REAL do Foundry v14 (start.combat é documento; o autor vê o próprio sussurro).
import { test } from "node:test";
import assert from "node:assert/strict";

const sent = [];
const created = [];
const mkUsers = (list) => Object.assign([...list], { activeGM: list.find((u) => u.isGM && u.active) ?? null });
globalThis.CONFIG = { TRPG: {} };
globalThis.ui = { notifications: { warn() {}, info() {} } };
globalThis.game = {
	user: { id: "p1", isGM: false, targets: new Set() },
	users: mkUsers([{ id: "gm", isGM: true, active: true }, { id: "p1", isGM: false, active: true }]),
	settings: { get: () => "public" }, messages: { contents: [] },
	socket: { emit: (...a) => sent.push(a), on() {} },
};
globalThis.foundry = {
	utils: { escapeHTML: (s) => s },
	applications: { handlebars: { renderTemplate: async (_t, d) => JSON.stringify(d) } },
	documents: { ChatMessage: { create: async (d) => (created.push({ author: game.user.id, ...d }), d), getSpeaker: () => ({ alias: "x" }) } },
};
const C = await import("../module/combat-rules.js");
const T = await import("../module/target-results.js");
const E = await import("../module/condition-effects.js").catch(() => ({}));

/** Efeito como o v14 devolve: start.combat lido é o documento; em _source é o id. */
function effect({ rounds, combat = null, round = null, turn = null }) {
	const fx = { uuid: "fx" + Math.random(), name: "Atordoado", deleted: false, updates: [] };
	const load = (src) => {
		fx._source = src;
		fx.duration = { ...src.duration };
		fx.start = { ...src.start, combat: src.start.combat ? combats.get(src.start.combat) ?? null : null };
	};
	load({ duration: { value: rounds, units: "rounds", expired: false }, start: { combat: combat?.id ?? null, round, turn } });
	fx.update = async (d) => { fx.updates.push(d); load({ duration: { ...fx._source.duration, ...d.duration }, start: { ...fx._source.start, ...d.start } }); };
	fx.delete = async () => { fx.deleted = true; };
	return fx;
}
const combats = new Map();
function mkCombat(id, fxs, { round = 1, turn = 0, owner = true } = {}) {
	const actor = { uuid: "A." + id, name: "Alvo", hasPlayerOwner: owner, effects: fxs };
	const c = { id, started: true, round, turn, combatants: [{ actor }] };
	combats.set(id, c);
	return c;
}
const asGM = (fn) => async () => {
	const u = game.user;
	game.user = { id: "gm", isGM: true, targets: new Set() };
	game.users.activeGM.isSelf = true;
	created.length = 0; sent.length = 0;
	try { await fn(); } finally { game.user = u; game.users.activeGM.isSelf = false; created.length = 0; sent.length = 0; }
};

test("condição de 2 rodadas aplicada no combate termina 2 rodadas depois (e não reinicia)", asGM(async () => {
	const fxs = [];
	const c = mkCombat("c1", fxs);
	const fx = effect({ rounds: 2, combat: c, round: 1, turn: 0 });
	fxs.push(fx);
	c.round = 2; await E.tickConditions(c, { round: 2 });
	assert.equal(fx.updates.length, 0);
	assert.equal(fx.deleted, false);
	c.round = 3; await E.tickConditions(c, { round: 3 });
	assert.equal(fx.deleted, true);
	assert.equal(created.length, 1);
}));

test("condição aplicada fora do combate começa a contar no combate", asGM(async () => {
	const fx = effect({ rounds: 1 });
	const c = mkCombat("c2", [fx], { round: 1, turn: 1 });
	await E.tickConditions(c, { turn: 1 });
	assert.equal(fx._source.start.combat, "c2");
	assert.equal(fx.deleted, false);
	c.round = 2; await E.tickConditions(c, { round: 2 });
	assert.equal(fx.deleted, true);
}));

test("condição de combate apagado recomeça no combate atual, já não vencida", asGM(async () => {
	const fx = effect({ rounds: 3, combat: { id: "apagado" }, round: 9, turn: 0 });
	fx._source.duration.expired = true;
	const c = mkCombat("c3", [fx]);
	await E.tickConditions(c, { round: 1 });
	assert.equal(fx.deleted, false);
	assert.equal(fx._source.start.round, 1);
	assert.equal(fx._source.duration.expired, false);
}));

test("gravação da duração usa só os campos do v14", () => {
	const d = C.durationData(2, { started: true, round: 4, turn: 2, id: "c" });
	assert.deepEqual(Object.keys(d.duration).sort(), ["expired", "units", "value"]);
	assert.deepEqual(d.start, { round: 4, turn: 2, combat: "c" });
});

test("ler a duração não toca nos atalhos obsoletos do v14", () => {
	const duration = { value: 3, units: "rounds" };
	for (const k of ["rounds", "startRound", "startTurn", "combat", "start"]) Object.defineProperty(duration, k, { get() { throw new Error("obsoleto: " + k); } });
	const fx = { duration, start: { round: 1, turn: 0, combat: { id: "c" } } };
	assert.deepEqual(C.durationOf(fx), { rounds: 3, startRound: 1, startTurn: 0 });
	assert.equal(C.durationCombat(fx), "c");
});

test("duração infinita não conta rodadas", () => {
	assert.equal(C.durationOf({ duration: { value: Infinity, units: "rounds" }, start: null }).rounds, 0);
});

test("lista de condições funciona por posição e por id", () => {
	const list = E.statusEffectList([{ id: "dead", name: "Morto" }, { id: "outro" }], { abalado: { label: "Abalado" } }, {});
	assert.ok(Array.isArray(list));
	assert.deepEqual(list.map((s) => s.id), ["dead", "abalado"]);
	assert.equal(list.abalado, list[1]);
	assert.equal(list.dead.name, "Morto");
	assert.deepEqual(Object.keys(list), ["0", "1"]);
});

const tgt = (name, ac) => ({ name, actor: { uuid: name, img: "", system: { attributes: { ac: { value: ac } } } }, document: { uuid: "T." + name, texture: {} } });
const sword = { name: "Espada", id: "i", actor: {}, system: { actionType: "mwak" } };
const roll = (options = {}) => ({ total: 20, dice: [{ results: [{ result: 12, active: true }] }], options });

for (const mode of [undefined, "gm", "blind", "self"]) test(`jogador que ataca não recebe a CA (modo ${mode ?? "público"})`, async () => {
	created.length = 0; sent.length = 0;
	game.user.targets = new Set([tgt("Goblin", 17)]);
	await T.postAttackTargets(sword, roll({ messageMode: mode }), 20);
	assert.equal(created.length >= 1, mode !== "blind", "às cegas, quem publica o resultado é o mestre"); // o autor leria o próprio cartão
	assert.ok(!created.some((m) => m.author === "p1" && m.content.includes("CA 17")), "o autor do sussurro vê a CA");
	assert.equal(sent.length, { self: 0, blind: 2 }[mode] ?? 1, "só eu: nem o mestre recebe");
	if (sent.length) assert.equal(sent[0][0], "system.trpg");
});

test("o mestre ativo cria o cartão da CA recebido do jogador", asGM(async () => {
	await T.onSocket({ type: "gmCard", speaker: {}, data: { rows: [{ vsText: "contra CA 17" }] }, flags: {} });
	assert.equal(created.length, 1);
	assert.equal(created[0].author, "gm");
	assert.deepEqual(created[0].whisper, ["gm"]);
	await T.onSocket({ type: "outra coisa" });
	assert.equal(created.length, 1);
}));

test("mestre que não é o ativo não duplica o cartão", async () => {
	created.length = 0;
	await T.onSocket({ type: "gmCard", speaker: {}, data: { rows: [] }, flags: {} });
	assert.equal(created.length, 0);
});

test("sem mestre conectado, a CA não é enviada a ninguém", async () => {
	created.length = 0; sent.length = 0;
	const gm = game.users.activeGM;
	game.users.activeGM = null;
	game.user.targets = new Set([tgt("Goblin", 17)]);
	await T.postAttackTargets(sword, roll(), 20);
	game.users.activeGM = gm;
	assert.equal(sent.length, 0);
	assert.ok(!created.some((m) => m.content.includes("CA 17")));
});

test("palavra 'anula' fora do teste de resistência não anula o dano", () => {
	const f = C.saveEffectFromText;
	assert.equal(f("<p><strong>Teste de Resistência:</strong> Reflexos parcial<br><strong>Duração:</strong> instantânea</p><p>Um escudo anula a chama</p>"), "");
	assert.equal(f("<p>A magia anula ilusões e causa 3d6 de dano.</p>"), "");
	assert.equal(f("<p>Um teste de Reflexos reduz o dano à metade.</p>"), "half");
	assert.equal(f("<p><strong>Teste de Resistência:</strong> Vontade anula</p><p>metade do grupo</p>"), "negates");
});
