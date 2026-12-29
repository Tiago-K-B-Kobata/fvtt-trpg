// Magias do Acervo: dano, cura, área, dano contínuo e atualização das que já estão nas fichas.
import { hazardLabel, itemHazard } from "../module/perigos.js";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeActor, makeItem } from "./helpers/fake-foundry.mjs";

const data = JSON.parse(fs.readFileSync(new URL("../data/acervo-magias.json", import.meta.url), "utf8"));
const A = await import("../module/acervo.js");
const spell = (name) => { const s = data.spells.find((x) => x.name === name); assert.ok(s, name); return s; };
const item = (name) => A.acervoItemData(spell(name));

/* ---------- Foundry falso: rolagem com dados fixos, mensagens, efeitos ---------- */
const created = [], sent = [];
let dice = [];
class Roll {
	constructor(f) { this.formula = String(f); }
	async evaluate() {
		this.total = this.formula.split("+").reduce((s, p) => { const m = p.trim().match(/^(\d*)d(\d+)(x?)$/); return s + (m ? (dice.length ? dice.shift() : Number(m[1] || 1)) : Number(p) || 0); }, 0);
		return this;
	}
	async toMessage(d) { const m = mkMessage({ ...d, rolls: [this] }); created.push(m); return m; }
	static replaceFormulaData(f, d) { return f.replace(/@([\w.]+)/g, (_, k) => k.split(".").reduce((a, p) => a?.[p], d) ?? 0); }
}
const mkMessage = (d) => { const flags = {}; for (const [k, v] of Object.entries(d.flags ?? {})) flags[k] = v; for (const [k, v] of Object.entries(d)) if (k.startsWith("flags.trpg.")) (flags.trpg ??= {})[k.slice(11)] = v; const m = { ...d, flags }; m.setFlag = async (_s, k, v) => { (m.flags.trpg ??= {})[k] = v; return m; }; return m; };
foundry.dice.Roll = Roll;
foundry.utils.escapeHTML = (s) => s;
foundry.documents.ChatMessage = { create: async (d) => { const m = mkMessage(d); created.push(m); return m; }, getSpeaker: () => ({}) };
foundry.applications.handlebars = { renderTemplate: async (_t, d) => JSON.stringify(d) };
const byUuid = new Map();
globalThis.fromUuid = async (u) => byUuid.get(u) ?? null;
globalThis.canvas = { tokens: { controlled: [] }, scene: null };
let autoApply = false;
game.settings.get = (_s, k) => (k === "dotAutoApply" ? autoApply : k === "messageMode" ? "public" : false);
game.socket = { emit: (...a) => sent.push(a), on() {} };
game.messages = { contents: [] };
const gmUser = { id: "gm", isGM: true, active: true, isSelf: true, targets: new Set() };
game.users = Object.assign([gmUser, { id: "p", isGM: false }], { activeGM: gmUser });
const D = await import("../module/dot.js");
const T = await import("../module/target-results.js");

beforeEach(() => { created.length = 0; sent.length = 0; dice = []; autoApply = false; game.user = gmUser; gmUser.targets = new Set(); canvas.scene = null; });

