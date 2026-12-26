// Talentos e habilidades: achados da revisão (rodada 9) conferidos no livro e no motor real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ELITE, F, P, add, hero, lib, lv } from "./helpers/ficha.mjs";
import { makeActor } from "./helpers/fake-foundry.mjs";
const E = await import("../module/efeitos.js");
const C = await import("../module/combat-rules.js");
const L = await import("../module/livros.js");
const feat = (id) => lib.feats.find((f) => f.id === id);
/** Talento como item da ficha, já ligado. */
const asItem = (id, { active = true, choice } = {}) => {
	const f = feat(id);
	return { name: f.name, type: "feat", flags: { trpg: { fx: [...(f.fx ?? []), ...(f.toggle?.fx ?? [])], toggle: !!f.toggle, active, req: f.req ?? "", choice } } };
};
const weapon = (name, o = {}) => ({ name, type: "weapon", system: { equipped: true, actionType: "mwak", weaponType: "simpleM", properties: {}, damage: { parts: [["1d6", "slashing"]] }, ...o } });
const armor = (type) => ({ name: type, type: "equipment", system: { equipped: true, armor: { type, value: type === "shield" ? 2 : 4 } } });
const spellRay = { name: "Raio", type: "spell", system: { actionType: "rsak", damage: { parts: [["1d6", "fire"]] } } };
const get = (a, name) => a.items.find((i) => i.name === name);
const bonus = (a, name, kind) => { const r = E.itemBonus(a, get(a, name), kind); return kind === "damage" ? r.formulas.join("+") : r.total; };
const boxes = (a, name, kind) => E.itemSituational(a, get(a, name), kind);
const STATS = { str: 16, dex: 14, con: 16, int: 14, wis: 10, cha: 14 };
const who = (...items) => makeActor({ abilities: STATS, items });

test("Ataque Preciso e Ataque Sagaz entram sozinhos na arma leve, e só nela", () => {
	const a = who(asItem("ataque-preciso"), asItem("ataque-sagaz"), weapon("Adaga", { properties: { lgt: true } }), weapon("Machado"));
	assert.equal(bonus(a, "Adaga", "damage"), "2+1d6");
	assert.equal(boxes(a, "Adaga", "damage").length, 0);
	assert.equal(bonus(a, "Machado", "damage"), "");
});

test("Casca Grossa vale com escudo e não vale com armadura", () => {
	const ac = (...x) => who(asItem("casca-grossa"), ...x).bookEffects.sum(["ac"]).total;
	assert.deepEqual([ac(), ac(armor("shield")), ac(armor("light"))], [3, 3, 0]);
});

test("Bloqueio Ambidestro: +1 na CA com duas armas ou arma dupla em uso", () => {
	const ac = (...x) => who(asItem("bloqueio-ambidestro"), ...x).bookEffects.sum(["ac"]).total;
	assert.equal(ac(weapon("Adaga"), weapon("Espada Curta")), 1);
	assert.equal(ac(weapon("Bordão")), 1);
	assert.equal(ac(weapon("Espada Longa")), 0);
	assert.equal(ac(weapon("Adaga"), weapon("Arco Curto", { actionType: "rwak", properties: { amm: true } })), 0, "arco não é a segunda arma");
	assert.equal(ac(weapon("Adaga"), weapon("Mordida", { weaponType: "natural" })), 0);
});

test("Golpe com Duas Mãos: sozinho em arma de duas mãos, caixa em arma de uma mão, nada em arma leve", () => {
	const a = who(asItem("golpe-com-duas-maos"), weapon("Montante", { properties: { two: true } }), weapon("Espada Longa"), weapon("Adaga", { properties: { lgt: true } }), weapon("Garra", { weaponType: "natural" }));
	assert.equal(bonus(a, "Montante", "damage"), "3");
	assert.deepEqual([boxes(a, "Montante", "damage").length, boxes(a, "Espada Longa", "damage").length, boxes(a, "Adaga", "damage").length, boxes(a, "Garra", "damage").length], [0, 1, 0, 0]);
});

