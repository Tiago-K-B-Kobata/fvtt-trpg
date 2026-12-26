// Sorteio do tesouro (p. 246–267), itens prontos na ficha, item não identificado e divisão das moedas.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { catalogOf, coinText, disguise, entryItem, entryName, entryValue, itemFromRef, magicEntry, mergeEntries, rollTreasure, splitCoins, takeCoins, treasureLevel } from "../module/tesouro.js";
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const lib = { treasure: json("livros/basico-tesouro.json"), gear: json("livros/basico-itens.json"), hazards: json("livros/basico-perigos.json"), forge: json("forja.json"), spells: json("acervo-magias.json").spells };
/** Dado com os resultados na ordem; depois deles, sempre o meio. */
const script = (...list) => (sides) => (list.length ? list.shift() : Math.ceil(sides / 2));
let seed = 7;
const lucky = (sides) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return 1 + (Math.floor(seed / 65536) % sides); };

test("nível da tabela: fração conta como 1º, acima de 20 como 20º", () => {
	assert.deepEqual(["1/2", "1/3", 0, 1, 7, "12", 25].map(treasureLevel), [1, 1, 1, 1, 7, 12, 20]);
});

test("padrão, metade, dobro e triplo; nenhum não sorteia", () => {
	// ND 1: d% 31 → 1d6×100 TP (4); d% 60 → item diverso, d% 11 → algemas
	const run = (kind, extra = []) => rollTreasure([{ nd: 1, count: 1, kind }], lib, script(31, 4, 60, ...extra, 11));
	const view = (l) => l.map((e) => (e.kind === "moeda" ? `${e.amount} ${e.coin}` : `${e.qty}× ${entryName(e, lib)}`));
	assert.deepEqual(view(run("padrao")), ["400 sp", "1× Algemas"]);
	assert.deepEqual(view(run("dobro")), ["800 sp", "2× Algemas"]);
	assert.deepEqual(view(run("triplo")), ["1200 sp", "3× Algemas"]);
	assert.deepEqual(view(run("metade", [1])), ["200 sp", "1× Algemas"]);
	assert.deepEqual(view(rollTreasure([{ nd: 1, count: 1, kind: "metade" }], lib, script(31, 4, 60, 2))), ["200 sp"]);
	assert.deepEqual(rollTreasure([{ nd: 9, count: 4, kind: "nenhum" }], lib, script()), []);
	assert.equal(rollTreasure([{ nd: 1, count: 3, kind: "padrao" }], lib, script(31, 1, 1, 31, 2, 1, 31, 3, 1))[0].amount, 600, "uma rolagem por criatura, moedas juntas");
});

test("gemas e obras de arte: cada uma tem seu valor", () => {
	const [a, b] = rollTreasure([{ nd: 7, count: 1, kind: "padrao" }], lib, script(95, 2, 100, 1, 1, 2, 5, 10, 1, 1, 1, 1, 1));
	assert.deepEqual([a.kind, a.what, a.name, a.value], ["valor", "gema", "Esmeralda verde-clara", 3000]);
	assert.equal(b.value, 4);
});

test("arma obra-prima, de material e tamanho", () => {
	const [e] = rollTreasure([{ nd: 5, count: 1, kind: "padrao" }], lib, script(1, 61, 45, 20));
	assert.equal(entryName(e, lib), "Espada Longa obra-prima (Pequena)");
	const item = entryItem(e, lib);
	assert.equal(item.system.price, 315);
	assert.equal(item.system.damage.parts[0][0], "1d6", "Pequena: um dado menor");
	assert.equal(item.system.attackBonus, 1);
	const [m] = rollTreasure([{ nd: 8, count: 1, kind: "padrao" }], lib, script(1, 30, 45, 81, 50));
	assert.equal(entryName(m, lib), "Espada Longa de mitral");
	const shield = rollTreasure([{ nd: 8, count: 1, kind: "padrao" }], lib, script(1, 71, 66, 1, 1, 60, 50));
	assert.equal(entryName(shield[0], lib), "Escudo Leve de madeira de tollon", "aço-rubi não existe em escudo leve: rola de novo");
});

