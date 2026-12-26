// Testes opostos, prestar ajuda e escolher 10/20 (Básico p. 74, 79–80).
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor } from "./helpers/fake-foundry.mjs";

const made = [], sent = [];
let d = 10;
const gm = { id: "gm", isGM: true, isSelf: true };
Object.assign(game, { user: { id: "p", isGM: false, targets: new Set() }, users: Object.assign([gm, { id: "p", isGM: false }], { activeGM: gm }), socket: { emit: (_c, m) => sent.push(m) }, messages: { contents: [] }, combat: null });
foundry.utils.escapeHTML = (s) => s;
game.i18n.localize = (k) => ({ "TRPG.SkillIntu": "Intuição" })[k] ?? k;
foundry.applications.handlebars = { renderTemplate: async (_t, x) => JSON.stringify(x) };
foundry.documents.ChatMessage.create = async (x) => (made.push(x), x);
foundry.dice.Roll = class { async evaluate() { this.total = d; return this; } };
const T = await import("../module/testes.js");

const who = (name, set = {}, player = false) => { const a = Object.assign(makeActor(), { name, uuid: `Actor.${name}`, isOwner: true, hasPlayerOwner: player, img: "" }); for (const [k, v] of Object.entries(set)) (k === "will" ? (a.system.saves.will.save = v) : (a.system.skills[k].total = v)); return a; };
const aim = (...l) => { game.user.targets = new Set(l.map((a) => ({ name: a.name, actor: a, document: { uuid: `T.${a.uuid}`, texture: {} } }))); };
const roll = (total, die, options = {}) => ({ total, dice: [{ results: [{ result: die, active: true }] }], options });

test("cada perícia já sugere o oposto do livro; só com alvo marcado", () => {
	aim(who("X"));
	const first = (id) => T.checkExtras(who("Eu"), { skill: id }).against.find((o) => o.selected)?.id;
	assert.deepEqual(["fur", "prc", "eng", "dip", "inti", "acr", "cur"].map(first), ["prc", "fur", "intu", "intu", "will", "init", ""]);
	assert.equal(T.checkExtras(who("Eu"), { ability: "str" }).against.some((o) => o.id === "ability.str"), true);
	game.user.targets = new Set();
	assert.equal(T.checkExtras(who("Eu"), { skill: "fur" }).against, null);
});
test("escolher 10 e 20: só sem a pressão do combate", () => {
	const a = who("Eu");
	assert.equal(T.checkExtras(a, { skill: "prc" }).canTake, true);
	game.combat = { started: true, combatants: [{ actor: a }] };
	assert.equal(T.checkExtras(a, { skill: "prc" }).canTake, false);
	assert.equal(T.checkExtras(who("Fora"), { skill: "prc" }).canTake, true);
	game.combat = null;
	const die = { results: [], options: {} };
	T.takeResult(die, 20);
	assert.deepEqual([die.results, die._evaluated], [[{ result: 20, active: true }], true]);
	assert.ok(die.options.critical > 20, "escolher 20 não é 20 natural");
});
test("ajuda: +1 com 10, mais 1 a cada 5; o líder escolhe usar, uma vez", () => {
	assert.deepEqual([9, 10, 14, 15, 20, 27].map(T.helpBonus), [0, 1, 1, 2, 3, 4]);
	const now = 1e6;
	const msg = (id, o = {}, extra = {}) => ({ id, timestamp: now - 1000, visible: true, flags: { trpg: { help: { key: "cur", bonus: 2, name: "Bia", by: "Actor.Bia", ...o } } }, ...extra });
	const list = (msgs, actor = "Actor.Ana", key = "cur") => T.helpOptions(msgs, actor, key, now).map((c) => [c.name, c.value, c.active]);
	assert.deepEqual(list([msg("1")]), [["Ajuda de Bia", "+2", false]]);
	assert.deepEqual(list([msg("1")], "Actor.Bia"), [], "não ajuda a si mesmo");
	assert.deepEqual(list([msg("1")], "Actor.Ana", "fur"), []);
	assert.deepEqual(list([msg("1", {}, { timestamp: now - 3600e3 })]), []);
	assert.deepEqual(list([msg("1", {}, { visible: false })]), []);
	assert.deepEqual(list([msg("1"), { id: "2", timestamp: now, rolls: [{ options: { situations: ["help-1"] } }], flags: {} }]), [], "já usada");
	assert.equal(list([msg("1"), msg("2", { bonus: 3 })]).length, 1, "duas ajudas da mesma pessoa: vale a última");
});
test("oposto: o alvo responde; jogador vê quem venceu, o número só o mestre", async () => {
	made.length = sent.length = 0; d = 12;
	aim(who("Guarda", { intu: 4 }), who("Rei", { intu: 9 }));
	await T.postCheck(who("Eu", {}, true), { skill: "dip", label: "Diplomacia" }, roll(18, 10, { against: "intu" }));
	const rows = JSON.parse(made[0].content).rows;
	assert.deepEqual(rows.map((r) => r.outcome), ["Venceu", "Perdeu"]);
	assert.doesNotMatch(made[0].content, /contra Intuição \d/);
	assert.match(JSON.stringify(sent[0].data), /contra Intuição 16/);
});
test("furtividade e blefe: o jogador não fica sabendo se foi percebido", async () => {
	made.length = sent.length = 0; d = 1;
	aim(who("Guarda", { prc: 4 }));
	await T.postCheck(who("Eu", {}, true), { skill: "fur", label: "Furtividade" }, roll(18, 10, { against: "prc" }));
	assert.equal(made.length, 0);
	assert.match(JSON.stringify(sent[0].data), /Venceu/);
});
test("empate vai para o maior bônus; intimidar é contra Vontade", async () => {
	made.length = sent.length = 0; d = 10;
	aim(who("A", { will: 5 }));
	await T.postCheck(who("Eu", {}, true), { skill: "inti", label: "Intimidação" }, roll(15, 9, { against: "will" }));
	assert.equal(JSON.parse(made[0].content).rows[0].outcome, "Venceu");
});
test("ajudando: o cartão diz o bônus e fica guardado para o líder", async () => {
	made.length = 0; game.user.targets = new Set();
	const bia = who("Bia", {}, true);
	await T.postCheck(bia, { skill: "cur", label: "Cura" }, roll(16, 10, { helping: true }));
	assert.deepEqual(made[0].flags.trpg.help, { key: "cur", bonus: 2, name: "Bia", by: "Actor.Bia" });
	assert.match(made[0].content, /\+2/);
	made.length = 0;
	await T.postCheck(bia, { skill: "cur", label: "Cura" }, roll(8, 2, { helping: true }));
	assert.match(made[0].content, /não ajudou/); assert.equal(made[0].flags, undefined);
});
test("ajuda rolada em segredo: o cartão segue o modo da rolagem", async () => {
	made.length = 0; game.user.targets = new Set();
	const CM = foundry.documents.ChatMessage, old = CM.applyMode;
	CM.applyMode = (data, mode) => { data.whisper = [mode]; };
	try { await T.postCheck(who("Bia", {}, true), { skill: "cur", label: "Cura" }, roll(16, 10, { helping: true, messageMode: "gm" })); } finally { if (old) CM.applyMode = old; else delete CM.applyMode; }
	assert.deepEqual(made[0].whisper, ["gm"]);
});