test("talentos de tiro valem para arma, não para magia de toque", () => {
	const bow = weapon("Arco Curto", { actionType: "rwak", properties: { amm: true } });
	const knife = weapon("Faca de Arremesso", { actionType: "rwak", properties: { thr: true } });
	const a = who(asItem("na-mosca"), asItem("tiro-certeiro"), asItem("tiro-multiplo"), bow, knife, spellRay);
	assert.equal(bonus(a, "Arco Curto", "damage"), "2");
	assert.equal(bonus(a, "Raio", "damage"), "");
	assert.deepEqual([boxes(a, "Arco Curto", "attack").length, boxes(a, "Raio", "attack").length], [1, 0]);
	assert.deepEqual([bonus(a, "Arco Curto", "attack"), bonus(a, "Faca de Arremesso", "attack")], [-4, 0], "Tiro Múltiplo: só arma que dispara");
	const b = who(asItem("tiro-rapido"), bow, weapon("Adaga"));
	assert.deepEqual([bonus(b, "Arco Curto", "attack"), bonus(b, "Adaga", "attack")], [-2, -2], "Tiro Rápido: −2 em todos os ataques");
});

test("Torcida, Mobilidade e terreno ligam num clique e mexem na CA", () => {
	for (const [id, n] of [["torcida", 1], ["mobilidade", 2], ["terreno-familiar", 2]]) {
		assert.equal(who(asItem(id, { active: false })).bookEffects.sum(["ac"]).total, 0, id);
		assert.equal(who(asItem(id)).bookEffects.sum(["ac"]).total, n, id);
	}
	assert.equal(who(asItem("terreno-familiar")).bookEffects.sum(["skill", "skill.prc"]).total, 2);
	assert.equal(feat("mobilidade").uses.duration.value, 1, "desliga sozinha na rodada seguinte");
	const plan = add(hero(), ...Array(7).fill(0).map((_, i) => lv("ranger", i === 2 ? { picks: { "terreno-predileto": ["floresta"] } } : {})), lv("ranger", { picks: { "terreno-predileto": ["montanha"], "terreno-predileto+": ["floresta"] } }));
	const t = F.planItems(plan, lib).filter((i) => /Floresta|Montanha/.test(i.name)).map((i) => [i.name, i.flags.trpg.toggle, i.flags.trpg.fx.find((e) => e.target === "ac")]);
	assert.deepEqual(t.map(([, on, e]) => [on, e.value, e.when]), [[true, 4, undefined], [true, 2, undefined]], "o aumento do 8º nível vai para o terreno escolhido");
});

test("Ataque furtivo já vem marcado contra alvo desprevenido", () => {
	const furtivo = lib.classes.find((c) => c.id === "ladino").features.find((f) => f.id === "ataque-furtivo").fx;
	const a = who({ name: "Ataque furtivo", type: "feat", flags: { trpg: { fx: furtivo } } }, weapon("Adaga"));
	const box = (statuses, effects = []) => { const foe = makeActor({ statuses }); foe.effects = effects; return a.bookEffects.situational(["damage"], get(a, "Adaga"), [foe])[0].active; };
	assert.deepEqual([box([]), box(["desprevenido"])], [false, true]);
	a.uuid = "Actor.x";
	const c = who({ name: "Ataque furtivo", type: "feat", flags: { trpg: { fx: furtivo } } }, weapon("Adaga"));
	c.uuid = "Actor.eu"; c.prepareBaseData(); c.prepareDerivedData();
	const foe = makeActor({}); foe.effects = [{ flags: { trpg: { feint: { by: "Actor.eu" } } } }];
	const sees = (x) => x.bookEffects.situational(["damage"], get(x, "Adaga"), [foe])[0].active;
	assert.deepEqual([sees(c), sees(a)], [true, false], "finta só abre a guarda para quem fintou");
});

