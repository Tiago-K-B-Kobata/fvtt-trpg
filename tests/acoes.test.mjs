// Ações do turno, preparar e atrasar, desempate e iniciativa em grupo (Básico p. 224–227).
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, settings } from "./helpers/fake-foundry.mjs";

const gm = { id: "gm", isGM: true, isSelf: true };
const chat = [], sent = [];
Object.assign(game, { user: { ...gm, targets: new Set() }, users: Object.assign([gm, { id: "p", isGM: false }], { activeGM: gm }), socket: { emit: (_c, m) => sent.push(m) }, combats: { get: (id) => (game.combat?.id === id ? game.combat : null) } });
foundry.utils.escapeHTML = (s) => s;
foundry.documents.ChatMessage.create = async (d) => (chat.push(d), d);
let dice = [];
foundry.dice.Roll = class { constructor(f) { this.formula = f; } async evaluate() { this.total = dice.shift(); return this; } async toMessage(d) { chat.push(d); } };
const { actionCost, spend, turnView, spendTurn, setWait, actNow, reorderInitiative, groupInitiative, compareCombatants } = await import("../module/acoes.js");
const { isNewTurn } = await import("../module/combat-rules.js");

/** Combate de mentira com ordem de verdade: reordena por iniciativa ao gravar. */
function fight(...list) {
	const c = { id: "c1", started: true, round: 1, turn: 0, log: [] };
	c.combatants = list.map(([name, initiative, extra = {}]) => {
		const actor = extra.actor ?? makeActor({ statuses: extra.statuses ?? [] });
		Object.assign(actor, { name, uuid: `Actor.${name}`, isOwner: true, hasPlayerOwner: !extra.npc });
		const cb = { id: name, name, initiative, actor, isNPC: Boolean(extra.npc), hidden: Boolean(extra.hidden), isOwner: true, flags: { trpg: {} } };
		cb.getFlag = (_s, k) => cb.flags.trpg[k];
		cb.update = async (u) => { for (const [k, v] of Object.entries(u)) if (k.startsWith("flags.trpg.")) cb.flags.trpg[k.slice(11)] = v; else cb[k] = v; };
		return cb;
	});
	c.combatants.get = (id) => c.combatants.find((x) => x.id === id);
	Object.defineProperty(c, "turns", { get: () => [...c.combatants].sort(compareCombatants) });
	Object.defineProperty(c, "combatant", { get: () => c.turns[c.turn] });
	c.update = async (u, o) => { Object.assign(c, u); c.log.push([u, o]); };
	c.updateEmbeddedDocuments = async (_t, l, o) => { c.log.push([l, o]); for (const { _id, ...u } of l) await c.combatants.get(_id).update(u); };
	c.nextTurn = async () => { c.turn++; if (c.turn >= c.combatants.length) { c.turn = 0; c.round++; } };
	game.combat = c;
	return c;
}
const order = (c) => c.turns.map((x) => x.id).join(" ");