function target(name, hp = 50) {
	const a = { uuid: `Actor.${name}`, name, img: "", isOwner: true, hasPlayerOwner: false, hp, temp: 0, effects: [], system: { attributes: { hp: { value: hp, temp: 0 } } }, getFlag: () => "" };
	a.applyDamage = async (n, m = 1) => { a.hp -= Math.floor(n * m); };
	a.applyTempHP = async (n) => { a.temp = Math.max(a.temp, n); };
	a.createEmbeddedDocuments = async (_t, list) => list.map((d) => {
		const fx = { uuid: `${a.uuid}.E${a.effects.length}`, ...structuredClone(d) };
		fx.update = async (u) => { for (const [k, v] of Object.entries(u)) if (k.startsWith("flags.trpg.dot.")) fx.flags.trpg.dot[k.slice(15)] = v; };
		fx.delete = async () => { a.effects.splice(a.effects.indexOf(fx), 1); };
		a.effects.push(fx);
		return fx;
	});
	const doc = { uuid: `Token.${name}`, name, texture: {}, actor: a };
	const tok = { name, actor: a, document: doc };
	doc.object = tok;
	byUuid.set(doc.uuid, doc); byUuid.set(a.uuid, a);
	return tok;
}
const mkCombat = (...toks) => { const c = { id: "c" + Math.random(), started: true, round: 1, turn: 0, scene: null, combatants: toks.map((t, i) => ({ id: `cb${i}`, actor: t.actor, token: t.document })) }; Object.defineProperty(c, "combatant", { get: () => c.combatants[c.turn] }); return c; };
const next = async (c) => { c.turn++; let ch = { turn: c.turn }; if (c.turn >= c.combatants.length) { c.turn = 0; c.round++; ch = { round: c.round, turn: 0 }; } await D.tickDots(c, ch, { direction: 1 }); };
const caster = (level = 6) => { const a = makeActor({ abilities: { int: 18 }, classes: [{ levels: level, bab: "low" }] }); a.uuid = "Actor.mago"; a.name = "Mago"; return a; };
const cast = (a, name) => { const d = item(name); const it = makeItem(a, { type: "spell", name: d.name, system: d.system, flags: d.flags }); it.uuid = `Actor.mago.Item.${d.flags.trpg.acervoId}`; it.img = ""; return it; };
const damageMsg = (it, total, type, extra = {}) => mkMessage({ rolls: [{ total }], speaker: {}, flags: { trpg: { roll: { type: "damage", itemId: it.id }, damageParts: [{ type, total }], dot: it.dotData, ...extra } } });

/* ---------- Dados criados na ficha ---------- */
test("Bola de Fogo: 6d6 de fogo, área de 6 m, Reflexos metade", () => {
	const d = item("Bola de Fogo");
	assert.deepEqual(d.system.damage.parts, [["6d6", "fire"]]);
	assert.deepEqual([d.system.target.type, d.system.target.value, d.system.target.units], ["radius", 6, "m"]);
	assert.equal(d.system.save.ability, "reflex");
	assert.equal(d.flags.trpg.saveEffect, "half");
});
test("Bola de Fogo Controlável herda teste, área e alcance", () => {
	const d = item("Bola de Fogo Controlável");
	assert.deepEqual(d.system.damage.parts, [["14d6", "fire"]]);
	assert.equal(d.system.target.value, 6);
	assert.equal(d.system.range.value, 30);
	assert.equal(d.system.save.ability, "reflex");
	assert.equal(d.system.actionType, "save");
});
test("Coluna de Chamas divide fogo e sagrado; Tempestade Glacial, esmagamento e frio", () => {
	assert.equal(item("Coluna de Chamas").system.damage.parts.length, 2);
	assert.deepEqual(item("Tempestade Glacial").system.damage.parts, [["3d6", "bludgeoning"], ["2d6", "cold"]]);
});
test("cura: valor fixo, em massa e PV temporários", () => {
	assert.deepEqual(item("Cura Completa").system.damage.parts, [["100", "healing"]]);
	assert.deepEqual(item("Curar Ferimentos Graves").system.damage.parts, [["3d8+5", "healing"]]);
	assert.deepEqual(item("Vitalidade Ilusória").system.damage.parts, [["1d10+5", "temphp"]]);
	assert.equal(item("Cura Completa").system.actionType, "heal");
});
test("dano em atributo não vira dano nos PV: tem botão próprio, com os dados", () => {
	for (const n of ["Envenenamento", "Envenenamento em Massa", "Toque da Múmia", "Blasfêmia"]) {
		const d = item(n);
		assert.deepEqual(d.system.damage.parts, [], n);
		assert.equal(d.system.formula, "", n);
		assert.match(Object.values(d.flags.trpg.hazard.fail.ability)[0], /^\d+d\d+$/, n);
		assert.match(hazardLabel(itemHazard({ ...d, isSpellLike: true })), /Constituição: 1d|Força: 2d6|Envenenar|Podridão/, n);
	}
});
test("cone usa o alcance; linha tem 1,5 m de largura; diâmetro vira raio", () => {
	const c = item("Cone Glacial").system;
	assert.deepEqual([c.target.type, c.target.value], ["cone", c.range.value]);
	assert.equal(item("Relâmpago").system.target.width, 1.5);
	assert.equal(item("Esfera Flamejante").system.target.value, 0.75);
});
test("toda magia do Acervo gera dados válidos", () => {
	const types = { ...CONFIG.TRPG.damageTypes, ...CONFIG.TRPG.healingTypes, "": 1 };
	for (const s of data.spells) {
		const d = A.acervoItemData(s);
		assert.ok(["", "save", "rsak", "msak", "heal", "other", "util"].includes(d.system.actionType), `${s.name}: ${d.system.actionType}`);
		for (const [f, t] of d.system.damage.parts) { assert.match(f, /^[\d@][\w@+*.]*$/, s.name); assert.ok(t in types, `${s.name}: ${t}`); }
		const t = d.system.target;
		if (t?.type) { assert.ok(t.type in CONFIG.TRPG.areaTargetTypes, s.name); assert.ok(t.value > 0 && t.value <= 300, `${s.name}: ${t.value}`); }
		if (d.system.save.ability) assert.ok(d.system.save.ability in CONFIG.TRPG.saves, s.name);
	}
});