test("arma de outro tamanho: −4 (ou −2 com Empunhadura Poderosa, só na maior) e o dado muda", () => {
	const big = (n, ...x) => { const w = weapon("Montante", { damage: { parts: [["2d6", "slashing"]] } }); w.flags = { trpg: { sizeStep: n } }; const a = who(...x, w); return get(a, "Montante"); };
	const eq = asItem("empunhadura-poderosa");
	assert.deepEqual([big(0).sizePenalty, big(1).sizePenalty, big(-1).sizePenalty, big(1, eq).sizePenalty, big(-1, eq).sizePenalty], [0, -4, -4, -2, -4]);
	assert.deepEqual([big(1).damageSteps, big(-1).damageSteps], [1, -1]);
	assert.ok(big(1).getAttackToHit().parts.includes("-4"));
});

test("habilidades com CD 10 + ½ nível + atributo saem com o teste pronto", () => {
	const save = (id, choice) => { const plan = add(hero({ abilities: { ...ELITE, cha: 14, wis: 14 } }), lv("clerigo", { feats: [{ id, ...(choice ? { choice } : {}) }] })); return F.planItems(plan, lib).find((i) => i.name === feat(id).name).system.save; };
	assert.deepEqual([save("expulsar-fascinar-mortos-vivos").ability, save("expulsar-fascinar-mortos-vivos").scaling], ["will", "cha"]);
	assert.deepEqual([save("ataque-atordoante").ability, save("ataque-atordoante").scaling], ["fortitude", "wis"]);
	for (const id of ["expulsar-fascinar-mortos-vivos", "ataque-atordoante", "flerte-estrategico", "insulto-sagaz"]) assert.ok(feat(id).buff, `${id}: botão Aplicar efeito`);
});

test("Expulsão Aprimorada: +2 só na CD de Expulsar/Fascinar", () => {
	const fx = feat("expulsao-aprimorada").fx;
	assert.ok(fx.every((e) => L.isKnownTarget(e.target)));
	const item = (id) => ({ name: id, type: "feat", flags: { trpg: { livro: { id } } }, system: { actionType: "save", save: { ability: "will", dc: null, scaling: "cha" } } });
	const a = who({ name: "Expulsão Aprimorada", type: "feat", flags: { trpg: { fx } } }, item("expulsar-fascinar-mortos-vivos"), item("outra"));
	const dc = (n) => get(a, n).getSaveDC();
	assert.equal(dc("expulsar-fascinar-mortos-vivos") - dc("outra"), 2);
});

test("Autossuficiente tira o −5 de curar a si mesmo; não dá +5", () => {
	assert.equal(feat("autossuficiente").fx.some((e) => e.target === "skill.cur"), false);
	const box = (...x) => who(...x).getConditionals(["skill", "skill.cur"]).find((c) => c.id === "sit-autocura");
	assert.equal(box()?.value, "-5");
	assert.equal(box(asItem("autossuficiente")), undefined);
});

test("empate total em teste oposto: os dois rolam de novo", async () => {
	const rolls = [10, 3, 15]; // o alvo empata; depois novo d20 de cada um
	const next = () => rolls.shift();
	const r = await C.settleOpposed({ total: 15, d20: 10 }, 5, next);
	assert.deepEqual([r.winner, r.again, r.theirs], ["b", [8, 20], { total: 20, d20: 15 }]);
	const plain = await C.settleOpposed({ total: 15, d20: 10 }, 5, () => 4);
	assert.deepEqual([plain.winner, plain.again, plain.theirs.total], ["a", null, 9]);
});

test("CA com condição que o sistema não sabe: o mestre é avisado quando ela mudaria o resultado", () => {
	const a = who({ name: "Mão Interposta", type: "feat", flags: { trpg: { fx: [{ target: "ac", value: 4, when: "contra o oponente escolhido" }] } } });
	assert.match(E.acNote(a, null, { total: 17, ac: 15, hit: true }), /\+4 na CA contra o oponente escolhido \(Mão Interposta\).*erraria/);
	assert.equal(E.acNote(a, null, { total: 25, ac: 15, hit: true }), "");
	assert.equal(E.acNote(a, null, { total: 12, ac: 15, hit: false }), "");
	assert.equal(E.acNote(who(), null, { total: 17, ac: 15, hit: true }), "");
});
