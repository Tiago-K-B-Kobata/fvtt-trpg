// Fluxo inteiro de um combate: cai com 0 PV, sangra, testa, estabiliza, é curado e acorda; cura acelerada por turno.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, settings } from "./helpers/fake-foundry.mjs";
import { rollBleeding, rollCoup, syncVitals, tickVitals } from "../module/defesas.js";
import { hpState } from "../module/rules.js";

const chat = [];
let die = 3;
const gm = { id: "gm", isGM: true, isSelf: true };
Object.assign(game, { user: { id: "gm", isGM: true, targets: new Set() }, users: Object.assign([gm, { id: "p", isGM: false }], { activeGM: gm }), combat: null });
foundry.utils.escapeHTML = (s) => s;
foundry.documents.ChatMessage.create = async (d) => (chat.push(d), d);
foundry.dice.Roll = class { async evaluate() { this.total = die; return this; } async toMessage(d) { chat.push(d); } };
CONFIG.statusEffects = []; CONFIG.ActiveEffect = {};
for (const [k, v] of Object.entries({ autoVitals: true, bleeding: undefined, fastHealing: true, fastHealingCap: false })) settings.set(`trpg.${k}`, v);

/** Herói com efeitos e PV de verdade: gravar PV dispara o mesmo passo que a ficha dispara. */
function hero({ hp = 10, max = 30, flags = {}, player = true, type = "" } = {}) {
	const a = makeActor({ flags });
	Object.assign(a, { isOwner: true, hasPlayerOwner: player, name: "Valen", uuid: "Actor.v" });
	if (type) a.system.details.type = { value: type };
	a.effects = [];
	const set = (v) => Object.assign(a.system.attributes.hp, { value: v, max, tempmax: 0, temp: 0 }, hpState(v, max));
	set(hp);
	a.createEmbeddedDocuments = async (_t, l) => l.map((d) => { const fx = { statuses: new Set(d.statuses), delete: async () => { a.effects.splice(a.effects.indexOf(fx), 1); for (const s of fx.statuses) a.statuses.delete(s); } }; a.effects.push(fx); for (const s of fx.statuses) a.statuses.add(s); return fx; });
	a.applyDamage = async (n, m) => { const before = a.system.attributes.hp.value; set(Math.min(max, before - n * m)); await syncVitals(a, before); };
	a.update = async (u) => { const before = a.system.attributes.hp.value; set(u["system.attributes.hp.value"]); await syncVitals(a, before); };
	a.setFlag = async (_s, k, v) => { a.flags.trpg[k] = v; };
	return a;
}
const st = (a) => [...a.statuses].sort();
let round = 0;
const turnOf = (a) => tickVitals({ id: `c${round}`, started: true, round: ++round, turn: 0, combatant: { actor: a } }, { round });

