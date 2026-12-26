// "No seu turno": tudo o que dá para usar agora, em um lugar só. E o modo jogar/editar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { turnGroups } from "../module/turno.js";
import { isLockedField, sheetMode } from "../module/modo-ficha.js";

const act = (type = "action") => ({ activation: { type } });
const spell = (id, o = {}) => ({ _id: id, name: id, isReady: true, isPreparedMode: true, costPM: 1, preparedCount: 1, system: { level: 1, ...act() }, labels: { activation: "Padrão" }, ...o });
const book = (...spells) => [{ spells }];
const get = (gs, id) => gs.find((g) => g.id === id);

test("ordem: ataques, magias, poderes, itens; grupo vazio não aparece (menos ataques)", () => {
	assert.deepEqual(turnGroups({}).map((g) => g.id), ["ataques"]);
	const gs = turnGroups({
		weapons: [{ _id: "w", name: "Espada", hasAttack: true, hasDamage: true, critLabel: "19-20/×2", rangeLabel: "Corpo a corpo", toHitLabel: "+5", damageFormula: "1d8" }],
		spellbook: book(spell("s")), feats: [{ _id: "f", name: "Golpe", system: act("free") }], gear: [{ _id: "p", name: "Poção", type: "consumable", system: { quantity: 2, consumableType: "potion", ...act() } }],
	});
	assert.deepEqual(gs.map((g) => g.id), ["ataques", "magias", "poderes", "itens"]);
	assert.equal(get(gs, "ataques").rows[0].sub, "19-20/×2 • Corpo a corpo");
	assert.equal(get(gs, "itens").rows[0].count, "×2");
});
test("magias: só as prontas; mais fortes primeiro; diz o que gasta", () => {
	const g = get(turnGroups({ spellbook: book(spell("fraca"), spell("naoPreparada", { isReady: false }), spell("forte", { costPM: 5, preparedCount: 2, system: { level: 3 } }), spell("espontanea", { preparedCount: 0, isPreparedMode: false, costPM: 2, system: { level: 2 } })) }, { pm: 9 }), "magias");
	assert.deepEqual(g.rows.map((r) => r.id), ["forte", "espontanea", "fraca"]);
	assert.deepEqual(g.rows.map((r) => r.cost), ["2 prontas", "2 PM", "1 pronta"]);
});
test("magia espontânea sem PM: continua na lista, apagada e por último, dizendo o motivo", () => {
	const g = get(turnGroups({ spellbook: book(spell("cara", { preparedCount: 0, isPreparedMode: false, costPM: 5, system: { level: 5 } }), spell("cópia", { isPreparedMode: false, costPM: 5, preparedCount: 1, system: { level: 5 } }), spell("truque", { isPreparedMode: false, atWill: true, costPM: 0, system: { level: 0 } })) }, { pm: 2 }), "magias");
	assert.deepEqual(g.rows.map((r) => [r.id, Boolean(r.spent)]), [["cópia", false], ["truque", false], ["cara", true]]);
	assert.match(g.rows[2].why, /PM/);
	assert.equal(g.rows[1].cost, "À vontade");
});
test("magia de outra classe olha os PM daquela classe", () => {
	const g = get(turnGroups({ spellbook: book(spell("b", { preparedCount: 0, isPreparedMode: false, costPM: 3, pmLeft: 4 })) }, { pm: 0 }), "magias");
	assert.ok(!g.rows[0].spent);
});
test("poderes: passivo e botão de ligar ficam fora; favorito passivo entra; sem uso vai para o fim", () => {
	const g = get(turnGroups({ feats: [
		{ _id: "passivo", name: "Esquiva", system: { activation: { type: "" } } }, { _id: "nenhum", name: "X", system: act("none") },
		{ _id: "furia", name: "Fúria", flags: { trpg: { toggle: true } }, system: act("free") },
		{ _id: "gasto", name: "Cura", hasUses: true, system: { ...act(), uses: { value: 0, max: 3 } } },
		{ _id: "ok", name: "Golpe", hasUses: true, system: { ...act(), uses: { value: 2, max: 3 } } },
		{ _id: "fav", name: "Vontade de Ferro", flags: { trpg: { favorite: true } }, system: { activation: { type: "" } } },
	] }), "poderes");
	assert.deepEqual(g.rows.map((r) => r.id), ["fav", "ok", "gasto"]);
	assert.deepEqual(g.rows.map((r) => r.button), ["Mostrar", "Usar", "Usar"]);
	assert.equal(g.rows[1].cost, "2/3");
	assert.equal(g.rows[2].spent, true);
});
test("itens: munição, item acabado e item guardado ficam fora", () => {
	const g = get(turnGroups({ gear: [
		{ _id: "flecha", name: "Flecha", type: "consumable", system: { quantity: 20, consumableType: "ammo", ...act() } },
		{ _id: "zero", name: "Poção", type: "consumable", system: { quantity: 0, ...act() } },
		{ _id: "guardado", name: "Varinha", type: "equipment", system: { equipped: false, ...act() } },
		{ _id: "usando", name: "Anel", type: "equipment", system: { equipped: true, ...act() } },
		{ _id: "armadura", name: "Cota", type: "equipment", system: { equipped: true, activation: { type: "" } } },
	] }), "itens");
	assert.deepEqual(g.rows.map((r) => r.id), ["usando"]);
});
test("lista longa: mostra as primeiras e diz quantas faltam; favoritas nunca ficam escondidas", () => {
	const many = Array.from({ length: 12 }, (_, i) => spell(`m${i}`, i > 4 ? { flags: { trpg: { favorite: true } } } : {}));
	const g = get(turnGroups({ spellbook: book(...many) }), "magias");
	assert.equal(g.count, 12);
	assert.equal(g.rows.filter((r) => !r.extra).length, 7);
	assert.equal(g.more, 5);
	assert.equal(get(turnGroups({ spellbook: book(...many.slice(0, 6)) }), "magias").more, 0); // sobrar 1 não vale um botão
	assert.equal(get(turnGroups({ spellbook: book(...many) }, { expanded: new Set(["magias"]) }), "magias").open, true);
});