test("cada tipo de ação do item vira o gasto certo", () => {
	assert.deepEqual(["action", "bonus", "full", "free", "reaction", "minute", "", undefined].map(actionCost), ["std", "move", "full", "", "", "full", "", ""]);
});
test("duas ações de movimento gastam a padrão; completa gasta as duas; o que não cabe avisa", () => {
	const free = { std: false, move: false };
	assert.deepEqual(spend(free, "std"), { std: true, move: false, over: false });
	assert.deepEqual(spend({ std: false, move: true }, "move"), { std: true, move: true, over: false });
	assert.deepEqual(spend({ std: true, move: false }, "std"), { std: true, move: false, over: true }, "não dá para trocar movimento por padrão");
	assert.deepEqual(spend({ std: false, move: true }, "full"), { std: true, move: true, over: true });
	assert.deepEqual(spend(free, "full"), { std: true, move: true, over: false });
	assert.deepEqual(spend(free, "std", { one: true }), { std: true, move: true, over: false }, "lento e enjoado: só uma das duas");
});
test("a barra diz de quem é a vez, quantos faltam e o que ainda dá para fazer", async () => {
	const c = fight(["Ana", 20], ["Goblin", 15, { npc: true }], ["Sombra", 12, { npc: true, hidden: true }], ["Bia", 10]);
	const at = (n) => turnView(c.combatants.get(n).actor, c);
	assert.deepEqual([at("Ana").mine, at("Ana").std, at("Ana").move], [true, false, false]);
	assert.deepEqual([at("Bia").mine, at("Bia").ahead, at("Bia").now], [false, 3, "Ana"]);
	await spendTurn(c.combatants.get("Ana").actor, "std");
	assert.deepEqual([at("Ana").std, at("Ana").move], [true, false]);
	await c.nextTurn();
	assert.equal(at("Ana").std, true);
	assert.deepEqual([at("Ana").ahead, at("Bia").now], [3, "Goblin"], "quem já agiu espera a rodada seguinte");
	await c.nextTurn();
	game.user.isGM = false;
	assert.equal(at("Bia").now, "outra criatura", "inimigo escondido não aparece pelo nome");
	game.user.isGM = true;
	await c.nextTurn(); await c.nextTurn();
	assert.deepEqual([c.round, at("Ana").std], [2, false], "turno novo, ações novas");
	assert.equal(turnView(makeActor(), c), null, "fora do combate não tem barra");
	assert.equal(turnView(c.combatants[0].actor, { ...c, started: false }), null);
});
test("fora da minha vez (ataque de oportunidade) não gasta; desligado no ajuste, também não", async () => {
	const c = fight(["Ana", 20], ["Bia", 10]);
	await spendTurn(c.combatants.get("Bia").actor, "std");
	assert.equal(turnView(c.combatants.get("Bia").actor, c).std, false);
	settings.set("trpg.trackActions", false);
	await spendTurn(c.combatants.get("Ana").actor, "std");
	assert.equal(turnView(c.combatants.get("Ana").actor, c), null);
	settings.delete("trpg.trackActions");
});
test("condições: pasmo não age; lento só uma ação", () => {
	const c = fight(["Ana", 20, { statuses: ["pasmo"] }], ["Bia", 10, { statuses: ["lento"] }]);
	assert.match(turnView(c.combatants[0].actor, c).blocked, /Pasmo/);
	assert.match(turnView(c.combatants[1].actor, c).one, /Lento/);
});
test("atrasar: passa a vez e entra logo depois de quem está agindo; a vez de quem age não muda", async () => {
	const c = fight(["Ana", 20], ["Goblin", 15, { npc: true }], ["Bia", 10]);
	const ana = c.combatants.get("Ana").actor;
	await setWait(ana, "delay");
	assert.deepEqual([c.combatant.id, turnView(ana, c).wait.kind], ["Goblin", "delay"]);
	await actNow(ana);
	assert.equal(order(c), "Goblin Ana Bia");
	assert.equal(c.combatant.id, "Goblin");
	assert.equal(turnView(ana, c).wait, null);
	await c.nextTurn();
	assert.deepEqual([c.combatant.id, turnView(ana, c).std], ["Ana", false]);
});
test("atrasou e a rodada virou: volta a agir normalmente na vez antiga, sem espera pendurada", async () => {
	const c = fight(["Ana", 20], ["Bia", 10]);
	const ana = c.combatants.get("Ana").actor;
	await setWait(ana, "delay"); await c.nextTurn();
	assert.deepEqual([c.round, c.combatant.id, turnView(ana, c).wait], [2, "Ana", null]);
});
test("preparar: gasta a ação padrão; agir entra ANTES de quem está agindo, mesmo na rodada seguinte", async () => {
	const c = fight(["Ana", 20], ["Goblin", 15, { npc: true }], ["Bia", 10]);
	const bia = c.combatants.get("Bia").actor;
	c.turn = 2;
	await setWait(bia, "ready", "atirar em quem abrir a porta");
	assert.deepEqual([c.combatant.id, turnView(bia, c).std, turnView(bia, c).wait.text], ["Bia", true, "atirar em quem abrir a porta"], "ainda pode se mover");
	await c.nextTurn(); await c.nextTurn();
	assert.equal(c.combatant.id, "Goblin");
	chat.length = 0;
	await actNow(bia);
	assert.equal(order(c), "Ana Bia Goblin");
	assert.equal(c.combatant.id, "Goblin");
	assert.match(chat[0].content, /atirar em quem abrir a porta/);
});
test("espera vencida não volta depois do próximo turno; condição acompanha a pessoa quando a ordem muda", async () => {
	const c = fight(["Ana", 20], ["Bia", 15], ["Orc", 10, { npc: true }]);
	const ana = c.combatants.get("Ana").actor, orc = c.combatants.get("Orc").actor;
	await setWait(ana, "ready", "x");
	for (let i = 0; i < 4; i++) await c.nextTurn();
	assert.deepEqual([c.round, c.combatant.id, turnView(ana, c).wait], [2, "Bia", null]);
	const fx = { duration: { units: "rounds", value: 2 }, start: { round: 2, turn: 1, combat: "c1" }, update: async (u) => { fx.start.turn = u["start.turn"]; } };
	orc.effects = [fx];
	await setWait(ana, "delay"); // ordem: Bia age, Ana entra depois
	c.turn = 1;
	await reorderInitiative(c, "Ana", "after");
	assert.deepEqual([order(c), c.combatant.id, fx.start.turn], ["Bia Ana Orc", "Bia", 0]);
});
test("iniciativas coladas ou iguais: a nova cabe entre as duas", async () => {
	const c = fight(["X", 15], ["Y", 14.995], ["Me", 20]);
	c.turn = 1;
	await reorderInitiative(c, "Me", "after");
	assert.equal(order(c), "X Me Y"); assert.equal(c.combatant.id, "X");
});
test("mudar a ordem não conta como turno novo (veneno e cura não repetem) e o próximo turno conta", async () => {
	const seen = new Map([["c1", [1, 1]]]);
	const c = { id: "c1", started: true, round: 1, turn: 2 };
	assert.equal(isNewTurn(seen, c, { turn: 2 }, { trpgReorder: { from: 1 } }), false);
	assert.equal(isNewTurn(seen, { ...c, turn: 3 }, { turn: 3 }), true);
	const back = new Map([["c1", [1, 2]]]);
	assert.equal(isNewTurn(back, { ...c, turn: 1 }, { turn: 1 }, { trpgReorder: { from: 2 } }), false);
	assert.equal(isNewTurn(back, { ...c, turn: 2 }, { turn: 2 }), true, "a ordem encurtou: a vez seguinte não some");
});
test("jogador pede a troca ao mestre; o mestre só atende quem está esperando", async () => {
	const { onReorderSocket } = await import("../module/acoes.js");
	const c = fight(["Ana", 20], ["Goblin", 15], ["Bia", 10]);
	const ana = c.combatants.get("Ana").actor;
	await setWait(ana, "delay");
	game.user.isGM = false; sent.length = 0;
	await actNow(ana);
	assert.equal(sent[0].type, "reorder"); assert.equal(order(c), "Ana Goblin Bia");
	game.user.isGM = true;
	await onReorderSocket({ ...sent[0], combatantId: "Bia" });
	assert.equal(order(c), "Ana Goblin Bia");
	await onReorderSocket(sent[0]);
	assert.equal(order(c), "Goblin Ana Bia");
});
test("empate: maior bônus de Iniciativa, depois maior Destreza (p. 224)", () => {
	const cb = (id, total, dex) => ({ id, initiative: 15, actor: { system: { skills: { init: { total } }, abilities: { dex: { mod: dex } } } } });
	assert.deepEqual([cb("a", 3, 4), cb("b", 5, 1), cb("c", 3, 5)].sort(compareCombatants).map((x) => x.id), ["b", "c", "a"]);
	assert.ok(compareCombatants({ id: "x", initiative: null }, { id: "y", initiative: 1 }) > 0);
});
test("iniciativa em grupo: um dado só, com o menor bônus entre os inimigos", async () => {
	const c = fight(["Ana", 20], ["Orc", null, { npc: true }], ["Lobo", null, { npc: true }]);
	c.combatants.get("Orc").actor.system.skills.init.total = 1; c.combatants.get("Lobo").actor.system.skills.init.total = 6;
	dice = [12];
	await groupInitiative(c, ["Orc", "Lobo"]);
	assert.deepEqual([c.combatants.get("Orc").initiative, c.combatants.get("Lobo").initiative], [13, 13]);
	assert.equal(dice.length, 0);
});
test("mudar a ordem não vence condição antes da hora: ela espera a vez de quem começou", async () => {
	const { tickConditions } = await import("../module/condition-effects.js");
	const c = fight(["Ana", 20], ["Bia", 15], ["Caio", 10]);
	for (const x of c.combatants) x.actor.effects = [];
	const put = (who, turn) => { const fx = { uuid: who, name: "Abalado", duration: { units: "rounds", value: 1 }, start: { round: 1, turn, combat: "c1" }, update: async (u) => { fx.start.turn = u["start.turn"]; }, delete: async () => { c.combatants.get(who).actor.effects = []; } }; c.combatants.get(who).actor.effects = [fx]; return fx; };
	const base = c.update; c.update = async (u, o) => { await base(u, o); await tickConditions(c, u, o); };
	const fx = put("Ana", 1);
	Object.assign(c, { round: 2, turn: 0 });
	await reorderInitiative(c, "Caio", "before");
	assert.deepEqual([order(c), c.combatant.id, fx.start.turn, c.combatants.get("Ana").actor.effects.length], ["Caio Ana Bia", "Ana", 2, 1]);
	await c.update({ turn: 2 }, {});
	assert.equal(c.combatants.get("Ana").actor.effects.length, 0, "vence na vez da Bia");
	// Iniciativa em grupo com o combate andando: vários mudam de lugar de uma vez
	const d = fight(["Orc", 20, { npc: true }], ["Ana", 15], ["Lobo", 12, { npc: true }], ["Bia", 10]);
	for (const x of d.combatants) x.actor.effects = [];
	const up = d.update; d.update = async (u, o) => { await up(u, o); await tickConditions(d, u, o); };
	const mark = { name: "Abalado", uuid: "k", duration: { units: "rounds", value: 1 }, start: { round: 1, turn: 3, combat: "c1" }, update: async (u) => { mark.start.turn = u["start.turn"]; }, delete: async () => { throw new Error("venceu cedo"); } };
	d.combatants.get("Ana").actor.effects = [mark];
	Object.assign(d, { round: 2, turn: 1 }); dice = [1];
	await groupInitiative(d, ["Orc", "Lobo"]);
	assert.equal(d.combatant.id, "Ana"); assert.equal(d.turns[mark.start.turn].id, "Bia");
});
