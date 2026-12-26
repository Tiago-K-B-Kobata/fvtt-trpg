// Dano aplicado: desfazer no chat, dreno, distância da arma e combate montado (Básico p. 142, 206 e 231).
import { test } from "node:test";
import assert from "node:assert/strict";

const created = [];
const gm = { id: "gm", isGM: true, isSelf: true };
let die = 3;
globalThis.game = { user: { ...gm, targets: new Set() }, users: Object.assign([gm], { activeGM: gm }), socket: { emit() {} }, settings: { get: () => undefined }, messages: { contents: [] }, combat: null };
const warns = [];
globalThis.ui = { notifications: { warn: (m) => warns.push(m), info: (m) => warns.push(m) } };
globalThis.CONFIG = { TRPG: {}, statusEffects: [], ActiveEffect: {} };
globalThis.foundry = {
	utils: { escapeHTML: (s) => s },
	applications: { handlebars: { renderTemplate: async (_t, d) => JSON.stringify(d) } },
	documents: { ChatMessage: { create: async (d) => (created.push(d), d), getSpeaker: () => ({}) } },
	dice: { Roll: class { async evaluate() { this.total = die; return this; } async toMessage(d) { created.push(d); } } },
};
const { applyDamageMessage } = await import("../module/target-results.js");
const { undoDamage } = await import("../module/desfazer.js");
const { attackSituations, drainAmount } = await import("../module/combat-rules.js");
const { rideCheck, rollRide, castChecks } = await import("../module/montado.js");

const actors = new Map();
globalThis.fromUuid = async (id) => actors.get(id) ?? null;
function hero(uuid, { hp = 20, max = 30, temp = 0, statuses = [], type = "", owner = true } = {}) {
	const a = { uuid, name: uuid, isOwner: owner, hasPlayerOwner: true, img: "", flags: { trpg: {} }, statuses: new Set(), effects: [], items: [], updates: [] };
	a.system = { attributes: { hp: { value: hp, max, temp, state: "ok" } }, traits: {}, details: { type: { value: type } }, skills: { cav: { value: 1, total: 5 } } };
	a.getFlag = (_s, k) => a.flags.trpg[k];
	a.setFlag = async (_s, k, v) => { a.flags.trpg[k] = v; };
	a.update = async (u, o) => { a.updates.push([u, o]); const h = a.system.attributes.hp; if ("system.attributes.hp.value" in u) h.value = u["system.attributes.hp.value"]; if ("system.attributes.hp.temp" in u) h.temp = u["system.attributes.hp.temp"]; if ("flags.trpg.noFastHeal" in u) a.flags.trpg.noFastHeal = u["flags.trpg.noFastHeal"]; };
	a.applyDamage = async (n, m) => { const h = a.system.attributes.hp; let d = n * m; if (d > 0) { const t = Math.min(h.temp, d); h.temp -= t; d -= t; } h.value = Math.min(h.max, h.value - d); };
	a.applyTempHP = async (n) => { const h = a.system.attributes.hp; h.temp = Math.max(h.temp, n); };
	a.createEmbeddedDocuments = async (_t, l) => l.map((d) => { const fx = { statuses: new Set(d.statuses), delete: async () => { a.effects.splice(a.effects.indexOf(fx), 1); for (const s of fx.statuses) a.statuses.delete(s); } }; a.effects.push(fx); for (const s of fx.statuses) a.statuses.add(s); return fx; });
	for (const s of statuses) a.createEmbeddedDocuments("", [{ statuses: [s] }]);
	actors.set(uuid, a);
	return a;
}
const aim = (...l) => { game.user.targets = new Set(l.map((a) => ({ name: a.name, actor: a, document: { uuid: `T.${a.uuid}`, texture: {} } }))); };
const dmg = (total, extra = {}, caster = null) => ({ rolls: [{ total }], speaker: {}, speakerActor: caster, flags: { trpg: { roll: { type: "damage", itemId: "i" }, damageParts: [{ type: extra.type ?? "slashing", total }], ...extra } } });
const hpOf = (a) => [a.system.attributes.hp.value, a.system.attributes.hp.temp];
const asMessage = (d) => ({ ...d, isAuthor: true, async setFlag(_s, k, v) { this.flags.trpg[k] = v; } });

