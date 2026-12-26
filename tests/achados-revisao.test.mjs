// Achados da revisão externa (agy, 25/12) conferidos no código e no livro.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Actor5e, makeActor, repo, TRPG } from "./helpers/fake-foundry.mjs";
const read = (p) => fs.readFileSync(`${repo}/${p}`, "utf8").replace(/\r\n/g, "\n");
const set = (a, k, v) => Object.assign(a.system.attributes[k] ??= {}, v);

test("descanso devolve todos os PM (Básico p. 145); PV continua 1 por nível (p. 233)", () => {
	const a = makeActor({ level: 5 });
	set(a, "mp", { value: 2, max: 17, temp: 0, tempmax: 0 });
	const r = a._getRestMagicPointRecovery();
	assert.equal(r.updates["system.attributes.mp.value"], 17);
	assert.equal(r.magicPointsRecovered, 15);
	set(a, "hp", { value: 10, max: 40, temp: 0, tempmax: 0 });
	const h = a._getRestHitPointRecovery();
	assert.equal(h.updates["system.attributes.hp.value"], 15);
	assert.equal(h.hitPointsRecovered, 5);
});
test("descanso: quem está acima do máximo não 'recupera' número negativo; máximo temporário mantido conta", () => {
	const a = makeActor({ level: 5 });
	set(a, "hp", { value: 48, max: 40, temp: 0, tempmax: 10 });
	assert.equal(a._getRestHitPointRecovery().hitPointsRecovered, 0);
	set(a, "hp", { value: 38, max: 40, temp: 0, tempmax: 10 });
	const k = a._getRestHitPointRecovery({ recoverTempMax: false });
	assert.equal(k.updates["system.attributes.hp.value"], 43);
	assert.equal(k.hitPointsRecovered, 5);
	set(a, "mp", { value: 25, max: 17, temp: 0, tempmax: 10 });
	assert.equal(a._getRestMagicPointRecovery().magicPointsRecovered, 0);
});
test("descanso: poder com usos e recarga vira uma atualização só", () => {
	const a = makeActor({ items: [{ id: "f1", type: "feat", name: "Sopro", system: { uses: { value: 0, max: 2, per: "lr" }, recharge: { value: 5, charged: false } } }] });
	assert.deepEqual(a._getRestItemUsesRecovery(), [{ _id: "f1", "system.uses.value": 2, "system.recharge.charged": true }]);
});
test("PM: valor que não é número não estraga a ficha, e teto negativo vira 0", async () => {
	const a = makeActor();
	let last;
	globalThis.Hooks.call = () => true;
	a.update = async (u) => { last = u; return a; };
	set(a, "mp", { value: 8, max: 10, temp: 0, tempmax: 0 });
	await a._reduceMagicPoints("");
	assert.equal(last?.["system.attributes.mp.value"] ?? 8, 8);
	set(a, "mp", { value: 8, max: 10, temp: 0, tempmax: -15 });
	await a._reduceMagicPoints(1);
	assert.equal(last["system.attributes.mp.value"], 0);
});
test("carga: Força 0 não vira NaN; Ínfimo e Diminuto carregam menos que Médio", () => {
	const a = makeActor();
	const load = (str, size) => a._computeEncumbrance({ items: [], system: { abilities: { str: { value: str } }, traits: { size } } });
	assert.equal(load(0, "med").pct, 0);
	const sizes = Object.keys(TRPG.actorSizes);
	for (const s of sizes) assert.ok(load(10, s).max > 0, s);
	assert.ok(load(10, "infimo").max < load(10, "diminuto").max && load(10, "diminuto").max < load(10, "tiny").max);
});
test("habilidade nunca fica abaixo de 0 (modificador mínimo −5)", () => {
	const a = makeActor({ abilities: { str: 4 }, flags: { abilityTemp: { str: "-9" } } });
	assert.equal(a.system.abilities.str.effectiveValue, 0);
	assert.equal(a.system.abilities.str.mod, -5);
});
test("converter moedas: saldo negativo não fabrica dinheiro", async () => {
	const a = makeActor();
	a.system.currency = { cp: -5, sp: 25, gp: 0, pp: 1 };
	let last;
	a.update = async (u) => { last = u; };
	await a.convertCurrency();
	assert.deepEqual(last["system.currency"], { cp: -5, sp: 5, gp: 2, pp: 1 });
});
test("tipo de criatura: enxame no plural, e sem tipo escolhido não aparece código", () => {
	const old = { l: game.i18n.localize, f: game.i18n.format, s: CONFIG.TRPG.actorSizes, t: CONFIG.TRPG.creatureTypes };
	const en = JSON.parse(read("lang/en.json"));
	const get = (k) => k.split(".").reduce((o, p) => o?.[p], en) ?? k;
	game.i18n.localize = get;
	game.i18n.format = (k, d) => get(k).replace(/\{(\w+)\}/g, (_m, x) => d[x]);
	const loc = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, get(v)]));
	CONFIG.TRPG.actorSizes = loc(old.s); CONFIG.TRPG.creatureTypes = loc(old.t); // o que o trpg.js faz ao abrir
	const f = Actor5e.formatCreatureType;
	assert.equal(f({ value: "animal", swarm: "tiny", subtype: "" }), "Enxame de Animais Mínimos");
	assert.equal(f({ value: "animal", swarm: "", subtype: "Fera" }), "Animal (Fera)");
	assert.ok(!/undefined|TRPG\./.test(f({ value: "", swarm: "tiny", subtype: "" })));
	for (const t of Object.keys(old.t)) for (const s of Object.keys(old.s)) assert.ok(!/undefined|TRPG\.|ls$/.test(f({ value: t, swarm: s, subtype: "" })), `${t}/${s}: ${f({ value: t, swarm: s, subtype: "" })}`);
	Object.assign(game.i18n, { localize: old.l, format: old.f }); CONFIG.TRPG.actorSizes = old.s; CONFIG.TRPG.creatureTypes = old.t;
});
test("proficiência em ferramenta não impede a ficha de abrir", () => {
	game.packs ??= new Map();
	const d = { value: ["art"], custom: "Harpa" };
	Actor5e.prepareProficiencies(d, "tool");
	assert.equal(d.selected.custom1, "Harpa");
});
test("XP no 20º nível: barra cheia", () => {
	const a = makeActor({ classes: [{ levels: 20, bab: "high" }], level: 20, system: null });
	a.system.details.xp = { value: 190000 };
	a._prepareCharacterData?.(a);
	assert.equal(a.system.details.xp.pct, 100);
});
test("fichas: campos que se apagavam sozinhos ao salvar outro campo", () => {
	const spell = read("templates/items/spell.html");
	assert.match(spell, /selectOptions config\.spellSchools selected=system\.school blank=/);
	assert.match(spell, /list="trpg-metamagias-\{\{\.\.\/item\._id\}\}"/);
	assert.match(read("templates/items/parts/item-action.html"), /name="system\.save\.dc"[^>]*\{\{#unless isFlatDC\}\}disabled/);
	const flags = read("templates/apps/actor-flags.html");
	assert.ok(flags.indexOf("{{#if isCharacter}}") < flags.indexOf("system.details.originalClass") && flags.includes("{{#if isCharacter}}"));
	assert.equal(JSON.parse(read("template.json")).Actor.npc.details.showSpells, false);
});

// ── r1 do agy (25/12) ──────────────────────────────────────────────────────
import { metaEffects } from "../module/metamagia.js";
test("r1: duas linhas de Elevar Magia somam na CD, como já somam no custo", () => {
	assert.equal(metaEffects([{ name: "Elevar Magia", pm: 1 }, { name: "Elevar Magia", pm: 1 }]).raise, 2);
});
test("r1: rótulo do tipo de dano sem vírgula sobrando, e cura aparece", () => {
	const mk = (parts) => { const a = makeActor({ items: [{ id: "x", type: "spell", name: "X", system: { actionType: "heal", damage: { parts } } }] }); const i = a.items.get("x"); i.labels = {}; i._prepareAction(); return i.labels.damageTypes; };
	assert.equal(mk([["2d6", ""], ["1d4", ""]]), "");
	assert.ok(mk([["1d8", "healing"]]).length > 0);
	assert.ok(!/, $|^, /.test(mk([["1d8", "healing"], ["1d6", ""]])));
});
test("r1: Acelerar Magia mostra ação livre; preparar 0 não faz nada", async () => {
	const a = makeActor({ items: [{ id: "x", type: "spell", name: "X", system: { level: 1, activation: { type: "action", cost: 1 }, preparation: { mode: "prepared" } }, flags: { trpg: { metamagics: [{ name: "Acelerar Magia", pm: 4 }] } } }] });
	const i = a.items.get("x"); i.labels = {}; i._prepareActivation();
	assert.equal(i.labels.activation, TRPG.abilityActivationTypes.free);
	let n = 0; i.update = a.update = async () => { n++; };
	await i._changePrepared(0); await i._changePrepared(NaN);
	assert.equal(n, 0);
});