test("modo jogar/editar: ficha vazia abre em edição; pronta abre em jogo; a escolha do jogador vale", () => {
	assert.equal(sheetMode({ empty: true }), "edit");
	assert.equal(sheetMode({ empty: false }), "play");
	assert.equal(sheetMode({ empty: false, stored: "edit" }), "edit");
	assert.equal(sheetMode({ empty: true, stored: "play" }), "play");
});
test("mestre pode travar as fichas: jogador fica em jogo; mestre não", () => {
	assert.equal(sheetMode({ empty: false, stored: "edit", locked: true }), "play");
	assert.equal(sheetMode({ empty: false, stored: "edit", locked: true, isGM: true }), "edit");
	assert.equal(sheetMode({ empty: true, locked: true }), "play");
});
test("o que muda durante o jogo nunca trava", () => {
	for (const n of ["system.attributes.hp.value", "system.attributes.hp.temp", "system.attributes.hp.tempmax", "system.attributes.mp.value", "flags.trpg.mp.bardo.value", "system.currency.gp", "system.details.xp.value", "flags.trpg.negativeLevels", "flags.trpg.abilityTemp.str", "system.resources.primary.value", "flags.trpg.extraResources.abc.value", "system.details.biography.value", "flags.trpg.maneuvers.general", ""]) assert.equal(isLockedField(n), false, n);
	for (const n of ["name", "system.abilities.str.value", "system.attributes.hp.max", "system.attributes.mp.max", "system.details.race", "system.details.alignment", "flags.trpg.deity", "flags.trpg.rd", "flags.trpg.re", "flags.trpg.babBonus", "system.bonuses.mwak.attack", "system.resources.primary.max", "system.resources.primary.label", "flags.trpg.extraResources.abc.max", "flags.trpg.extraResources.abc.name", "system.attributes.spellcasting", "system.details.cr", "system.details.level"]) assert.equal(isLockedField(n), true, n);
});
