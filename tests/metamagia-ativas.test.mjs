// Metamagia mudando o resultado (p. 106–108), fórmula alternativa e magias que continuam ativas.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeActor, makeItem } from "./helpers/fake-foundry.mjs";

const data = JSON.parse(fs.readFileSync(new URL("../data/acervo-magias.json", import.meta.url), "utf8"));
const A = await import("../module/acervo.js");
const M = await import("../module/metamagia.js");
globalThis.window ??= { innerWidth: 1000 };
const ev = { shiftKey: true, clientY: 100 };
class NumericTerm { constructor(d) { this.options = d.options ?? {}; this.number = d.number; } get total() { return this.number; } async evaluate() { return this; } }
class OperatorTerm { constructor(d) { this.operator = d.operator; this.options = {}; } async evaluate() { return this; } }
class DiceTerm { constructor(n, f, t) { this.number = n; this.faces = f; this.total = t; this.options = {}; } }
let per = 3; // cada dado sai 3
class Roll {
	constructor(formula, data = {}, options = {}) {
		this.data = data; this.options = options;
		this.source = String(formula).replace(/@([\w.]+)/g, (_, k) => k.split(".").reduce((a, p) => a?.[p], data) ?? 0);
		this.terms = this.source.split("+").map((x) => x.trim()).flatMap((n, i) => { const m = n.match(/^(\d*)d(\d+)/); return [...(i ? [new OperatorTerm({ operator: "+" })] : []), m ? new DiceTerm(Number(m[1] || 1), Number(m[2]), Number(m[1] || 1) * per) : new NumericTerm({ number: Number(n) })]; });
	}
	get formula() { return this.source; }
	resetFormula() {}
	get total() { return this._total ?? this.terms.reduce((s, t) => s + (t.total ?? 0), 0); }
	async evaluate() { this._total = this.terms.reduce((s, t) => s + (t.total ?? 0), 0); return this; }
	async toMessage(m) { Roll.last = m; Roll.lastTotal = this.total; return { ...m, flags: m.flags ?? {}, setFlag: async () => {} }; }
	static replaceFormulaData(f, d) { return f.replace(/@([\w.]+)/g, (_, k) => k.split(".").reduce((a, p) => a?.[p], d) ?? 0); }
}
foundry.dice.Roll = Roll;
foundry.dice.terms = { NumericTerm, OperatorTerm, DiceTerm, Die: DiceTerm };
CONFIG.Dice = { DamageRoll: Roll };
foundry.utils.escapeHTML = (s) => s;
const posted = [];
foundry.documents.ChatMessage = { create: async (d) => (posted.push(d), d), getSpeaker: () => ({}) };
const gm = { id: "gm", isGM: true, isSelf: true, targets: new Set() };
game.user = gm; game.users = Object.assign([gm], { activeGM: gm });
game.settings.get = () => false;

const caster = (level = 6) => { const a = makeActor({ abilities: { int: 18, str: 14 }, classes: [{ levels: level, bab: "low" }] }); a.uuid = "Actor.m"; a.name = "Mago"; a.hasPlayerOwner = true; a.effects = []; a.createEmbeddedDocuments = async (_t, l) => l.map((d) => { const fx = { ...structuredClone(d), id: `e${a.effects.length}`, uuid: `e${a.effects.length}` }; fx.update = async (u) => { for (const [k, v] of Object.entries(u)) fx.flags.trpg.active[k.split(".").pop()] = v; }; fx.delete = async () => a.effects.splice(a.effects.indexOf(fx), 1); a.effects.push(fx); return fx; }); return a; };
const cast = (a, name, metas = []) => {
	const s = data.spells.find((x) => x.name === name); assert.ok(s, name);
	const d = A.acervoItemData(s);
	d.flags.trpg.metamagics = Object.fromEntries(metas.map((n, i) => [`m${i}`, { name: n, pm: M.METAMAGIAS.find((x) => x.name === n)?.pm ?? 1, sort: i }]));
	const it = makeItem(a, { type: "spell", id: s.id, name: d.name, system: d.system, flags: d.flags });
	it.uuid = `Actor.m.Item.${s.id}`; it.labels = { damageTypes: "" }; a.items.push(it);
	return it;
};
const dmg = async (it, o = {}) => { Roll.last = null; await it.rollDamage({ event: ev, ...o }); return { total: Roll.lastTotal, parts: Roll.last["flags.trpg.damageParts"], msg: Roll.last }; };
beforeEach(() => { posted.length = 0; per = 3; });

