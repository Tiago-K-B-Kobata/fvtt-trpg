// Achados da revisão de 25/12/2026 (Codex), cada um reproduzido antes da correção.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeActor, makeItem, Actor5e, template } from "./helpers/fake-foundry.mjs";

globalThis.window ??= { innerWidth: 1000 };
class NumericTerm { constructor(d) { Object.assign(this, { options: {} }, d); this.number = d.number; } get total() { return this.number; } }
class OperatorTerm { constructor(d) { this.operator = d.operator; this.options = {}; } }
class DiceTerm {}
/** Rolagem falsa: só números e "+", com @variáveis trocadas (inclusive por texto com mais de um termo). */
class FakeRoll {
	constructor(formula, data = {}, options = {}) {
		this.data = data; this.options = options;
		const f = String(formula).replace(/@([\w.]+)/g, (_, k) => k.split(".").reduce((a, p) => a?.[p], data) ?? 0);
		this.terms = f.split("+").map((x) => x.trim()).flatMap((n, i) => [...(i ? [new OperatorTerm({ operator: "+" })] : []), new NumericTerm({ number: Number(n) })]);
	}
	resetFormula() {}
	applyConditionals() {}
	get total() { return this.terms.reduce((s, t) => s + (t.number ?? 0), 0); }
	async evaluate() { return this; }
	async toMessage(m) { FakeRoll.last = m; }
}
foundry.dice.Roll = FakeRoll;
foundry.dice.terms = { NumericTerm, OperatorTerm, DiceTerm, Die: class {} };
Object.assign(FakeRoll, { ADV_MODE: { NORMAL: 0, ADVANTAGE: 1, DISADVANTAGE: -1 } });
CONFIG.Dice = { DamageRoll: FakeRoll, D20Roll: FakeRoll };
const shift = { shiftKey: true, clientY: 100 };

function archer(ammoParts) {
	const a = makeActor({ level: 1, abilities: { str: 10, dex: 10 }, classes: [{ levels: 1, bab: "high" }] });
	const add = (d) => { const it = makeItem(a, d); it.labels = { damageTypes: "" }; it.update = async (u) => { for (const [k, v] of Object.entries(u)) if (k === "system.quantity") it.system.quantity = v; }; a.items.push(it); return it; };
	const arrows = ammoParts.map((parts, i) => add({ id: `f${i}`, type: "consumable", name: `Flecha ${i}`, system: { consumableType: "ammo", quantity: 5, damage: { parts, versatile: "" } } }));
	const bow = add({ id: "bow", type: "weapon", name: "Arco", system: { actionType: "rwak", damage: { parts: [["8", "piercing"]], versatile: "" }, consume: { type: "ammo", target: "f0", amount: 1 } } });
	bow.getAttackToHit = () => ({ parts: [], rollData: {} });
	return { a, bow, arrows };
}
CONFIG.TRPG.abilityConsumptionTypes ??= {};

test("munição com dois tipos de dano mantém o tipo de cada parte", async () => {
	const { bow, arrows } = archer([[["1", "piercing"], ["6", "fire"]]]);
	bow._ammo = arrows[0];
	await bow.rollDamage({ event: shift });
	const parts = FakeRoll.last["flags.trpg.damageParts"];
	assert.deepEqual(parts.filter((p) => p.type === "fire").map((p) => p.total), [6]);
	assert.equal(parts.filter((p) => p.type === "piercing").reduce((s, p) => s + p.total, 0), 9);
});

test("dano de cada cartão usa a munição do ataque daquele cartão", async () => {
	const { bow } = archer([[["6", "fire"]], [["4", "cold"]]]);
	await bow.rollAttack({ event: shift, cardId: "m1" });
	bow.system.consume.target = "f1";
	await bow.rollAttack({ event: shift, cardId: "m2" });
	await bow.rollDamage({ event: shift, cardId: "m1" });
	assert.deepEqual(FakeRoll.last["flags.trpg.damageParts"].map((p) => p.type), ["piercing", "fire"]);
	await bow.rollDamage({ event: shift, cardId: "m2" });
	assert.deepEqual(FakeRoll.last["flags.trpg.damageParts"].map((p) => p.type), ["piercing", "cold"]);
});

test("cartão sem ataque próprio não usa a munição do ataque de outro cartão", async () => {
	const { bow } = archer([[["6", "fire"]]]);
	await bow.rollAttack({ event: shift, cardId: "m1" });
	await bow.rollDamage({ event: shift, cardId: "m2" });
	assert.deepEqual(FakeRoll.last["flags.trpg.damageParts"].map((p) => p.type), ["piercing"]);
});

test("ataque e dano pela ficha (sem cartão) continuam usando a última munição", async () => {
	const { bow } = archer([[["6", "fire"]]]);
	await bow.rollAttack({ event: shift });
	await bow.rollDamage({ event: shift });
	assert.deepEqual(FakeRoll.last["flags.trpg.damageParts"].map((p) => p.type), ["piercing", "fire"]);
});

