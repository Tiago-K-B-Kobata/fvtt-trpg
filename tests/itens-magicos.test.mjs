// Itens mágicos na ficha: não somam entre si, limite de quatro, poderes de armadura, quem pode usar.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeActor, settings } from "./helpers/fake-foundry.mjs";
import { itemFromRef } from "../module/tesouro.js";
const E = await import("../module/efeitos.js");
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const lib = { treasure: json("livros/basico-tesouro.json"), gear: json("livros/basico-itens.json"), hazards: json("livros/basico-perigos.json"), forge: json("forja.json"), spells: json("acervo-magias.json").spells };
let n = 0;
const wear = (d, extra = {}) => ({ ...d, id: `m${++n}`, flags: { trpg: { ...d.flags.trpg, ...extra } }, system: { ...d.system, equipped: true } });
const ready = (id, extra) => wear(itemFromRef({ src: "pronto", id }, lib), extra);
const forged = (sel) => wear(itemFromRef({ src: "forja", sel: { aprimoramentos: [], poderes: [], bonus: 1, ...sel } }, lib));
const hero = (items = [], o = {}) => makeActor({ abilities: { str: 14, dex: 14, con: 12, cha: 12 }, items, ...o });
const ac = (...items) => hero(items).system.attributes.ac.value;
const save = (...items) => hero(items).system.saves.will.save;

test("dois anéis de proteção: vale o maior; escudo mágico, braçadeiras e anel somam (como nas fichas dos livros)", () => {
	assert.equal(ac(ready("anel-de-protecao-2"), ready("anel-de-protecao-2")) - ac(), 2);
	assert.equal(ac(ready("anel-de-protecao-1"), ready("anel-de-protecao-3")) - ac(), 3);
	assert.equal(ac(ready("anel-de-protecao-3"), ready("bracadeiras-da-armadura-4")) - ac(), 7, "Vladislav, no Arcano: braçadeiras e anel");
	assert.equal(ac(ready("anel-de-protecao-3"), forged({ kind: "armadura", baseId: "escudoLeve", bonus: 3 })) - ac(), 3 + 4, "Sir Pelvas, no Combate: escudo +3 e anel +3");
	const plate = forged({ kind: "armadura", baseId: "couroBatido" });
	assert.equal(ac(ready("bracadeiras-da-armadura-1"), plate), ac(plate), "braçadeiras não somam com armadura");
});

test("item mágico soma com talento e com magia, mas não com outro item", () => {
	const feat = { type: "feat", name: "Vontade de Ferro", id: "t", flags: { trpg: { fx: [{ target: "save", value: 2 }] } } };
	const spell = { type: "feat", name: "Resistência", id: "r", flags: { trpg: { spell: true, fx: [{ target: "save", value: 1 }] } } };
	assert.equal(save(ready("manto-da-resistencia-3"), ready("lamina-da-sorte"), feat, spell) - save(), 3 + 2 + 1);
	const a = hero([ready("manto-da-resistencia-3"), ready("lamina-da-sorte")]);
	assert.deepEqual(a.bookEffects.sum(["save"]).parts.map((p) => p.source), ["Manto da resistência +3"]);
	assert.equal(save(ready("rubi-da-virtude"), ready("manto-da-resistencia-3")) - save(), 5, "o Rubi soma com tudo");
});

test("limite de quatro: o quinto item mágico não faz efeito; armas e itens comuns não contam", () => {
	const four = [ready("manto-da-resistencia-1", { wornAt: 4 }), ready("botas-de-caminhar-e-saltar", { wornAt: 2 }), ready("cinto-de-forca-2", { wornAt: 1 }), forged({ kind: "armadura", baseId: "couraca" })];
	const ring = ready("anel-de-protecao-5", { wornAt: 5 });
	assert.equal(ac(...four, ring), ac(...four), "o último a entrar fica sem efeito");
	assert.deepEqual([...hero([ring, ...four]).magicUse.over], [ring.id]);
	assert.deepEqual([hero(four).magicUse.used, hero(four).magicUse.max, hero(four).magicUse.over.size], [4, 4, 0]);
	const sword = ready("lamina-da-sorte");
	assert.equal(hero([...four, sword]).magicUse.over.size, 0, "arma não conta");
	const late = [...four.slice(0, 3), ring, wear(itemFromRef({ src: "forja", sel: { kind: "armadura", baseId: "couraca", bonus: 1, poderes: [], aprimoramentos: [] } }, lib), { wornAt: 99 })];
	assert.deepEqual([...hero(late).magicUse.over], [ring.id], "a armadura sempre entra na conta primeiro");
	settings.set("trpg.magicLimit", false);
	assert.equal(ac(...four, ring) - ac(...four), 5, "o mestre pode desligar o limite");
	settings.set("trpg.magicLimit", true);
	const more = { type: "feat", name: "Arsenal de Espião", id: "e", flags: { trpg: { fx: [{ target: "magicLimit", value: 4 }] } } };
	assert.equal(hero([...four, ring, more]).magicUse.over.size, 0, "habilidade que aumenta o limite");
});