test("nomes de metamagia são reconhecidos nas formas do livro e da mesa", () => {
	const f = (...n) => M.metaEffects(n.map((name) => ({ name, pm: 1 })));
	assert.equal(f("Ampliar Magia").area, 2);
	assert.equal(f("Magia Ampliada").area, 2);
	assert.equal(f("maximizada").maximize, true);
	assert.equal(f("Potencializar Magia").empower, true);
	assert.equal(f("Potencializar Invocação").empower, false);
	assert.equal(f("Estendida").duration, 2);
	assert.equal(f("Aumentar Magia").range, 2);
	assert.equal(f("Acelerada").quicken, true);
	assert.equal(M.metaEffects([{ name: "Elevar Magia", pm: 3 }]).raise, 3);
	assert.deepEqual(f("Magia Silenciosa"), M.metaEffects([]));
});
test("Bola de Fogo nível 6: normal 6d6+3; maximizada 39; potencializada +50% com o bônus", async () => {
	assert.equal((await dmg(cast(caster(), "Bola de Fogo"))).total, 21);
	assert.equal((await dmg(cast(caster(), "Bola de Fogo", ["Maximizar Magia"]))).total, 39);
	const e = await dmg(cast(caster(), "Bola de Fogo", ["Potencializar Magia"]));
	assert.equal(e.total, 31, "21 + 10 (arredonda para baixo, como no exemplo do livro)");
	assert.equal(e.parts.reduce((s, p) => s + p.total, 0), 31, "as partes somam o total");
});
test("maximizada + potencializada: máximo mais metade do rolado", async () => {
	assert.equal((await dmg(cast(caster(), "Bola de Fogo", ["Maximizar Magia", "Potencializar Magia"]))).total, 39 + 10);
});
test("maximizada + potencializada com bônus digitado na janela: metade do bônus também entra", async () => {
	const it = cast(caster(), "Bola de Fogo", ["Maximizar Magia", "Potencializar Magia"]);
	Roll.prototype.configureDialog = async function () { this.terms.push(new OperatorTerm({ operator: "+" }), new NumericTerm({ number: 4 })); return this; };
	const r = await dmg(it, { event: { clientY: 1 } });
	delete Roll.prototype.configureDialog;
	assert.equal(r.total, 43 + 12, "36+3+4 e metade de (18+3+4)");
});
test("potencializada mantém os tipos (Tempestade Glacial)", async () => {
	const p = (await dmg(cast(caster(1), "Tempestade Glacial", ["Potencializar Magia"]))).parts;
	assert.deepEqual(p.map((x) => [x.type, x.total]), [["bludgeoning", 13], ["cold", 9]]);
});
test("dano fixo não muda com Maximizar nem Potencializar", async () => {
	assert.equal((await dmg(cast(caster(1), "Doença Plena", ["Maximizar Magia", "Potencializar Magia"]))).total, 100);
});
test("metamagia não muda arma nem habilidade", async () => {
	const a = caster();
	const w = makeItem(a, { type: "weapon", system: { actionType: "mwak", damage: { parts: [["1d6", "slashing"]], versatile: "" } }, flags: { trpg: { autoDamage: false, metamagics: { a: { name: "Maximizar Magia", pm: 3 } } } } });
	w.labels = { damageTypes: "" };
	assert.equal((await dmg(w)).total, 3);
});
test("cura também é efeito variável: maximizada cura o máximo", async () => {
	assert.equal((await dmg(cast(caster(), "Curar Ferimentos Graves", ["Maximizar Magia"]))).total, 29);
});
test("Ampliar dobra a área; Estender dobra turnos do dano contínuo; Elevar sobe a CD", () => {
	const a = caster();
	assert.equal(cast(a, "Bola de Fogo", ["Ampliar Magia"]).areaTarget.value, 12);
	assert.equal(cast(a, "Bola de Fogo").areaTarget.value, 6);
	assert.equal(cast(a, "Praga de Insetos", ["Estender Magia"]).dotData.turns, "20");
	assert.equal(cast(a, "Calafrio Caótico de Nimb", ["Estender Magia"]).dotData.turns, "(1d4) * 2");
	const base = cast(a, "Bola de Fogo"), up = cast(a, "Bola de Fogo", ["Elevar Magia"]);
	assert.equal(up.getSaveDC() - base.getSaveDC(), 1);
	assert.equal(up.spellCostPM, 4);
});
test("dano contínuo maximizado e potencializado", () => {
	const a = caster();
	assert.deepEqual(cast(a, "Flecha Ácida", ["Maximizar Magia"]).dotData.formulas, ["8"]);
	assert.deepEqual(cast(a, "Flecha Ácida", ["Potencializar Magia"]).dotData.formulas, ["floor((2d4) * 1.5)"]);
	assert.deepEqual(cast(a, "Calafrio Caótico de Nimb", ["Maximizar Magia"]).dotData.formulas, ["4 + 3", "4"], "dado que explode não vira infinito");
});
test("fórmula alternativa: em tempestade 5d10, com ½ nível, e nome no botão", async () => {
	const it = cast(caster(10), "Convocar Tempestade de Relâmpagos");
	assert.equal(it.system.damage.versatile, "5d10");
	assert.equal(it.flags.trpg.altLabel, "Em tempestade");
	const r = await dmg(it, { versatile: true });
	assert.equal(r.total, 5 * 3 + 5);
	assert.equal(r.parts[0].type, "lightning");
});
test("Lâmina Invisível soma o modificador da habilidade de conjuração", async () => {
	assert.equal((await dmg(cast(caster(1), "Lâmina Invisível"))).total, 4 * 3 + 4);
});
test("Esfera Flamejante: área que machuca no início do turno, Reflexos anula", () => {
	const d = cast(caster(), "Esfera Flamejante").dotData;
	assert.equal(d.who, "area");
	assert.equal(d.save.effect, "negates");
	assert.equal(d.turns, "10");
});

