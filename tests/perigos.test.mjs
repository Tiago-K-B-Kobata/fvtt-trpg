// Perigos na mesa: venenos, doenças, armadilhas e ambiente (Básico p. 84 e 235–238), com a ficha real.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chat, dice, docs, mesa, token, viva } from "./helpers/viva.mjs";
import * as P from "../module/perigos.js";
import { undoDamage } from "../module/desfazer.js";
import { markAgainst } from "../module/efeitos.js";
mesa();
const book = JSON.parse(fs.readFileSync(new URL("../data/livros/basico-perigos.json", import.meta.url), "utf8"));
const get = (list, id) => book[list].find((x) => x.id === id) ?? assert.fail(id);
const poison = (id) => P.fromPoison(get("poisons", id));
const disease = (id) => P.fromDisease(get("diseases", id));
const hz = (a) => a.effects.find((e) => e.flags.trpg?.hazard);
const last = () => chat.at(-1).data;
const hp = (a) => a.system.attributes.hp.value;

test("veneno: falhou perde a habilidade; passou não sofre nada ou sofre a versão menor", async () => {
	const a = viva({}, { saves: [14, 15, 5, 30] });
	dice.push(4);
	await P.expose([token(a)], poison("erva-azul"));
	assert.equal(a.system.abilities.con.damage, 4);
	assert.match(last().rows[0].outcome, /−4 Constituição/);
	assert.deepEqual(a.tests[0], { id: "fortitude", against: ["veneno"], extra: 0 });
	await P.expose([token(a)], poison("erva-azul"));
	assert.equal(a.system.abilities.con.damage, 4);
	dice.push(7, 2);
	await P.expose([token(a)], poison("essencia-de-sombra"));
	await P.expose([token(a)], poison("essencia-de-sombra"));
	assert.equal(a.system.abilities.str.damage, 9, "7 da falha e 2 de quem passou");
	assert.equal(hz(a), undefined, "efeito único não fica na ficha");
});

test("veneno que repete: fica na ficha até o último teste, mesmo passando no primeiro", async () => {
	const a = viva({}, { saves: [30, 5] });
	dice.push(2, 8);
	await P.expose([token(a)], poison("extrato-de-lotus-negra"));
	assert.equal(a.system.abilities.con.damage, 2);
	assert.equal(P.hazardStatus(hz(a).flags.trpg.hazard), "Falta 1 teste, daqui a 1 minuto");
	await P.testHazard(hz(a));
	assert.equal(a.system.abilities.con.damage, 10);
	assert.equal(hz(a), undefined);
});

test("veneno com atraso não testa na hora; Cura dá +5 só no próximo teste", async () => {
	const a = viva({}, { saves: [14, 14] });
	await P.expose([token(a)], poison("oleo-ocre"));
	assert.equal(a.tests.length, 0);
	assert.match(last().rows[0].outcome, /1 hora/);
	await P.markCared(hz(a));
	dice.push(3, 6);
	await P.testHazard(hz(a));
	await P.testHazard(hz(a));
	assert.deepEqual(a.tests.map((t) => t.extra), [5, 0]);
	assert.equal(a.system.abilities.con.damage, 9);
});

test("paralisia e sono entram como condição com a duração do livro; PV sem RD", async () => {
	const a = viva({}, { saves: [1, 1, 1] });
	await P.expose([token(a)], poison("raiz-paralisante"));
	const fx = a.effects.find((e) => e.statuses.has("paralisado"));
	assert.equal(fx.duration?.value ?? fx.duration?.rounds, 600);
	dice.push(1200);
	await P.expose([token(a)], poison("sonifero"));
	assert.ok(a.statuses.has("inconsciente"));
	dice.push(9);
	await P.expose([token(a)], poison("veneno-de-cascavel"));
	assert.equal(hp(a), 31);
});

test("imunes: golem, morto-vivo e druida de 9º; paladino só às doenças mundanas", async () => {
	for (const type of ["construto", "mortoVivo"]) { const a = viva({}, { type }); await P.expose([token(a)], poison("erva-azul")); assert.equal(a.tests.length, 0); assert.equal(last().rows[0].outcome, "Imune"); }
	const holy = () => viva({ items: [{ type: "feat", name: "Saúde divina", flags: { trpg: { fx: [{ target: "imm.doenca", value: 1, when: "doenças mundanas" }] } } }] }, { saves: [1, 1] });
	const p = holy();
	await P.expose([token(p)], disease("tremores")); assert.equal(p.tests.length, 0);
	await P.expose([token(p)], disease("podridao-da-mumia")); assert.ok(hz(p), "doença mágica pega");
});