test("item mágico: bônus, poder especial, item específico e munição", () => {
	const name = (...rolls) => entryName(magicEntry("menor", lib, script(...rolls), "arma"), lib);
	assert.equal(name(45, 50, 50), "Espada Longa +1");
	assert.equal(name(45, 90, 70, 50, 50), "Espada Longa flamejante +1");
	assert.equal(name(45, 90, 15, 6, 50), "Espada Longa anticriatura (morto-vivo) +1");
	assert.equal(name(45, 100, 80), "Flecha assassina");
	const bow = magicEntry("medio", lib, script(11, 70, 55, 70, 25, 30, 50), "arma");
	assert.equal(entryName(bow, lib), "Arco Curto distância +2", "Retorno só em arma de arremesso: rola de novo");
	const ammo = magicEntry("menor", lib, script(85, 30, 50), "arma");
	assert.equal(entryName(ammo, lib), "Flechas +1");
	assert.equal(ammo.qty, 50);
	assert.equal(entryItem(ammo, lib).system.quantity, 50);
	const energy = magicEntry("medio", lib, script(50, 80, 60, 4, 50, 50), "armadura");
	assert.equal(entryName(energy, lib), "Couraça resistência a energia (frio) +3");
});

test("poção, pergaminho, varinha, cajado e acessório", () => {
	const one = (power, kind, ...rolls) => entryItem(magicEntry(power, lib, script(...rolls), kind), lib);
	const potion = one("menor", "pocao", 25);
	assert.deepEqual([potion.name, potion.type, potion.system.consumableType, potion.system.price], ["Poção de Curar Ferimentos Leves", "consumable", "potion", 50]);
	assert.equal(one("menor", "pocao", 12).name, "Óleo de Arma Mágica");
	const scroll = one("menor", "pergaminho", 70, 5);
	assert.deepEqual([scroll.name, scroll.system.price, scroll.flags.trpg.powers[0].list], ["Pergaminho de Alterar-se", 75, "arcana"]);
	const wand = one("maior", "varinha", 3);
	assert.deepEqual([wand.name, wand.system.price, wand.flags.trpg.pm], ["Varinha de Bola de Fogo", 3750, { value: 50, max: 50 }]);
	const staff = one("medio", "cajado", 20);
	assert.deepEqual([staff.name, staff.flags.trpg.pm.max, staff.flags.trpg.powers.length], ["Cajado do fogo", 100, 3]);
	const ring = one("menor", "acessorio", 29);
	assert.deepEqual([ring.name, ring.type, ring.system.armor.type, ring.flags.trpg.fx[0]], ["Anel de proteção +1", "equipment", "trinket", { target: "ac", value: 1 }]);
	assert.equal(one("menor", "acessorio", 35, 3).name, "Gema elemental (fogo)");
});

test("todo item pronto vira item da ficha, com nome, preço e dono dos poderes", () => {
	for (const x of lib.treasure.items) {
		const d = itemFromRef({ src: "pronto", id: x.id }, lib);
		assert.equal(d.name, x.name);
		assert.equal(d.system.price, x.price ?? 0, x.name);
		assert.ok(d.system.description.value.includes(x.summary.slice(0, 12).replace(/&/g, "&amp;")), x.name);
		assert.equal((d.flags.trpg.powers ?? []).length, (x.powers ?? []).length, x.name);
	}
	const holy = itemFromRef({ src: "pronto", id: "holy-avenger" }, lib);
	assert.deepEqual([holy.system.attackBonus, holy.system.damage.parts[0][0]], [10, "1d10 + 10"]);
	const light = itemFromRef({ src: "pronto", id: "armadura-celestial" }, lib);
	assert.deepEqual([light.system.armor.type, light.system.armor.dex, light.system.stealth, light.system.weight], ["light", 8, 0, 10]);
});

test("dez mil tesouros: nada quebra, e a média por criatura cresce com o ND", () => {
	const means = [];
	for (let nd = 1; nd <= 20; nd++) {
		let sum = 0;
		for (let i = 0; i < 500; i++) for (const e of rollTreasure([{ nd, count: 1, kind: "padrao" }], lib, lucky)) {
			const v = entryValue(e, lib);
			assert.ok(Number.isFinite(v) && v >= 0, `${nd}: ${entryName(e, lib)}`);
			if (e.kind === "item") { const d = entryItem(e, lib); assert.ok(d.name && d.type && !/undefined|null|NaN/.test(d.name), d.name); }
			sum += v;
		}
		means.push(sum / 500);
	}
	assert.ok(means[19] > means[9] && means[9] > means[0], means.map(Math.round).join(" "));
});