test("desfazer devolve PV, PV temporários e as condições de antes; só uma vez", async () => {
	const a = hero("A", { hp: 5, temp: 4 }); aim(a);
	const card = asMessage(await applyDamageMessage(dmg(12)));
	assert.deepEqual(hpOf(a), [-3, 0]);
	await a.createEmbeddedDocuments("", [{ statuses: ["inconsciente"] }, { statuses: ["sangrando"] }]);
	assert.equal(await undoDamage(card), true);
	assert.deepEqual([hpOf(a), [...a.statuses]], [[5, 4], []]);
	assert.equal(a.updates.at(-1)[1].trpgNoVitals, true, "as condições são restauradas aqui, não recalculadas");
	assert.equal(card.flags.trpg.undone, true);
	assert.equal(await undoDamage(card), false);
	assert.deepEqual(hpOf(a), [5, 4]);
});
test("desfazer é pela diferença: a cura que veio depois continua valendo", async () => {
	const a = hero("A", { hp: 20 }); aim(a);
	const card = asMessage(await applyDamageMessage(dmg(8)));
	await a.applyDamage(3, -1);
	await undoDamage(card);
	assert.deepEqual(hpOf(a), [23, 0]);
});
test("desfazer o primeiro de dois golpes: continua caído se os PV de agora ainda são 0 ou menos", async () => {
	const a = hero("A", { hp: 10 }); aim(a);
	const first = asMessage(await applyDamageMessage(dmg(2)));
	await a.applyDamage(13, 1); await a.createEmbeddedDocuments("", [{ statuses: ["inconsciente"] }, { statuses: ["sangrando"] }]);
	await undoDamage(first);
	assert.deepEqual([hpOf(a), [...a.statuses].sort()], [[-3, 0], ["inconsciente", "sangrando"]]);
	await a.applyDamage(1, -1);
	const second = asMessage(await applyDamageMessage(dmg(0)));
	assert.equal(second.flags.trpg.targetResults.undo.length, 0);
});
test("desfazer cura: volta a ficar caído, sem voltar a sangrar se já estava estável", async () => {
	const a = hero("A", { hp: -4, statuses: ["inconsciente"] }); aim(a);
	const card = asMessage(await applyDamageMessage(dmg(10, { type: "healing" }), -1));
	assert.equal(a.system.attributes.hp.value, 6);
	for (const fx of [...a.effects]) await fx.delete();
	await undoDamage(card);
	assert.deepEqual([hpOf(a), [...a.statuses]], [[-4, 0], ["inconsciente"]]);
});
test("desfazer: sem permissão em algum alvo, não mexe em ninguém", async () => {
	const a = hero("A"), b = hero("B"); aim(a, b);
	const card = asMessage(await applyDamageMessage(dmg(5)));
	b.isOwner = false;
	assert.equal(await undoDamage(card), false);
	assert.deepEqual([hpOf(a), hpOf(b)], [[15, 0], [15, 0]]);
});
test("dreno: no máximo os PV que o alvo tinha; morto-vivo e construto não dão nada", () => {
	assert.equal(drainAmount({ kind: "hp", dealt: 12, had: 30 }), 12);
	assert.equal(drainAmount({ kind: "temp", dealt: 21, had: 6 }), 6);
	assert.equal(drainAmount({ kind: "temp", dealt: 21, had: -3 }), 0);
	assert.equal(drainAmount({ kind: "", dealt: 21, had: 30 }), 0);
	assert.equal(drainAmount({ kind: "hp", dealt: 21, had: 30, living: false }), 0);
});
test("Toque Vampírico: quem lançou ganha PV temporários; desfazer tira dos dois", async () => {
	const mage = hero("M", { hp: 10 }), a = hero("A", { hp: 9 }); aim(a);
	const card = asMessage(await applyDamageMessage(dmg(21, { attackInfo: { drain: "temp" } }, mage)));
	assert.deepEqual(hpOf(mage), [10, 9]);
	assert.match(card.content, /M[\s\S]*9 PV temporários/);
	await undoDamage(card);
	assert.deepEqual([hpOf(mage), hpOf(a)], [[10, 0], [9, 0]]);
	mage.system.attributes.hp.value = 10;
	await applyDamageMessage(dmg(6, { attackInfo: { drain: "hp" } }, mage));
	assert.deepEqual(hpOf(mage), [16, 0]);
});
test("distância: −2 até o dobro, −4 até o quádruplo; Tiro Longo dobra o alcance (p. 142)", () => {
	const far = (o) => attackSituations({ melee: false, ...o }).filter((c) => /longe/.test(c.id)).map((c) => [c.name, c.value]);
	assert.deepEqual(far({ range: 18 }), [["Alvo entre 18 e 36 m", "-2"], ["Alvo entre 36 e 72 m", "-4"]]);
	assert.deepEqual(far({ range: 4.5, rangeTimes: 2 }), [["Alvo entre 9 e 18 m", "-2"], ["Alvo entre 18 e 36 m", "-4"]]);
	assert.deepEqual(far({}), []);
	assert.deepEqual(attackSituations({ melee: true, range: 18 }).filter((c) => /longe/.test(c.id)), []);
});
test("montado: atirar com a montaria andando custa −4 (−2 com Tiro Montado)", () => {
	const m = (o) => attackSituations({ mounted: true, ...o }).filter((c) => c.id === "sit-montado").map((c) => c.value);
	assert.deepEqual([m({ melee: false }), m({ melee: false, mountedShot: true }), m({ melee: true }), m({ melee: false, mounted: false })], [["-4"], ["-2"], [], []]);
});
test("montado e ferido: Cavalgar contra o dano; falhou, cai e sofre 1d6", async () => {
	created.length = 0;
	const a = hero("A", { hp: 20, statuses: ["montado"] }); aim(a);
	await applyDamageMessage(dmg(7));
	assert.match(created.at(-1).content, /data-trpg-ride="A" data-dc="7"/);
	assert.equal(rideCheck(a, 0), null);
	a.rollSkill = async (k, o) => { assert.deepEqual([k, o.targetValue], ["cav", 7]); return { total: 7 }; };
	assert.equal(await rollRide(a, 7), true);
	assert.ok(a.statuses.has("montado"));
	a.rollSkill = async () => ({ total: 6 });
	die = 4;
	assert.equal(await rollRide(a, 7), false);
	assert.deepEqual([a.system.attributes.hp.value, [...a.statuses]], [9, ["caido"]]);
	a.rollSkill = async () => { throw new Error("não devia rolar"); };
	assert.equal(await rollRide(a, 7), null, "já desmontou");
});
test("testes para conseguir lançar: montado 15 + nível, surdo 10 + nível", () => {
	const spell = (statuses, level = 3) => ({ type: "spell", system: { level }, actor: { statuses: new Set(statuses) } });
	assert.deepEqual(castChecks(spell(["montado"])).map((c) => c.dc), [18]);
	assert.deepEqual(castChecks(spell(["surdo", "montado"])).map((c) => c.dc), [18, 13]);
	assert.deepEqual(castChecks(spell([])), []);
	assert.deepEqual(castChecks({ ...spell(["surdo"]), type: "feat" }), []);
});
test("desfazer uso: devolve PM, uso e cópia preparada pela diferença", async () => {
	const { spentOf, undoSpent } = await import("../module/desfazer.js");
	const prop = (o, k) => k.split(".").reduce((x, p) => x?.[p], o);
	foundry.utils.getProperty = prop;
	const doc = (uuid, data) => { const d = { uuid, isOwner: true, ...data, update: async (u) => { for (const [k, v] of Object.entries(u)) { const p = k.split("."), last = p.pop(); p.reduce((x, q) => (x[q] ??= {}), d)[last] = v; } } }; actors.set(uuid, d); return d; };
	const a = doc("AA", { system: { attributes: { mp: { value: 10 } } } });
	const it = doc("II", { system: { uses: { value: 2 } }, flags: { trpg: { preparedCount: 2, preparedCosts: [3, 4] } } });
	const itemUpd = { "system.uses.value": 1, "flags.trpg.preparedCount": 1, "flags.trpg.preparedCosts": [3] };
	const spent = [...spentOf(a, { "system.attributes.mp.value": 7 }), ...spentOf(it, itemUpd)];
	await a.update({ "system.attributes.mp.value": 7 }); await it.update(itemUpd);
	await a.update({ "system.attributes.mp.value": 5 }); // gastou mais depois
	const card = { flags: { trpg: { spent } }, async setFlag(_s, k, v) { this.flags.trpg[k] = v; } };
	assert.equal(await undoSpent(card), true);
	assert.deepEqual([a.system.attributes.mp.value, it.system.uses.value, it.flags.trpg.preparedCount, it.flags.trpg.preparedCosts], [8, 2, 2, [3, 4]]);
	assert.equal(await undoSpent(card), false);
	assert.deepEqual(spentOf(a, { "system.attributes.mp.value": 8 }), [], "nada mudou, nada a devolver");
});
test("investida montada: lança montada ×2; com Investida Implacável arma comum ×2 e lança ×3; junto do crítico soma os multiplicadores", async () => {
	const { mountedCharge, damageTimes } = await import("../module/combat-rules.js");
	const t = (o) => mountedCharge({ mounted: true, melee: true, ...o })?.times ?? 0;
	assert.deepEqual([t({ name: "Lança Montada" }), t({ name: "Espada Longa" }), t({ name: "Espada Longa", relentless: true }), t({ name: "Lança Montada +1", relentless: true }), t({ name: "Lança", relentless: true, mounted: false }), t({ name: "Arco Longo", relentless: true, melee: false })], [2, 0, 2, 3, 0, 0]);
	assert.deepEqual([damageTimes(1, 1), damageTimes(2, 1), damageTimes(1, 2), damageTimes(2, 2), damageTimes(3, 3)], [1, 2, 2, 3, 5]);
});