test("doença: cada dia repete; dois sucessos seguidos curam, falha recomeça a conta, e a múmia só com magia", async () => {
	const a = viva({}, { saves: [1, 20, 1, 20, 20] });
	dice.push(2, 3);
	await P.expose([token(a)], disease("febre-escarlate"));
	assert.equal(a.system.abilities.str.damage, 2);
	assert.equal(P.hazardStatus(hz(a).flags.trpg.hazard), "Um teste por dia. Cura com 2 sucessos seguidos");
	await P.restHazards(a);
	assert.match(P.hazardStatus(hz(a).flags.trpg.hazard), /Falta 1 sucesso/);
	await P.restHazards(a);
	assert.equal(a.system.abilities.str.damage, 5);
	await P.restHazards(a); await P.restHazards(a);
	assert.equal(hz(a), undefined);
	assert.match(last().rows[0].outcome, /Curado/);
	const m = viva({}, { saves: [1, 20, 20, 20, 20] });
	await P.expose([token(m)], disease("podridao-da-mumia"));
	for (let i = 0; i < 4; i++) await P.restHazards(m);
	assert.ok(hz(m));
	await P.expose([token(m)], disease("podridao-da-mumia"));
	assert.match(last().rows[0].outcome, /Já está doente/);
});

test("enjoo cegante: perdeu 2 ou mais, testa de novo ou fica cego; febre demoníaca: dano tira Constituição para sempre", async () => {
	const a = viva({}, { saves: [1, 1] });
	dice.push(3);
	await P.expose([token(a)], disease("enjoo-cegante"));
	assert.ok(a.statuses.has("cego"));
	const b = viva({}, { saves: [1, 30, 1] });
	dice.push(1);
	await P.expose([token(b)], disease("febre-demoniaca"));
	await P.hurtWhileSick(b);
	assert.equal(b.system.abilities.con.loss, 0);
	await P.hurtWhileSick(b);
	assert.equal(b.system.abilities.con.loss, 1);
});

test("armadilha: passar evita ou reduz à metade, com RD; a agulha ainda envenena; duas lâminas, dois testes", async () => {
	const a = viva({}, { saves: [25, 1, 20, 1, 1] });
	await P.springTrap([token(a)], get("traps", "virote"));
	assert.equal(hp(a), 40);
	dice.push(10);
	await P.springTrap([token(a)], get("traps", "virote"));
	assert.equal(hp(a), 30);
	assert.deepEqual(a.tests[1].against, ["armadilha"]);
	dice.push(17);
	await P.springTrap([token(a)], get("traps", "armadilha-de-fogo"));
	assert.equal(hp(a), 22, "metade de 17");
	dice.push(5);
	await P.springTrap([token(a)], get("traps", "agulha-envenenada"), { book });
	assert.equal(hp(a), 16, "1 da agulha e 5 do veneno");
	const b = viva({}, { saves: [1, 1] });
	dice.push(12, 15);
	await P.springTrap([token(b)], get("traps", "estatua-executora"));
	assert.equal(hp(b), 13);
});

test("área: um dano só para todos; quem é imune a veneno não sofre o gás; sala esmagadora não tem teste", async () => {
	const [a, b] = [viva({}, { saves: [1] }), viva({}, { saves: [30] })];
	dice.push(20);
	await P.springTrap([token(a), token(b)], get("traps", "parede-instavel"));
	assert.deepEqual([hp(a), hp(b)], [20, 30]);
	const g = viva({}, { type: "construto" });
	await P.springTrap([token(g)], get("traps", "gas-venenoso-vaporizado"));
	assert.equal(g.effects.length, 0);
	const c = viva({}, { saves: [1] });
	await P.springTrap([token(c)], get("traps", "gas-venenoso-vaporizado"));
	assert.deepEqual([c.effects[0].flags.trpg.dot.left, c.effects[0].flags.trpg.dot.formulas], [4, ["1d12"]]);
	dice.push(33);
	await P.springTrap([token(c)], get("traps", "sala-esmagadora"));
	assert.equal(hp(c), 7);
});

