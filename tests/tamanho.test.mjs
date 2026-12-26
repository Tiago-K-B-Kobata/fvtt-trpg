// Efeitos que dependem do tamanho do outro (Manual do Combate: Exterminador de Monstros, Pequeno Campeão; Básico: anão).
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor } from "./helpers/fake-foundry.mjs";
import { sizeInRange } from "../module/rules.js";
import { itemSituational, versusBonus } from "../module/efeitos.js";
import { isKnownTarget } from "../module/livros.js";

const made = [];
let d = 10;
const gm = { id: "gm", isGM: true, isSelf: true };
Object.assign(game, { user: { ...gm, targets: new Set() }, users: Object.assign([gm], { activeGM: gm }), socket: { emit() {} }, messages: { contents: [] }, combat: null });
foundry.applications.handlebars = { renderTemplate: async (_t, x) => JSON.stringify(x) };
foundry.documents.ChatMessage.create = async (x) => (made.push(x), x);
foundry.dice.Roll = class { async evaluate() { this.total = d; return this; } };
CONFIG.TRPG = { ...CONFIG.TRPG, maneuvers: { agarrar: "Agarrar", derrubar: "Derrubar" } };
const { postAttackTargets, postManeuverTargets } = await import("../module/target-results.js");

const feat = (name, fx) => ({ type: "feat", name, flags: { trpg: { fx } } });
const who = (name, size, items = [], opt = {}) => Object.assign(makeActor({ size, items, abilities: { str: 10 }, ...opt }), { name, uuid: `Actor.${name}`, isOwner: true, hasPlayerOwner: true, img: "" });
const aim = (a) => { game.user.targets = new Set([{ name: a.name, actor: a, document: { uuid: `T.${a.uuid}`, texture: {} } }]); };
/** 1d20 = `die` de quem faz contra 10 do alvo; devolve [total mostrado ao mestre, venceu]. */
async function contest(a, b, die, id = "derrubar") {
	made.length = 0; aim(b);
	const total = die + a.getManeuver(id).total;
	await postManeuverTargets(a, id, { total, dice: [{ results: [{ result: die, active: true }] }], options: {} });
	const text = made.map((m) => m.content).join(" ");
	return { won: made[0].flags.trpg.targetResults.results[0].won, vs: Number(text.match(/contra manobra (-?\d+)/)[1]), text };
}
const EXTERMINADOR = [{ target: "maneuver.negate", value: 1 }, { target: "damage", value: 2, when: "contra Grande ou maior", vs: { size: ["lg", "col"] } }];

test("faixa de tamanho", () => {
	assert.deepEqual(["sm", "med", "lg", "col"].map((s) => sizeInRange(s, ["lg", "col"])), [false, false, true, true]);
	assert.equal(sizeInRange("med", ["med", "med"]), true);
	for (const t of ["maneuver", "maneuver.derrubar", "maneuver.resist", "maneuver.resist.derrubar", "maneuver.negate", "maneuver.negate.resist", "maneuver.noPenalty", "maneuver.size"]) assert.ok(isKnownTarget(t), t);
});
test("tamanho conta dos dois lados: Médio contra Enorme", async () => {
	const r = await contest(who("Ana", "med"), who("Troll", "huge"), 10);
	assert.deepEqual([r.vs, r.won], [10 + 5 + 8, false]);
});
test("Exterminador de Monstros: o inimigo perde o bônus de tamanho, ao fazer e ao resistir", async () => {
	const ana = who("Ana", "med", [feat("Exterminador de Monstros", EXTERMINADOR)]), troll = who("Troll", "huge");
	assert.deepEqual([(await contest(ana, troll, 11)).vs, (await contest(ana, troll, 11)).won], [15, true]);
	const back = await contest(troll, ana, 9);
	assert.equal(back.won, false, "9 + 5 (sem os 8 de tamanho) contra 10 + 5");
	assert.match(back.text, /anula o bônus de tamanho/);
});
test("Pequeno Campeão: 4º nível tira a própria penalidade; 8º nega o bônus só do que fazem contra ele", async () => {
	const lv4 = who("Pip", "sm", [feat("Pequeno e Esquivo", [{ target: "maneuver.noPenalty", value: 1 }])]);
	assert.equal(who("X", "sm").getManeuver("agarrar").size, -4);
	assert.equal(lv4.getManeuver("agarrar").size, 0);
	assert.equal((await contest(who("Ogro", "lg"), lv4, 10)).won, true, "o Ogro ainda tem o +4 dele");
	const lv8 = who("Pip", "sm", [feat("Pequeno e Esquivo", [{ target: "maneuver.noPenalty", value: 1 }, { target: "maneuver.negate.resist", value: 1 }])]);
	assert.equal((await contest(who("Ogro", "lg"), lv8, 9)).won, false);
	assert.equal((await contest(lv8, who("Ogro", "lg"), 12)).vs, 19, "quando ele é quem faz, o Ogro mantém o bônus");
});
test("Grandão conta uma categoria a mais; bônus geral de manobra vale para resistir, o de uma manobra só para fazer", async () => {
	assert.equal(who("G", "med", [feat("Grandão", [{ target: "maneuver.size", value: 1 }])]).getManeuver("derrubar").size, 4);
	const a = who("A", "med");
	assert.equal((await contest(a, who("B", "med", [feat("Mestre", [{ target: "maneuver", value: 4 }])]), 10)).vs, 19);
	assert.equal((await contest(a, who("B", "med", [feat("Derrubar Aprimorado", [{ target: "maneuver.derrubar", value: 4 }])]), 10)).vs, 15);
	assert.equal((await contest(a, who("B", "med", [feat("Firme", [{ target: "maneuver.resist.derrubar", value: 2 }])]), 10)).vs, 17);
});
test("bônus contra tamanho já vem marcado quando o alvo marcado tem esse tamanho", () => {
	const ana = who("Ana", "med", [feat("Exterminador de Monstros", EXTERMINADOR), { type: "weapon", name: "Espada", system: { actionType: "mwak", equipped: true } }]);
	const sword = ana.items.find((i) => i.type === "weapon");
	const on = () => itemSituational(ana, sword, "damage").map((c) => [c.value, c.active]);
	game.user.targets = new Set(); assert.deepEqual(on(), [["+2", false]]);
	aim(who("Troll", "lg")); assert.deepEqual(on(), [["+2", true]]);
	aim(who("Gob", "sm")); assert.deepEqual(on(), [["+2", false]]);
});
test("anão: CA +4 contra atacante Grande ou maior entra sozinha na conta", async () => {
	const dwarf = who("Durin", "med", [feat("Contra gigantes", [{ target: "ac", value: 4, when: "contra tamanho Grande ou maior", vs: { size: ["lg", "col"] } }])]);
	assert.deepEqual([versusBonus(dwarf, who("T", "lg"), "ac"), versusBonus(dwarf, who("G", "sm"), "ac")], [4, 0]);
	const ac = Number(dwarf.system.attributes.ac.value);
	const hit = async (attacker) => { made.length = 0; aim(dwarf); await postAttackTargets({ name: "Clava", id: "i", actor: attacker, system: { actionType: "mwak" } }, { total: ac + 1, dice: [{ results: [{ result: 10, active: true }] }], options: {} }); return made[0].flags.trpg.targetResults.results[0].hit; };
	assert.deepEqual([await hit(who("G", "sm")), await hit(who("T", "lg"))], [true, false]);
});
