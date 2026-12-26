// Defeitos achados pelos revisores em 26/12: cada um com a entrada que quebrava.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "../module/casa.js";
import { crOf } from "../module/encontro.js";
import { auraEffects, refreshAuras } from "../module/mapa.js";
import { needOptions } from "../module/assistente.js";
import { creatureData } from "../module/criaturas.js";
import { lib, P, hero, lv, add } from "./helpers/ficha.mjs";
const load = (o) => H.importHouse(H.emptyHouse(), JSON.stringify({ trpgHouse: 1, ...o }));
test("arquivo malicioso ou incompleto não entra no HTML nem quebra telas", () => {
	const r = load({ races: [{ id: 'x" autofocus onfocus="alert(1)', name: "R" }, { id: "casa-y", name: "Y", traits: 5 }], classes: [{ id: "casa-c", name: "C", features: [null], hp: ["16", "4"] }], creatures: [{ id: "casa-m", name: "M", skills: { '"><img src=x>': 3, fur: "4" } }], feats: [{ id: "ataque-poderoso", name: "Ataque Poderoso" }, { id: "casa-t", name: "T", summary: "PV < 10 e nível > 5" }] });
	assert.deepEqual(r.bad, []); assert.ok(Object.values(r.house).flat().every((x) => /^casa-[\w-]+$/.test(x.id)), "todo código é da casa");
	assert.deepEqual(r.house.creatures[0].skills, { fur: 4 }); assert.deepEqual(r.house.classes[0].hp, [16, 4]); assert.deepEqual(r.house.races[1].traits, []);
	assert.equal(r.house.feats[1].summary, "PV < 10 e nível > 5");
	const L = H.withHouse(lib, r.house, { gm: true });
	P.levelNeeds(add(hero(), lv("casa-c")), L, 0);
});
test("atributo racial apagado vale 0, não vira texto", () => {
	const h = H.emptyHouse(); h.races.push({ ...H.create(h, "races", "Tal"), abilities: { con: "" } });
	const s = P.planState(add({ ...hero(), race: { id: "casa-tal", picks: [], choices: {} } }, lv("guerreiro"), lv("guerreiro"), lv("guerreiro"), { ...lv("guerreiro"), ability: "con" }), H.withHouse(lib, h, { gm: true }));
	assert.equal(s.abilities.con, 16);
});
test("aura: dono em dois tokens não se dá aura; token apagado perde a aura", () => {
	const pal = {}, a = { id: "a", name: "Aura", range: 3, targets: "allies", fx: [{ target: "save", value: 4 }] };
	const t = (id, x, actor, auras = []) => ({ id, box: { x, y: 0, side: 1 }, side: 1, owner: id, able: true, auras, actor });
	assert.equal(auraEffects([t("p1", 0, pal, [a]), t("p2", 1, pal, [a])]).get("p2").length, 0);
	const doc = (id, x, items) => { const actor = { items, effects: [], statuses: new Set(), apps: {}, reset() { this.n = (this.n ?? 0) + 1; } }; return { id, x: x * 100, y: 0, width: 1, disposition: 1, name: id, actor }; };
	const source = doc("p", 0, [{ id: "i", name: "Aura", flags: { trpg: { aura: a } } }]), ally = doc("l", 1, []);
	const scene = { grid: { size: 100, distance: 1.5 }, tokens: [source, ally] }; globalThis.canvas = { scene };
	refreshAuras(); assert.equal(ally.actor._auras.length, 1); scene.tokens = [source]; refreshAuras(); assert.equal(ally.actor._auras.length, 0); delete globalThis.canvas;
});
test("ND 1/0, prestígio sem limite escrito, dano só fixo, talento de livro desligado já escolhido", () => {
	assert.equal(crOf("1/0"), 0);
	const L = { ...lib, classes: [...lib.classes, { id: "z", name: "Z", prestige: true, max: "", hp: [4, 4], bab: "med", features: [] }] };
	assert.equal(P.prestigeOptions(add(hero(), lv("guerreiro"), ...Array(10).fill(lv("z"))), L, 11, "z")[0].open, false);
	const c = { ...H.create(H.emptyHouse(), "creatures", "Bicho"), attacks: [{ name: "Toque", bonus: 1, dice: "", flat: 1, type: "cold" }] };
	assert.deepEqual(creatureData(c, { gear: { groups: [] } , creatureShop: [] }).items[0].system.damage.parts, [["1", "cold"]]);
	const off = { ...lib, feats: [...lib.feats, { id: "velho", name: "Velho", type: "destino", summary: "x", book: "b" }], off: new Set(["b"]) };
	const plan = add(hero(), { ...lv("guerreiro"), feats: [{ id: "velho" }] });
	assert.ok(needOptions(plan, off, 0, { kind: "feat", key: "feats", index: 0 }).some((o) => o.id === "velho" && o.picked));
});