test("bônus que dependem de quem usa: tendência, classe, raça e perícias", () => {
	const robe = ready("robe-do-arquimago-branco");
	const who = (alignment, item, o = {}) => { const a = hero([item], o); a.system.details.alignment = alignment; a.prepareDerivedData(); return a; };
	assert.equal(who("Leal e Bondoso", robe).system.attributes.ac.value - ac(), 5);
	assert.equal(who("Leal e Maligno", robe).system.attributes.ac.value - ac(), 0);
	const avenger = ready("vingadora-sagrada");
	const hit = (a) => E.itemBonus(a, a.items.find((i) => i.name === "Vingadora sagrada"), "attack").total;
	const pal = { type: "class", name: "Paladino", id: "c", system: { levels: 5 }, flags: { trpg: { livro: { id: "paladino" } } } };
	assert.equal(hit(hero([avenger])), 0);
	const p = hero([avenger, pal]);
	assert.equal(hit(p), 3);
	assert.equal(p.magicResistance, 4);
	const hammer = ready("martelo-de-arremesso-anao");
	const dwarf = hero([hammer]);
	const total = (a) => E.itemBonus(a, a.items.find((i) => /Martelo/.test(i.name)), "attack").total;
	assert.equal(total(dwarf), 0);
	dwarf.system.details.race = "Anão"; dwarf.prepareDerivedData();
	assert.equal(total(dwarf), 1);
});

test("poderes de armadura da Forja entram sozinhos", () => {
	const plate = (poderes, more = {}) => hero([forged({ kind: "armadura", baseId: "couraca", poderes, ...more })]);
	const none = plate([]);
	const sneak = (a) => a.system.skills.fur.total;
	assert.deepEqual([sneak(plate(["sombria"])), sneak(plate(["sombriaAprimorada"])), sneak(plate(["sombriaMaior"]))].map((v) => v - sneak(none)), [5, 10, 15]);
	assert.equal(plate(["resistenciaAMagiaAprimorada"]).magicResistance, 4);
	assert.equal(plate(["invulnerabilidade"]).getDamageReduction(), "5/mágica");
	assert.equal(plate(["resistenciaAEnergiaMaior"], { energia: "cold" }).getEnergyResistance(), "frio 30");
	assert.equal(plate(["abencoado"]).getEnergyResistance(), "energia negativa 10");
	assert.equal(plate(["fortificacaoModerada"]).bookEffects.sum(["critIgnore"]).total, 75);
	assert.equal(plate(["fortificacaoPesada"]).bookEffects.active(["imm.critico"]).length, 1);
	assert.equal(plate([], { materialId: "adamante" }).getDamageReduction(), "2", "RD do material também");
	assert.equal(plate([], { materialId: "geloEterno" }).getEnergyResistance(), "frio 5");
	const cloak = ready("manto-elfico");
	assert.equal(sneak(hero([cloak, forged({ kind: "armadura", baseId: "couraca", poderes: ["sombria"] })])) - sneak(none), 5);
});