/* ---------- Dano contínuo ---------- */
test("Flecha Ácida: aplicar o dano prende 2 turnos de 2d4 no alvo (o ½ nível já entrou na hora) e depois acaba", async () => {
	const it = cast(caster(6), "Flecha Ácida");
	const gob = target("Goblin");
	const c = mkCombat(target("Mago2"), gob);
	gmUser.targets = new Set([gob]);
	await T.applyDamageMessage(damageMsg(it, 8, "acid"), 1);
	assert.equal(gob.actor.hp, 42);
	assert.equal(gob.actor.effects.length, 1);
	created.length = 0;
	dice = [5, 7];
	await next(c); // turno do goblin
	assert.equal(created.length, 1);
	assert.equal(created[0].rolls[0].formula, "2d4");
	assert.deepEqual(created[0].flags.trpg.damageParts, [{ type: "acid", total: 5 }]);
	assert.equal(gob.actor.hp, 42, "só aplica no clique");
	await D.applyDotTick(created[0]);
	assert.equal(gob.actor.hp, 37);
	await D.applyDotTick(created[0]);
	assert.equal(gob.actor.hp, 37, "clique duplo não aplica de novo");
	await next(c); await next(c);
	assert.equal(gob.actor.effects.length, 0, "acabou depois do 2º turno");
	const before = created.length;
	await next(c); await next(c);
	assert.equal(created.length, before);
});
test("Calafrio de Nimb: sorteia a duração (1d4) e usa dado que rola de novo no máximo", async () => {
	const it = cast(caster(4), "Calafrio Caótico de Nimb");
	assert.equal(it.hasDamage, false);
	const gob = target("Orc");
	dice = [3];
	await D.applyDot([gob], it.dotData);
	const d = gob.actor.effects[0].flags.trpg.dot;
	assert.equal(d.left, 3);
	assert.deepEqual(d.formulas, ["1d4x + 2", "1d4x"], "½ nível só no primeiro turno");
	const c = mkCombat(target("Z"), gob);
	for (let i = 0; i < 6; i++) await next(c);
	assert.deepEqual(created.filter((m) => m.flags.trpg.dotTick).map((m) => m.rolls[0].formula), ["1d4x + 2", "1d4x", "1d4x"]);
	assert.equal(gob.actor.effects.length, 0);
});
test("dano fixo contínuo (Raio de Ácido: 1 ponto) não ganha ½ nível", () => {
	assert.deepEqual(cast(caster(10), "Raio de Ácido").dotData.formulas, ["1"]);
});
test("Esfriar Metal: 1d6 na 1ª e 5ª rodadas, 2d6 no meio", async () => {
	const gob = target("Ogro");
	await D.applyDot([gob], cast(caster(1), "Esfriar Metal").dotData);
	const c = mkCombat(target("Y"), gob);
	for (let i = 0; i < 12; i++) await next(c);
	assert.deepEqual(created.filter((m) => m.flags.trpg.dotTick).map((m) => m.rolls[0].formula), ["1d6", "2d6", "2d6", "2d6", "1d6"]);
});
test("Combustão conta no turno do conjurador e só acaba quando retirada", async () => {
	const mago = target("mago"); mago.actor.uuid = "Actor.mago";
	const gob = target("Kobold");
	await D.applyDot([gob], cast(caster(1), "Combustão").dotData);
	const c = mkCombat(gob, target("X"), mago);
	await next(c);
	assert.equal(created.filter((m) => m.flags.trpg.dotTick).length, 0);
	await next(c);
	assert.equal(created.filter((m) => m.flags.trpg.dotTick).length, 1);
	assert.equal(created.at(-1).flags.trpg.dotTick.tokenUuid, "Token.Kobold");
	for (let i = 0; i < 9; i++) await next(c);
	assert.equal(gob.actor.effects.length, 1);
});
test("Erupção de Aleph: só quem falhou no teste sofre na rodada seguinte", async () => {
	const it = cast(caster(8), "Erupção de Aleph");
	const [a, b, semTeste] = [target("Passou"), target("Falhou"), target("SemTeste")];
	game.messages.contents = [{ flags: { trpg: { targetResults: { type: "save", itemId: it.id, cardId: "k", effect: "half", results: [{ actorUuid: a.actor.uuid, tokenUuid: a.document.uuid, success: true }, { actorUuid: b.actor.uuid, tokenUuid: b.document.uuid, success: false }] } } } }];
	gmUser.targets = new Set([a, b, semTeste]);
	await T.applyDamageMessage(damageMsg(it, 20, "fire", { cardId: "k" }), 1);
	game.messages.contents = [];
	assert.deepEqual([a.actor.hp, b.actor.hp], [40, 30]);
	assert.deepEqual([a, b, semTeste].map((t) => t.actor.effects.length), [0, 1, 0]);
});
test("Imbuir Cura Acelerada recupera 3 PV por turno", async () => {
	autoApply = true;
	const pc = target("Ana", 10);
	await D.applyDot([pc], cast(caster(9), "Imbuir Cura Acelerada").dotData);
	const c = mkCombat(target("W"), pc);
	await next(c);
	assert.equal(pc.actor.hp, 13, "com o ajuste ligado aplica sozinho");
});
test("voltar o turno, repetir o turno ou não ser o mestre ativo não causa dano de novo", async () => {
	const gob = target("Gnoll");
	await D.applyDot([gob], cast(caster(1), "Praga de Insetos").dotData);
	const c = mkCombat(target("V"), gob);
	created.length = 0;
	await next(c);
	assert.equal(created.length, 1);
	await D.tickDots(c, { turn: 1 }, {});
	c.turn = 0; await D.tickDots(c, { turn: 0 }, { direction: -1 });
	await next(c);
	assert.equal(created.length, 1);
	gmUser.isSelf = false; await next(c); await next(c); gmUser.isSelf = true;
	assert.equal(created.length, 1);
});
test("Névoa Ácida: quem começa o turno dentro da área sofre; fora, não; acaba na duração", async () => {
	const [inside, outside] = [target("Dentro"), target("Fora")];
	const d = cast(caster(12), "Névoa Ácida").dotData;
	assert.equal(d.who, "area");
	const region = { name: "Névoa Ácida", uuid: "R", tokens: new Set([inside.document]), flags: { trpg: { dot: d } } };
	region.update = async (u) => { for (const [k, v] of Object.entries(u)) region.flags.trpg[k.replace("flags.trpg.", "")] = v; };
	const c = mkCombat(outside, inside);
	c.scene = { regions: [region] };
	for (let i = 0; i < 40; i++) await next(c);
	const ticks = created.filter((m) => m.flags.trpg.dotTick);
	assert.ok(ticks.every((m) => m.flags.trpg.dotTick.tokenUuid === "Token.Dentro"));
	assert.equal(ticks.length, 10);
	assert.deepEqual([...new Set(ticks.slice(1).map((m) => m.rolls[0].formula))], ["2d6"]);
	assert.equal(ticks[0].rolls[0].formula, "2d6 + 6", "só a primeira rolagem da área");
});
test("área com duas criaturas: o ½ nível entra só na primeira rolagem, não uma vez por criatura", async () => {
	const [a, b] = [target("Um"), target("Dois")];
	const region = { tokens: new Set([a.document, b.document]), flags: { trpg: { dot: cast(caster(12), "Névoa Ácida").dotData } } };
	region.update = async (u) => { for (const [k, v] of Object.entries(u)) region.flags.trpg[k.replace("flags.trpg.", "")] = v; };
	const c = mkCombat(target("S"), a, b); c.scene = { regions: [region] };
	for (let i = 0; i < 5; i++) await next(c);
	assert.deepEqual(created.filter((m) => m.flags.trpg.dotTick).map((m) => m.rolls[0].formula), ["2d6 + 6", "2d6", "2d6", "2d6"]);
});
test("jogador sem permissão no alvo: o pedido vai para o mestre, que aplica", async () => {
	const it = cast(caster(4), "Praga de Insetos");
	const gob = target("Troll");
	game.user = { id: "p", isGM: false, targets: new Set([gob]) };
	gob.actor.isOwner = false;
	await D.requestDot(it);
	assert.equal(gob.actor.effects.length, 0);
	assert.equal(sent.length, 1);
	game.user = gmUser;
	await T.onSocket(sent[0][1]);
	assert.equal(gob.actor.effects.length, 1);
});

