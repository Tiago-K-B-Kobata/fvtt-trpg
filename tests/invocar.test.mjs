// Invocações: lugares livres, dono e lado certos, duração, dissipar, 0 PV; morto-vivo destruído com 0 PV.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeActor, notes } from "./helpers/fake-foundry.mjs";
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
globalThis.fetch = async (u) => ({ ok: true, json: async () => json(String(u).replace(/^systems\/[^/]+\/data\//, "")) });
game.system = { id: "trpg" };
const I = await import("../module/invocar.js");
const { hpState } = await import("../module/rules.js");
const { spells } = json("acervo-magias.json");
const { creatures } = json("livros/basico-criaturas.json");
const { acervoItemData } = await import("../module/acervo.js");

const reg = new Map(); const chat = [], whispers = []; let made = []; let n = 0;
const player = { id: "p", isGM: false }, gm = { id: "gm", isGM: true, isSelf: true };
function setup() {
	reg.clear(); chat.length = 0; made = []; notes.length = 0;
	const scene = { grid: { size: 100 }, tokens: [], createEmbeddedDocuments: async (_t, l) => l.map((d) => { const t = { ...d, id: `t${++n}`, uuid: `T${n}`, delete: async () => { scene.tokens.splice(scene.tokens.indexOf(t), 1); reg.delete(t.uuid); } }; scene.tokens.push(t); reg.set(t.uuid, t); return t; }) };
	const caster = { id: "c", uuid: "Actor.c", name: "Lyra", ownership: { p: 3 }, effects: [], testUserPermission: (u) => u.id === "p" };
	const tok = { id: "tc", x: 500, y: 500, width: 1, disposition: 1, parent: scene }; scene.tokens.push(tok);
	caster.getActiveTokens = () => [{ document: tok }];
	caster.createEmbeddedDocuments = async (_t, [d]) => { const e = { ...d, parent: caster, update: async (u) => Object.assign(e, { updated: u }), delete: async () => { caster.effects.splice(caster.effects.indexOf(e), 1); await I.summonGone(e); } }; caster.effects.push(e); return [e]; };
	reg.set(caster.uuid, caster);
	globalThis.fromUuid = async (u) => reg.get(u) ?? null;
	game.user = gm; game.users = Object.assign([gm, player], { activeGM: gm, get: (id) => [gm, player].find((u) => u.id === id) });
	game.actors = Object.assign([], { get: () => caster }); game.folders = []; game.combat = null;
	foundry.documents.Folder = { create: async (d) => ({ id: "f", ...d }) };
	foundry.documents.ChatMessage = { create: async (d) => (whispers.push(d.whisper), chat.push(d.content)), getSpeaker: () => ({}) };
	foundry.utils.escapeHTML ??= (s) => s; foundry.utils.deepClone ??= structuredClone;
	const Doc = function (d) { const a = makeActor({ type: d.type, classes: [], items: d.items.map((i, k) => ({ ...structuredClone(i), id: `i${k}` })), flags: d.flags.trpg, level: 5 }); return a; };
	Doc.create = async (d) => { const a = { ...d, getTokenDocument: async (o) => ({ toObject: () => o }) }; made.push(a); game.actors.push(a); return a; };
	CONFIG.Actor = { documentClass: Doc };
	return { scene, caster };
}
const item = (caster, name) => { const d = acervoItemData(spells.find((s) => s.name === name)); return { ...d, actor: caster }; };
foundry.dice.Roll = class extends foundry.dice.Roll { constructor(f, ...r) { super(f, ...r); this.f = f; } async evaluate() { return { total: Number(this.f) || 3 }; } };
beforeEach(setup);

test("lugares: em volta, sem pisar em ninguém, para qualquer tamanho", () => {
	for (const side of [1, 2, 3]) {
		const taken = [{ x: 4, y: 4, side: 1 }];
		const p = I.spots({ x: 5, y: 5, side: 1 }, 8, side, 1, taken);
		assert.equal(p.length, 8);
		const all = [...p.map((q) => ({ ...q, side })), { x: 5, y: 5, side: 1 }, ...taken];
		for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) assert.ok(!(a.x < b.x + b.side && a.x + a.side > b.x && a.y < b.y + b.side && a.y + a.side > b.y), `${side}: ${JSON.stringify([a, b])}`);
	}
	assert.ok(I.spots({ x: 0, y: 0, side: 1 }, 3, 1, 1).every((p) => p.x >= 0 && p.y >= 0), "no canto do mapa não sai para fora");
});
test("Invocar Monstro III: um token do lado de quem lançou, com o mesmo dono, e some quando o efeito acaba", async () => {
	const { scene, caster } = setup();
	await I.requestSummon(item(caster, "Invocar Monstro III"));
	assert.equal(scene.tokens.length, 2); assert.equal(scene.tokens[1].disposition, 1); assert.equal(scene.tokens[1].flags.trpg.summoned.vanish, true);
	assert.deepEqual(made[0].ownership, { p: 3 }); assert.equal(made[0].flags.trpg.summoned.of, "Actor.c"); assert.match(chat[0], /Monstro III.*35 PV, CA 17/);
	await caster.effects[0].delete();
	assert.equal(scene.tokens.length, 1);
	await I.requestSummon(item(caster, "Invocar Monstro III"));
	assert.equal(made.length, 1, "a ficha é reaproveitada");
});
test("perder a concentração em combate deixa mais uma rodada; fora dele some na hora", async () => {
	const { scene, caster } = setup();
	await I.requestSummon(item(caster, "Invocar Monstro I"));
	const conc = { parent: caster, flags: { trpg: { concentration: { name: "Invocar Monstro I" } } } };
	game.combat = { started: true, round: 2, turn: 0, id: "c" };
	await I.summonGone(conc); assert.ok(caster.effects[0].updated); assert.equal(scene.tokens.length, 2);
	game.combat = null; await I.summonGone(conc); assert.equal(scene.tokens.length, 1);
});
test("mortos-vivos criados ficam: sem efeito para vencer e sem sumir com 0 PV", async () => {
	const { scene, caster } = setup();
	foundry.applications.api.DialogV2.prompt = async () => "1";
	await I.requestSummon(item(caster, "Criar Mortos-Vivos Menor"));
	assert.equal(scene.tokens[1].name, "Zumbi"); assert.equal(caster.effects.length, 0); assert.equal(scene.tokens[1].flags.trpg.summoned.vanish, false);
	assert.deepEqual(hpState(0, 14, true).state, "morto"); assert.equal(hpState(1, 14, true).state, "ok"); assert.equal(hpState(0, 14).state, "negativo");
});
test("invocada com 0 PV desaparece; sem permissão nada acontece; sem token avisa", async () => {
	const { scene, caster } = setup();
	await I.requestSummon(item(caster, "Invocar Monstro I"));
	const token = scene.tokens[1];
	const hurt = (value) => I.summonFell({ token, system: { attributes: { hp: { value } } } }, { system: { attributes: { hp: { value } } } });
	await hurt(4); assert.equal(scene.tokens.length, 2); await hurt(0); assert.equal(scene.tokens.length, 1);
	caster.testUserPermission = () => false;
	assert.equal(await I.onSummonSocket({ caster: "Actor.c", creature: "zumbi", count: 1, userId: "p" }), null);
	caster.getActiveTokens = () => []; await I.onSummonSocket({ caster: "Actor.c", creature: "zumbi", count: 1, userId: "gm" });
	assert.ok(notes.some((x) => /precisa de um token/.test(JSON.stringify(x))));
});
test("toda criatura citada nas magias e nos poderes existe", () => {
	const ids = new Set(creatures.map((c) => c.id));
	const all = [...spells.map((s) => s.effect?.summon), ...creatures.flatMap((c) => c.specials.map((s) => s.summon))].filter(Boolean);
	assert.equal(all.length, 16 + 2); for (const s of all) for (const o of s.options) assert.ok(ids.has(o.id), o.id);
});

test("a GM's summon keeps HP and AC out of public chat; a player's stays public", async () => {
	const { caster } = setup(); caster.hasPlayerOwner = true; whispers.length = 0; await I.requestSummon(item(caster, "Invocar Monstro III")); assert.equal(whispers.at(-1), undefined);
	const foe = setup().caster; foe.hasPlayerOwner = false; await I.requestSummon(item(foe, "Invocar Monstro III")); assert.deepEqual(whispers.at(-1), ["gm"]);
});
test("if the duration effect fails, the summoned tokens do not stay on the map", async () => {
	const { scene, caster } = setup(); caster.createEmbeddedDocuments = async () => { throw new Error("rede"); }; scene.deleteEmbeddedDocuments = async (_t, ids) => { scene.tokens = scene.tokens.filter((t) => !ids.includes(t.id)); };
	await I.requestSummon(item(caster, "Invocar Monstro III")).catch(() => {}); assert.equal(scene.tokens.length, 1);
});