test("amuleto dos punhos poderosos só vale desarmado ou com arma natural; braçadeiras do arqueiro, à distância", () => {
	const punch = { type: "weapon", name: "Ataque desarmado", id: "p", system: { equipped: true, weaponType: "natural", actionType: "mwak", damage: { parts: [["1d3", "bludgeoning"]] } } };
	const bow = wear(itemFromRef({ src: "forja", sel: { kind: "arma", baseId: "arcoLongo", bonus: 0, poderes: [], aprimoramentos: [] } }, lib));
	const a = hero([punch, bow, ready("amuleto-dos-punhos-poderosos-3"), ready("bracadeiras-do-arqueiro")]);
	const by = (name, kind) => E.itemBonus(a, a.items.find((i) => i.name === name), kind).total;
	assert.deepEqual([by("Ataque desarmado", "attack"), by("Ataque desarmado", "damage"), by("Arco Longo", "attack"), by("Arco Longo", "damage")], [3, 3, 1, 0]);
});

test("atributos e outros números dos acessórios", () => {
	const a = hero([ready("cinto-de-forca-4"), ready("anel-de-regeneracao"), ready("periapto-da-saude"), ready("botas-de-caminhar-e-saltar")]);
	const z = hero();
	assert.equal(a.system.abilities.str.mod - z.system.abilities.str.mod, 2);
	assert.equal(a.getFastHealing(), "1");
	assert.equal(a.system.attributes.movement.walk - z.system.attributes.movement.walk, 3);
	const b = hero([ready("cinto-de-forca-2"), ready("cinto-de-forca-6")]);
	assert.equal(b.system.abilities.str.mod - z.system.abilities.str.mod, 3, "dois cintos: vale o +6");
});

test("Cinto do monge: +1 na CA de monge; outra classe ganha a Sabedoria e +1, só sem armadura", () => {
	const wis = { abilities: { str: 14, dex: 14, con: 12, cha: 12, wis: 16 } };
	const base = (items) => makeActor({ ...wis, items }).system.attributes.ac.value;
	const belt = () => ready("cinto-do-monge");
	const monk = () => ({ id: "cl", type: "class", name: "Monge", system: { levels: 7, bab: "med" }, flags: { trpg: { livro: { id: "monge" } } } });
	assert.equal(base([belt(), monk()]) - base([monk()]), 1);
	assert.equal(base([belt()]) - base([]), 3 + 1);
	const leather = forged({ kind: "armadura", baseId: "couroBatido" });
	assert.equal(base([belt(), leather]), base([leather]));
	assert.equal(base([belt(), ready("anel-de-protecao-2")]) - base([]), 4 + 2, "soma com anel");
});

test("munição mágica: o poder contra criatura vale pelo arco que usa aquela flecha", () => {
	const arrow = { ...itemFromRef({ src: "municao", id: "flechas-20", bonus: 1, poderes: ["anticriatura-morto-vivo"] }, lib), id: "fl" };
	const bow = { ...forged({ kind: "arma", baseId: "arcoLongo" }), id: "arco" };
	bow.system.consume = { type: "ammo", target: "fl", amount: 1 };
	const a = hero([bow, arrow]);
	const rows = a.bookEffects.list.filter((e) => /mortos-vivos/.test(e.when ?? "") && e.itemId === "arco");
	assert.deepEqual(rows.map((e) => e.target), ["attack", "damage"]);
});

test("arco e flecha mágicos: só o melhor bônus vale, no ataque e no dano (p. 252)", () => {
	const shot = (bow, ammo) => {
		const b = { ...(bow ? forged({ kind: "arma", baseId: "arcoLongo", bonus: bow }) : { ...forged({ kind: "arma", baseId: "arcoLongo", bonus: 0 }) }), id: "arco" };
		return E.ammoExtra(b, { ...itemFromRef({ src: "municao", id: "flechas-20", bonus: ammo, poderes: ["flamejante"] }, lib), id: "fl" });
	};
	assert.deepEqual(shot(1, 3), { attack: 2, parts: [["2", "piercing"], ["1d6", "fire"]] });
	assert.deepEqual(shot(3, 1), { attack: 0, parts: [["1d6", "fire"]] });
	assert.deepEqual(shot(0, 2), { attack: 2, parts: [["2", "piercing"], ["1d6", "fire"]] });
	const plain = { id: "x", flags: {}, system: { attackBonus: 2 } };
	assert.equal(E.ammoExtra({ ...plain }, { ...plain, system: { attackBonus: 1, damage: { parts: [["1", "piercing"]] } } }).attack, 1, "arma feita à mão: soma como sempre");
});