test("o cartão da armadilha desfaz tudo de uma vez: PV, condição e veneno", async () => {
	const a = viva({}, { saves: [1, 1] });
	await P.springTrap([token(a)], get("traps", "rede"));
	assert.ok(a.statuses.has("enredado"));
	const card = chat.at(-1);
	assert.equal(await undoDamage(card), true);
	assert.equal(a.statuses.size, 0);
	await P.expose([token(a)], poison("extrato-de-lotus-negra"));
	const fx = hz(a); const before = structuredClone(fx.flags.trpg.hazard); const lost = a.system.abilities.con.damage;
	await P.testHazard(fx);
	await undoDamage(chat.at(-1));
	assert.deepEqual([hz(a).flags.trpg.hazard, a.system.abilities.con.damage], [before, lost], "volta também o veneno que tinha acabado");
});

test("o que o NPC rolou não aparece no cartão público", async () => {
	const n = viva({}, { saves: [13], player: false, name: "Orc" });
	chat.length = 0;
	await P.expose([token(n)], poison("erva-azul"));
	const pub = chat.filter((m) => !m.whisper?.length);
	assert.ok(pub.length && !JSON.stringify(pub).includes("13"));
	assert.ok(JSON.stringify(chat.filter((m) => m.whisper?.length)).includes("13"));
});

test("queda: 1d6 por 1,5m até 40d6, água tira 6m, objeto muito pesado dobra", () => {
	assert.deepEqual([P.fallDice(3), P.fallDice(4), P.fallDice(60), P.fallDice(90)], ["2d6", "2d6", "40d6", "40d6"]);
	assert.deepEqual([P.fallDice(9, { water: true }), P.fallDice(6, { water: true }), P.fallDice(3, { heavy: true }), P.fallDice(1)], ["2d6", "", "4d6", ""]);
});

test("ambiente: a CD sobe a cada teste e zera no descanso; duas falhas na fumaça ferem", async () => {
	const a = viva({}, { saves: [15, 15, 1, 1] });
	const cold = get("environment", "calor-e-frio");
	assert.equal((await P.testEnvironment([token(a)], cold, "forte"))[0].success, true);
	assert.equal((await P.testEnvironment([token(a)], cold, "forte"))[0].success, false, "a CD já é 16");
	assert.deepEqual(a.tests[0].against, ["clima"]);
	const smoke = get("environment", "fumaca"); const before = hp(a);
	await P.testEnvironment([token(a)], smoke); assert.equal(hp(a), before);
	await P.testEnvironment([token(a)], smoke); assert.ok(hp(a) < before);
	await P.restHazards(a);
	assert.equal(P.exposureCount(a, cold, "forte"), 0);
});

test("sufocamento: desmaia, e desmaiado perde 1 de Constituição por rodada até morrer", async () => {
	const a = viva({ abilities: { con: 3 } }, { saves: [1] });
	const s = get("environment", "sufocamento");
	await P.testEnvironment([token(a)], s);
	assert.ok(a.statuses.has("inconsciente"));
	for (let i = 0; i < 3; i++) await P.testEnvironment([token(a)], s);
	assert.equal(a.system.abilities.con.effectiveValue, 0);
	assert.equal(a.system.attributes.hp.state, "morto");
});

test("remédios: Remover Veneno, Remover Doença e Restauração Menor", async () => {
	const a = viva({}, { saves: [1, 1, 1] });
	await P.expose([token(a)], poison("extrato-de-lotus-negra"));
	await P.expose([token(a)], disease("tremores"));
	assert.equal(P.ailments(a).length, 2);
	await P.cleanse([token(a)], { name: "Remover Veneno", poison: true });
	assert.equal(P.ailments(a).length, 1);
	assert.equal(a.system.abilities.con.damage, 0, "cura qualquer efeito causado pelo veneno (p. 238)");
	assert.ok(a.system.abilities.dex.damage > 0, "o da doença fica");
	await P.cleanse([token(a)], { name: "Remover Doença", disease: true });
	assert.equal(P.ailments(a).length, 0);
	dice.push(2);
	const d = a.system.abilities.dex.damage;
	await P.cleanse([token(a)], { name: "Restauração Menor", ability: "1d4" });
	assert.equal(a.system.abilities.dex.damage, d - 2);
});