test("item não identificado: o que o jogador recebe não tem nome, preço nem poderes de verdade", () => {
	const hide = (id) => disguise(itemFromRef({ src: "pronto", id }, lib), lib);
	const sword = hide("lingua-flamejante");
	assert.deepEqual([sword.name, sword.type, sword.system.attackBonus, sword.system.damage.parts], ["Espada Longa (não identificada)", "weapon", 1, [["1d8", "slashing"]]]);
	const ring = hide("anel-de-protecao-3");
	assert.equal(ring.name, "Anel (não identificado)");
	const all = lib.treasure.items.map((x) => [x, hide(x.id)]);
	for (const [x, d] of all) {
		const text = JSON.stringify(d);
		assert.ok(!text.includes(x.id) && !text.includes(x.summary), x.name);
		for (const k of ["fx", "powers", "forged", "hitNote", "onCrit", "hazard", "livro"]) assert.equal(d.flags?.trpg?.[k], undefined, `${x.name}: ${k}`);
		assert.equal(d.system.price, 0, x.name);
	}
	assert.equal(disguise(entryItem(magicEntry("menor", lib, script(25), "pocao"), lib), lib).name, "Poção (não identificada)");
	assert.equal(hide("cota-de-malha-elfica").system.armor.value, 5, "vale como a armadura comum");
});

test("moedas: soma, texto, divisão digitada e troco", () => {
	const coins = { pp: 2, gp: 35, sp: 4, cp: 0 };
	assert.equal(coinText(coins), "2 TL, 35 TO e 4 TP");
	assert.deepEqual(splitCoins(coins, 4), { each: 13.85, left: 0 });
	assert.deepEqual(splitCoins({ gp: 10 }, 3), { each: 3.33, left: 0.01 });
	assert.deepEqual(takeCoins(coins, 13.85), { pp: 0, gp: 41, sp: 5, cp: 5 });
	assert.equal(takeCoins({ gp: 5 }, 6), null, "não dá mais do que tem");
	assert.deepEqual(takeCoins({ gp: 5, sp: 3 }, 2), { pp: 0, gp: 3, sp: 3, cp: 0 });
});

test("entradas iguais se juntam", () => {
	const l = mergeEntries([{ kind: "moeda", coin: "gp", amount: 3 }, { kind: "moeda", coin: "gp", amount: 4 }, { kind: "item", ref: { src: "item", id: "tocha" }, qty: 1 }, { kind: "item", ref: { src: "item", id: "tocha" }, qty: 2 }, { kind: "valor", what: "gema", name: "Jade", value: 90, qty: 1 }]);
	assert.deepEqual(l.map((e) => e.amount ?? e.qty), [7, 1, 3]);
});

test("catálogo: tudo o que o mestre pode pôr à mão, com grupo e preço", () => {
	const c = catalogOf(lib);
	const groups = new Set(c.map((x) => x.group));
	for (const g of ["Armas marciais", "Poções", "Pergaminhos", "Varinhas", "Cajados", "Acessórios", "Armas mágicas", "Armaduras mágicas", "Artefatos", "Venenos"]) assert.ok(groups.has(g), g);
	assert.equal(new Set(c.map((x) => x.id)).size, c.length, "sem repetidos");
	for (const x of c) assert.ok(itemFromRef(x.ref, lib).name, x.id);
});

test("o resultado vem em ordem: moedas da maior para a menor, joias, itens comuns e mágicos", () => {
	const l = mergeEntries([{ kind: "item", ref: { src: "pocao", spell: "x" }, qty: 1 }, { kind: "item", ref: { src: "item", id: "tocha" }, qty: 1 }, { kind: "moeda", coin: "sp", amount: 1 }, { kind: "valor", what: "gema", name: "Jade", value: 90, qty: 1 }, { kind: "moeda", coin: "pp", amount: 1 }]);
	assert.deepEqual(l.map((e) => e.coin ?? e.name ?? e.ref.src), ["pp", "sp", "Jade", "item", "pocao"]);
});

test("a loja da criação vende itens mágicos prontos, sem artefatos nem itens sem preço", async () => {
	const { cartItems, cartTotal, shopCatalog } = await import("../module/loja.js");
	const shop = shopCatalog(lib);
	assert.ok(shop.every((x) => x.price !== null && !x.artifact && x.name && x.group));
	assert.equal(new Set(shop.map((x) => x.id)).size, shop.length);
	const by = (n) => shop.find((x) => x.name === n) ?? assert.fail(n);
	const potion = by("Poção de Curar Ferimentos Leves"), cloak = by("Manto da resistência +1");
	assert.equal(cartTotal({ [potion.id]: 3, [cloak.id]: 1 }, shop, 2000, lib).left, 2000 - 150 - 1000);
	const items = cartItems({ [potion.id]: 3, [cloak.id]: 1 }, shop, lib);
	assert.deepEqual(items.map((i) => [i.name, i.system.quantity]), [[potion.name, 3], [cloak.name, 1]]);
	assert.equal(items[0].flags.trpg.device, "pocao");
	assert.equal(items[1].flags.trpg.magic.kind, "acessorio");
	assert.ok(!items[1].system.equipped);
});