test("item que gasta uso e também a própria carga desconta os dois", () => {
	const a = makeActor();
	const wand = makeItem(a, { id: "w", type: "consumable", system: { uses: { value: 3, max: 3, per: "charges" }, quantity: 1, consume: { type: "charges", target: "w", amount: 1 } } });
	a.items.push(wand);
	const u = wand._getUsageUpdates({ consumeUsage: true, consumeResource: true });
	assert.equal(u.itemUpdates["system.uses.value"], 1);
	assert.deepEqual(u.resourceUpdates, {});
	wand.system.uses.value = 1;
	assert.equal(wand._getUsageUpdates({ consumeUsage: true, consumeResource: true }), false, "1 carga não paga 2");
});

test("NPC com armadura equipada leva a penalidade nas perícias", () => {
	const a = makeActor({ items: [{ type: "equipment", system: { equipped: true, stealth: -4 } }, { type: "equipment", system: { equipped: false, stealth: -2 } }] });
	a.type = "npc";
	a.system.attributes.penalidadeArmadura = 0;
	Object.assign(a.system.details, { cr: 1, level: 1, xp: {} });
	a._prepareNPCData(a);
	assert.equal(a.system.attributes.penalidadeArmadura, -4);
});

test("descanso completo recupera também recurso marcado só para descanso curto", async () => {
	const a = makeActor();
	a.system.resources.primary = { value: 0, max: 3, sr: true, lr: false };
	let up;
	a.update = async (d) => { up = d; };
	a.updateEmbeddedDocuments = async () => {};
	Hooks.callAll = () => {};
	await a._rest(false, true, true);
	assert.equal(up["system.resources.primary.value"], 3);
});

test("mensagem do descanso informa todos os recuperados, inclusive só PM", () => {
	const f = Actor5e.restSummary;
	assert.equal(f("Ana", { dhp: 0, dmp: 3, dhd: 0 }), "Ana faz um descanso completo e recupera 3 pontos de magia.");
	assert.equal(f("Ana", { dhp: 5, dmp: 3, dhd: 1 }), "Ana faz um descanso completo e recupera 5 pontos de vida, 3 pontos de magia e 1 dado de vida.");
	assert.equal(f("Ana", { dhp: 1, dmp: 0, dhd: 2 }), "Ana faz um descanso completo e recupera 1 ponto de vida e 2 dados de vida.");
	assert.equal(f("Ana", { dhp: 0, dmp: 0, dhd: 0 }), "Ana faz um descanso completo.");
});

test("macro com dois itens de mesmo nome usa o item arrastado", async () => {
	const M = await import("../module/macros.js");
	const rolled = [];
	const list = ["a", "b"].map((id) => ({ id, name: "Espada", roll: () => rolled.push(id) }));
	const actor = { name: "X", items: Object.assign(list, { get: (id) => list.find((i) => i.id === id) }) };
	const old = foundry.documents.ChatMessage;
	foundry.documents.ChatMessage = { getSpeaker: () => ({ actor: "x" }) };
	game.actors = { tokens: {}, get: () => actor };
	M.rollItemMacro("Espada", "b");
	M.rollItemMacro("Espada", "não existe aqui"); // outro personagem com item de mesmo nome
	M.rollItemMacro("Espada"); // macro antiga
	foundry.documents.ChatMessage = old;
	assert.deepEqual(rolled, ["b", "a", "a"]);
});

test("ficha do personagem grava o treino original da perícia, não o alterado por efeito", () => {
	for (const f of ["character-sheet", "npc-sheet"]) {
		const h = fs.readFileSync(new URL(`../templates/actors/${f}.html`, import.meta.url), "utf8");
		const hidden = [...h.matchAll(/name="system\.skills\.\{\{skill\.key\}\}\.value" value="\{\{([\w.]+)\}\}"/g)].map((m) => m[1]);
		assert.deepEqual(hidden, Array(3).fill("skill.baseValue"), f);
	}
});

test("crítico poderoso: trocar para dano normal na janela tira o bônus", async () => {
	const DamageRoll = (await import("../module/dice/damage-roll.js")).default;
	const r = Object.create(DamageRoll.prototype);
	const die = Object.assign(new DiceTerm(), { number: 1, faces: 6, options: {}, alter() {} });
	r.terms = [die];
	r.resetFormula = () => {};
	r.options = { critical: true, powerfulCritical: true };
	r.configureDamage();
	assert.equal(r.terms.length, 3);
	r.options.critical = false;
	r.configureDamage();
	assert.equal(r.terms.length, 1);
});

test("campo alterado por efeito ativo não é gravado quando a ficha salva outra coisa", async () => {
	const { dropUntouchedOverrides } = await import("../module/form-overrides.js");
	const prepared = { system: { abilities: { str: { value: 12 }, dex: { value: 10 } }, traits: { size: "lg" } } };
	const mk = () => ({ name: "Novo", system: { abilities: { str: { value: 12 }, dex: { value: 10 } }, traits: { size: "lg" } } });
	const nested = { system: { abilities: { str: { value: 12 } }, traits: { size: "lg" } } };
	assert.deepEqual(dropUntouchedOverrides(mk(), nested, prepared), { name: "Novo", system: { abilities: { str: {}, dex: { value: 10 } }, traits: {} } });
	assert.deepEqual(dropUntouchedOverrides(mk(), { "system.abilities.str.value": 12 }, prepared).system.abilities.str, {}, "formato plano");
	const edited = mk(); edited.system.abilities.str.value = 15;
	assert.equal(dropUntouchedOverrides(edited, nested, prepared).system.abilities.str.value, 15, "editado à mão grava");
	assert.deepEqual(dropUntouchedOverrides({ name: "x" }, nested, prepared), { name: "x" });
	assert.deepEqual(dropUntouchedOverrides({ name: "x" }, undefined, prepared), { name: "x" });
});