test("cai, sangra, falha no teste, estabiliza, continua caído, é curado e acorda", async () => {
	const a = hero({ hp: 4 });
	await a.applyDamage(9, 1);
	assert.deepEqual(st(a), ["inconsciente", "sangrando"]);
	chat.length = 0;
	await turnOf(a);
	assert.match(chat[0].content, /sangrando com -5 PV[\s\S]*data-trpg-bleed="Actor\.v"/);
	a.rollAbilityTest = async (id, o) => { assert.deepEqual([id, o.targetValue], ["con", 15]); return { total: 14 }; };
	assert.equal(await rollBleeding(a), "perde");
	assert.equal(a.system.attributes.hp.value, -8);
	assert.deepEqual(st(a), ["inconsciente", "sangrando"]);
	a.rollAbilityTest = async () => ({ total: 15 });
	assert.equal(await rollBleeding(a), "estabilizou");
	assert.deepEqual(st(a), ["inconsciente"]);
	chat.length = 0; await turnOf(a);
	assert.equal(chat.length, 0, "estável: não pergunta mais");
	await a.applyDamage(9, -1);
	assert.deepEqual([a.system.attributes.hp.value, st(a)], [1, []]);
});
test("curar 1 PV estanca mesmo sem acordar; janela fechada não conta como falha", async () => {
	const a = hero({ hp: 1 });
	await a.applyDamage(6, 1);
	a.rollAbilityTest = async () => null;
	assert.equal(await rollBleeding(a), null);
	assert.equal(a.system.attributes.hp.value, -5);
	await a.applyDamage(1, -1);
	assert.deepEqual(st(a), ["inconsciente"]);
});
test("sangrar até morrer: para de sangrar ao chegar em −metade", async () => {
	const a = hero({ hp: -13, max: 30 }); await a.createEmbeddedDocuments("ActiveEffect", [{ statuses: ["inconsciente"] }, { statuses: ["sangrando"] }]);
	a.rollAbilityTest = async () => ({ total: 2 });
	await rollBleeding(a);
	assert.deepEqual([a.system.attributes.hp.value, a.system.attributes.hp.state, st(a)], [-16, "morto", ["inconsciente"]]);
});
test("NPC sangra como no livro (padrão); em 'Só jogadores' apenas cai, e o aviso vai só ao mestre; morto-vivo nunca sangra; tudo desligável", async () => {
	settings.set("trpg.bleeding", "players");
	const npc = hero({ hp: 2, player: false }); await npc.applyDamage(5, 1);
	assert.deepEqual(st(npc), ["inconsciente"]);
	const reg = {}; const old = game.settings.register;
	Object.assign(game.settings, { register: (_s, k, d) => { reg[k] = d; }, registerMenu() {} });
	const { registerSystemSettings } = await import("../module/settings.js"); registerSystemSettings(); game.settings.register = old;
	assert.equal(reg.bleeding.default, "all");
	settings.set("trpg.bleeding", undefined);
	const orc = hero({ hp: 2, player: false }); await orc.applyDamage(5, 1);
	assert.deepEqual(st(orc), ["inconsciente", "sangrando"]);
	chat.length = 0; await turnOf(orc); assert.deepEqual(chat[0].whisper, ["gm"]);
	const zombie = hero({ hp: 2, player: false, type: "mortoVivo" }); await zombie.applyDamage(5, 1);
	assert.deepEqual(st(zombie), ["inconsciente"]);
	settings.set("trpg.autoVitals", false);
	const off = hero({ hp: 2 }); await off.applyDamage(5, 1); assert.deepEqual(st(off), []);
	settings.set("trpg.autoVitals", true);
});
test("cura acelerada: todo turno, até o máximo menos o que ela não recupera; estanca o sangramento", async () => {
	const a = hero({ hp: 20, max: 30, flags: { fastHeal: "5/fogo", noFastHeal: 3 } });
	chat.length = 0;
	await turnOf(a); assert.equal(a.system.attributes.hp.value, 25);
	await turnOf(a); assert.equal(a.system.attributes.hp.value, 27);
	await turnOf(a); assert.equal(a.system.attributes.hp.value, 27);
	assert.equal(chat.length, 2, "sem PV a recuperar, sem mensagem");
	const b = hero({ hp: 2, max: 30, flags: { fastHeal: "3" } }); await b.applyDamage(6, 1);
	await turnOf(b); assert.deepEqual([b.system.attributes.hp.value, st(b)], [-1, ["inconsciente"]]);
	await turnOf(b); assert.deepEqual([b.system.attributes.hp.value, st(b)], [2, []]);
	const dead = hero({ hp: -20, max: 30, flags: { fastHeal: "3" } }); await turnOf(dead); assert.equal(dead.system.attributes.hp.value, -20);
	settings.set("trpg.fastHealingCap", true);
	const c = hero({ hp: 5, max: 30, flags: { fastHeal: "5", fastHealed: 28 } }); await turnOf(c); await turnOf(c);
	assert.deepEqual([c.system.attributes.hp.value, c.flags.trpg.fastHealed], [7, 30]);
	settings.set("trpg.fastHealingCap", false);
});
test("golpe de misericórdia: falhar mata; 20 natural salva mesmo com CD alta", async () => {
	const a = hero({ hp: 12, max: 30 });
	a.rollAbilitySave = async (k, o) => { assert.deepEqual([k, o.targetValue], ["fortitude", 40]); return { total: 25, dice: [{ total: 20 }] }; };
	assert.equal(await rollCoup(a, 40), true); assert.equal(a.system.attributes.hp.value, 12);
	a.rollAbilitySave = async () => ({ total: 25, dice: [{ total: 10 }] });
	assert.equal(await rollCoup(a, 40), false);
	assert.deepEqual([a.system.attributes.hp.value, a.system.attributes.hp.state], [-15, "morto"]);
});