test("alvo fora do combate: conta no turno de quem lançou", async () => {
	const mago = target("magoB"); mago.actor.uuid = "Actor.mago";
	const fora = target("ForaDaLuta");
	await D.applyDot([fora], cast(caster(1), "Flecha Ácida").dotData);
	const c = mkCombat(target("Q"), mago);
	c.scene = { regions: [], tokens: [fora.document] };
	for (let i = 0; i < 8; i++) await next(c);
	assert.equal(created.filter((m) => m.flags.trpg.dotTick).length, 2);
	assert.equal(fora.actor.effects.length, 0);
});
test("área com duração em dado: sorteia uma vez e guarda", async () => {
	const t = target("NaArea");
	const region = { tokens: new Set([t.document]), flags: { trpg: { dot: { ...cast(caster(1), "Névoa Ácida").dotData, turns: "(1d4) * 2" } } } };
	region.update = async (u) => { for (const [k, v] of Object.entries(u)) region.flags.trpg[k.replace("flags.trpg.", "")] = v; };
	const old = Roll.prototype.evaluate;
	Roll.prototype.evaluate = async function () { if (this.formula === "(1d4) * 2") { this.total = 6; return this; } return old.call(this); };
	const c = mkCombat(target("R"), t); c.scene = { regions: [region] };
	for (let i = 0; i < 20; i++) await next(c);
	Roll.prototype.evaluate = old;
	assert.equal(created.filter((m) => m.flags.trpg.dotTick).length, 6);
});
test("dois mestres: quem não é o ativo pede ao ativo, que aplica uma vez", async () => {
	const t = target("Alvo2M");
	const m = mkMessage({ rolls: [{ total: 5 }], speaker: {}, flags: { trpg: { roll: { type: "damage" }, damageParts: [{ type: "", total: 5 }], dotTick: { tokenUuid: t.document.uuid, actorUuid: t.actor.uuid } } } });
	m.id = "msg"; game.messages.get = () => m;
	gmUser.isSelf = false; game.users.get = () => ({ isGM: true });
	await D.applyDotTick(m);
	assert.equal(t.actor.hp, 50);
	assert.equal(sent[0][1].type, "dotTick");
	gmUser.isSelf = true;
	await T.onSocket(sent[0][1]); await T.onSocket(sent[0][1]);
	assert.equal(t.actor.hp, 45);
});