test("as caixas 'contra venenos' e 'contra armadilhas' marcam sozinhas, também as que o jogador escreveu", () => {
	const list = [{ name: "Vigor anão: contra venenos e magia", active: false }, { name: "Sentir armadilhas: contra armadilhas", active: false }, { name: "Vontade de Ferro: contra magias de fogo", active: false }, { name: "contra doença e veneno", active: false }];
	const on = (...t) => markAgainst(list, t).map((c) => c.active);
	assert.deepEqual(on("veneno"), [true, false, false, true]);
	assert.deepEqual(on("armadilha"), [false, true, false, false]);
	assert.deepEqual(on("magia"), [true, false, false, false]);
	assert.deepEqual(on(), [false, false, false, false]);
});

const spell = (name, extra = {}) => ({ id: "i1", name, isSpellLike: true, system: { save: { dc: 17, ability: "fortitude" } }, flags: { trpg: extra } });
test("magia com dano de habilidade: usa a CD dela, não repete o teste do cartão e cura pergunta o uso", async () => {
	const { acervoItemData } = await import("../module/acervo.js");
	const all = JSON.parse(fs.readFileSync(new URL("../data/acervo-magias.json", import.meta.url), "utf8")).spells;
	const from = (n) => acervoItemData(all.find((s) => s.name === n)).flags.trpg;
	const a = viva({}, { saves: [16, 30] });
	game.user.targets = new Set([token(a)]);
	dice.push(6);
	await P.requestHazard(spell("Envenenamento", from("Envenenamento")));
	assert.deepEqual([a.tests[0].against, a.system.abilities.con.damage, hz(a).flags.trpg.hazard.left], [["veneno", "magia"], 6, 1]);
	const w = viva();
	game.user.targets = new Set([token(w)]);
	game.messages.contents = [{ flags: { trpg: { targetResults: { type: "save", itemId: "i1", cardId: "c", results: [{ actorUuid: w.uuid, success: true }] } } } }];
	await P.requestHazard(spell("Símbolo da Fraqueza", from("Símbolo da Fraqueza")), { cardId: "c" });
	assert.deepEqual([w.tests.length, w.system.abilities.str.damage], [0, 0]);
	const m = viva({}, { saves: [1] });
	game.user.targets = new Set([token(m)]);
	await P.requestHazard(spell("Toque da Múmia", from("Toque da Múmia")));
	assert.equal(hz(m).flags.trpg.hazard.id, "podridao-da-mumia");
	foundry.applications.api.DialogV2.prompt = async () => "1";
	const t = viva(); await t.createEmbeddedDocuments("ActiveEffect", [{ name: "Exausto", statuses: ["exausto"] }]);
	game.user.targets = new Set([token(t)]);
	await P.requestCleanse(spell("Restauração Menor", from("Restauração Menor")));
	assert.deepEqual([...t.statuses], ["fatigado"]);
});

test("veneno na arma: só o primeiro ferido testa; sem ferir, só o de contato pega; 10% de encostar sem o talento", async () => {
	const [a, b] = [viva({}, { saves: [30] }), viva({}, { saves: [30, 30] })];
	const h = poison("erva-azul");
	await P.poisonHit([{ token: token(a), dealt: 0 }, { token: token(b), dealt: 3 }, { token: token(a), dealt: 4 }], { hazard: h, hazardOnce: true });
	assert.deepEqual([a.tests.length, b.tests.length], [0, 1]);
	await P.poisonHit([{ token: token(b), dealt: 0 }], { hazard: poison("pomada-bege"), hazardOnce: true });
	assert.equal(b.tests.length, 2);
	const r = viva({ items: [{ type: "weapon", name: "Adaga", id: "ad", system: { equipped: true } }] }, { saves: [30] });
	const arm = r.items.get("ad"); arm.update = async (u) => { arm.flags.trpg ??= {}; arm.flags.trpg.coat = u["flags.trpg.coat"]; };
	const flask = { id: "f", name: "Erva azul", actor: r, system: { quantity: 1 }, flags: { trpg: { poison: h } } };
	flask.update = async (u) => { flask.system.quantity = u["system.quantity"]; }; r.items.push(flask);
	dice.push(7);
	await P.usePoison(flask);
	assert.deepEqual([flask.system.quantity, arm.flags.trpg.coat.id, r.tests.length], [0, "erva-azul", 1]);
	assert.deepEqual([P.armHazard(arm).once, P.armHazard(arm).hazard.id], [true, "erva-azul"]);
	await P.wipeArm(arm);
	assert.equal(P.armHazard(arm), null);
});