test("cada novo relâmpago é um ataque novo: soma o ½ nível em todo uso", async () => {
	const it = cast(caster(6), "Convocar Relâmpagos");
	assert.equal((await dmg(it)).total, 12);
	assert.equal((await dmg(it)).total, 12);
});

/* ---------- Continua ativa ---------- */
const { startActive, tickActive, useActive } = await import("../module/active-spell.js");
const mkCombat = (a) => { const c = { id: "c" + Math.random(), started: true, round: 1, turn: 0, combatants: [{ actor: a }, { actor: { uuid: "o", effects: [] } }] }; Object.defineProperty(c, "combatant", { get: () => c.combatants[c.turn] }); return c; };
const round = async (c) => { c.turn = 1; await tickActive(c, { turn: 1 }, { direction: 1 }); c.turn = 0; c.round++; await tickActive(c, { round: c.round, turn: 0 }, { direction: 1 }); };

test("Convocar Relâmpagos fica ativa 10 rodadas e lembra a ação a cada turno do conjurador", async () => {
	const a = caster();
	const it = cast(a, "Convocar Relâmpagos");
	await startActive(it);
	assert.equal(a.effects.length, 1);
	const c = mkCombat(a);
	await round(c);
	assert.equal(posted.length, 1);
	assert.match(posted[0].content, /ação padrão/);
	assert.match(posted[0].content, /data-trpg-active/);
	for (let i = 0; i < 12; i++) await round(c);
	assert.equal(posted.filter((m) => /data-trpg-active/.test(m.content)).length, 9);
	assert.equal(posted.filter((m) => /terminou/.test(m.content)).length, 1);
	assert.equal(a.effects.length, 0);
});
test("usar de novo mostra o cartão sem cobrar PM; Raio de Sol acaba no 5º raio", async () => {
	const a = caster();
	a.system.attributes.mp = { value: 10, temp: 0, max: 10 };
	const it = cast(a, "Raio de Sol");
	let cards = 0; it.displayCard = async () => { cards++; };
	await startActive(it);
	const fx = a.effects[0];
	for (let i = 0; i < 4; i++) assert.equal(await useActive(a, fx.id), true);
	assert.equal(cards, 4);
	assert.equal(a.system.attributes.mp.value, 10);
	assert.equal(a.effects.length, 0, "1 ao lançar + 4 = 5 raios");
	assert.equal(await useActive(a, fx.id), false);
});
test("lançar de novo renova em vez de duplicar; Estender dobra", async () => {
	const a = caster();
	const it = cast(a, "Choque Estático", ["Estender Magia"]);
	await startActive(it); await startActive(it);
	assert.equal(a.effects.length, 1);
	assert.equal(a.effects[0].flags.trpg.active.left, 20);
});
test("limite de 1 uso: o lançamento já gastou, não oferece outro", async () => {
	const a = caster();
	const it = cast(a, "Choque Estático");
	it.flags.trpg.active.uses = 1;
	await startActive(it);
	assert.equal(a.effects.length, 0);
});
test("magia instantânea não fica ativa", async () => {
	const a = caster();
	await startActive(cast(a, "Bola de Fogo"));
	assert.equal(a.effects.length, 0);
});