globalThis.foundry.applications.api.DocumentSheetV2 ??= class {};
const doc = {
	name: "X", items: [],
	system: { attributes: { movement: { walk: 12, hover: false, units: "m" }, senses: { darkvision: 18, special: "", units: "m" } } },
	_source: { system: { attributes: { movement: { walk: 9, hover: false, units: "m" }, senses: { darkvision: 0, special: "", units: "m" } } } },
};
const ctxOf = async (file) => {
	const App = (await import(`../module/apps/${file}.js`)).default;
	const o = Object.create(App.prototype);
	Object.defineProperty(o, "document", { value: doc });
	return o._prepareContext({});
};

test("janelas de deslocamento e sentidos editam o valor base, sem o efeito ativo", async () => {
	assert.equal((await ctxOf("movement-config")).movement.walk, 9);
	const s = await ctxOf("senses-config");
	assert.equal(s.senses.darkvision.value, 0);
});

test("classe original vazia não é trocada pela primeira da lista ao salvar", () => {
	const h = fs.readFileSync(new URL("../templates/apps/actor-flags.html", import.meta.url), "utf8");
	assert.match(h, /name="system\.details\.originalClass"[\s\S]{0,60}<option value=""/);
});

test("janela de uso: todo tipo de item e de consumível tem nome traduzido", async () => {
	const lang = JSON.parse(fs.readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
	const has = (k) => k.split(".").reduce((o, p) => o?.[p], lang) !== undefined;
	const { itemTypeKey } = await import("../module/apps/ability-use-dialog.js");
	for (const t of template.Item.types) assert.ok(has(itemTypeKey({ type: t, system: {} })), t);
	for (const c of Object.keys(CONFIG.TRPG.consumableTypes)) assert.ok(has(itemTypeKey({ type: "consumable", system: { consumableType: c } }, true)), c);
});

test("agy r2: arremesso que gasta a si mesmo desconta 1 por ataque", async () => {
	const { a, bow } = archer([]);
	Object.assign(bow.system, { quantity: 2, consume: { type: "ammo", target: "bow", amount: 1 } });
	bow.isOwner = true;
	await bow.rollAttack({ event: shift });
	assert.equal(bow.system.quantity, 1);
	assert.ok(a);
});
test("agy r2: material e poder da Forja contam para a RD; aço-rubi vence qualquer uma", async () => {
	const C = await import("../module/combat-rules.js");
	const { bow } = archer([[["1", "piercing"]]]);
	const hit = async (sel, rd) => { bow.flags = { trpg: { forged: { sel } } }; await bow.rollDamage({ event: shift }); return C.reduceDamage({ parts: [{ type: "piercing", total: 10 }], rd, attack: FakeRoll.last["flags.trpg.attackInfo"] }).final; };
	assert.equal(await hit({}, "5/adamante"), 5);
	assert.equal(await hit({ materialId: "adamante" }, "5/adamante"), 10);
	assert.equal(await hit({ bonus: 0, poderes: ["flamejante"] }, "5/mágica"), 10);
	assert.equal(await hit({ materialId: "madeiraTollon" }, "5/mágica"), 10);
	assert.equal(await hit({ materialId: "acoRubi" }, "20"), 10);
	assert.equal(await hit({ materialId: "mitral" }, "5"), 5);
});
test("agy r2: Força negativa não mistura os tipos de dano", async () => {
	const C = await import("../module/combat-rules.js");
	assert.deepEqual(C.foldNegativeParts(["1d8", "1d6", "@halfLevel", "@strDamage"], { halfLevel: 1, strDamage: -1 }), ["1d8 - 1", "1d6", "@halfLevel"]);
	assert.deepEqual(C.foldNegativeParts(["1d8", "@x"], { x: 2 }), ["1d8", "@x"]);
});
test("agy r2: pergaminho guarda dano por turno, efeito do teste, crítico e segunda fórmula", async () => {
	const { Item5e } = await import("./helpers/fake-foundry.mjs");
	const d = await Item5e.createScrollFromSpell({ name: "R", type: "spell", flags: { trpg: { dot: { rounds: 2 }, saveEffect: "full", altLabel: "Outro" } }, system: { level: 2, formula: "1d6", critical: { threshold: 19 }, description: { value: "" } } });
	assert.deepEqual([d.system.formula, d.system.critical.threshold, d.flags.trpg.dot.rounds, d.flags.trpg.saveEffect, d.flags.trpg.altLabel], ["1d6", 19, 2, "full", "Outro"]);
});