/* ---------- Aplicação ---------- */
test("teste que não reduz o dano (Abraço Gélido) mantém o dano inteiro", async () => {
	const it = cast(caster(4), "Abraço Gélido");
	const gob = target("Bugbear");
	game.messages.contents = [{ flags: { trpg: { targetResults: { type: "save", itemId: it.id, cardId: "k", effect: T.saveEffectOf(it), results: [{ actorUuid: gob.actor.uuid, tokenUuid: gob.document.uuid, success: true }] } } } }];
	gmUser.targets = new Set([gob]);
	await T.applyDamageMessage(damageMsg(it, 20, "cold", { cardId: "k" }), 1);
	game.messages.contents = [];
	assert.equal(gob.actor.hp, 30);
});
test("PV temporários vão para os temporários, não para os PV", async () => {
	const pc = target("Bia", 20);
	gmUser.targets = new Set([pc]);
	await T.applyDamageMessage(mkMessage({ rolls: [{ total: 12 }], speaker: {}, flags: { trpg: { roll: { type: "damage" }, damageParts: [{ type: "temphp", total: 12 }] } } }), -1);
	assert.deepEqual([pc.actor.hp, pc.actor.temp], [20, 12]);
});

/* ---------- Atualizar as que já estão na ficha ---------- */
test("Atualizar do Acervo corrige a magia antiga e respeita o que o jogador mudou", () => {
	const old = A.acervoItemData({ ...spell("Bola de Fogo"), effect: undefined });
	delete old.flags.trpg.acervoRev; // as fichas antigas não têm a marca
	const mk = (sys = {}) => ({ name: old.name, type: "spell", system: { ...structuredClone(old.system), target: { value: null, width: null, units: "", type: "" }, formula: "", chatFlavor: "", ...sys }, flags: structuredClone(old.flags) });
	const u = A.acervoUpdate(mk(), spell("Bola de Fogo"));
	assert.equal(u["system.target.type"], "radius");
	assert.equal(u["flags.trpg.saveEffect"], "half");
	assert.ok(!("system.description.value" in u) && !("name" in u));
	const edited = A.acervoUpdate(mk({ damage: { parts: [["8d6", "fire"]], versatile: "" } }), spell("Bola de Fogo"));
	assert.ok(!("system.damage.parts" in edited), "dano mudado pelo jogador fica");
	const done = mk(); for (const [k, v] of Object.entries(u)) { const ks = k.split("."); const l = ks.pop(); ks.reduce((o, p) => (o[p] ??= {}), done)[l] = v; }
	assert.equal(A.acervoUpdate(done, spell("Bola de Fogo")), null, "já atualizada: nada a fazer");
	const poison = A.acervoItemData({ ...spell("Envenenamento"), effect: undefined });
	delete poison.flags.trpg.acervoRev;
	assert.deepEqual(A.acervoUpdate(poison, spell("Envenenamento"))["system.damage.parts"], [], "dano errado antigo sai");
});
test("atualizar respeita o que o jogador esvaziou depois de importar", () => {
	const s = spell("Bola de Fogo");
	const it = A.acervoItemData(s);
	it.system.damage.parts = [];
	assert.equal(A.acervoUpdate(it, s), null);
	const old = structuredClone(it);
	delete old.flags.trpg.acervoRev;
	const u = A.acervoUpdate(old, s);
	assert.deepEqual(u["system.damage.parts"], A.acervoItemData(s).system.damage.parts, "importada pela versão antiga: completa");
	assert.ok(u["flags.trpg.acervoRev"], "e fica marcada como em dia");
});
test("atualizar não troca magia montada pelo mestre pela do livro de mesmo nome", () => {
	const find = A.acervoMatcher([spell("Bola de Fogo")]);
	assert.equal(find({ name: "bola de fogo", flags: {} })?.name, "Bola de Fogo");
	assert.equal(find({ name: "Outro nome", flags: { trpg: { acervoId: spell("Bola de Fogo").id } } })?.name, "Bola de Fogo");
	assert.equal(find({ name: "Bola de Fogo", flags: { trpg: { montada: true } } }), null);
});
