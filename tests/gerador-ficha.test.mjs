// Do sorteio à ficha gravada: createNpc com Actor/Item reais do sistema.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareLibrary } from "../module/assistente.js";
import { npcSheet, pools } from "../module/gerador.js";
import { makeNpc, newGen, npcHTML, requestOf } from "../module/gerador-ui.js";
import { npcName } from "../module/personalidade.js";
import { blank, lib as base, live, setPath, store } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, gear: read("basico-itens"), forge: JSON.parse(fs.readFileSync(new URL("../data/forja.json", import.meta.url), "utf8")), allies: read("basico-aliados"), hazards: read("basico-perigos"), treasure: read("basico-tesouro"), more: ["compilado-talentos", "classes-prestigio", "classes-novas", "racas-outros"].map(read) });
const dice = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const world = { made: [], gone: 0 };
class Doc { // guarda como o Foundry guardaria e recalcula com as classes reais
	constructor(d) { this.doc = { ...blank(), name: d.name, flags: structuredClone(d.flags) }; this.data = d; this.uuid = "Actor.n"; world.made.push(this); }
	static async create(d) { return new Doc(d); }
	get items() { return Object.assign([...this.doc.items], { has: (id) => this.doc.items.some((i) => i._id === id), get: (id) => this.doc.items.find((i) => i._id === id) }); }
	get actor() { const a = live(this.doc); a.flags = this.doc.flags; return a; }
	get system() { return this.actor.system; }
	toObject() { return structuredClone(this.doc); }
	async createEmbeddedDocuments(_t, list) { this.doc = store(this.doc, { actor: {}, create: list, update: [], delete: [] }); }
	async updateEmbeddedDocuments(_t, list) { this.doc = store(this.doc, { actor: {}, create: [], update: list, delete: [] }); }
	async deleteEmbeddedDocuments(_t, ids) { this.doc.items = this.doc.items.filter((i) => !ids.includes(i._id)); }
	async update(u) { if (world.fail && "system.details.biography.value" in u) throw new Error("rede caiu"); for (const [k, v] of Object.entries(u)) setPath(this.doc, k, v); }
	async delete() { world.gone++; }
}
const ready = async () => { CONFIG.Actor ??= {}; CONFIG.Actor.documentClass = Doc; game.folders ??= []; foundry.documents ??= {}; foundry.documents.Folder = { create: async () => ({ id: "f" }) }; foundry.utils.escapeHTML ??= (t) => t; return import("../module/apps/gerador.js"); };

test("ficha criada bate com a prévia: PV, CA, resistências, dinheiro, notas e item vestido", async () => {
	const { createNpc } = await ready(), bad = [];
	for (const [i, o] of [{ class: "guerreiro", level: "5" }, { class: "mago", level: "4", profile: "elite" }, { class: "clerigo", level: "7", profile: "chefe" }, { class: "ladino", level: "3", side: "1" }, { class: "druida", level: "6", profile: "elite" }, ...Array.from({ length: 14 }, (_, k) => ({ level: String(1 + (k % 10)), profile: ["comum", "elite", "chefe"][k % 3] }))].entries()) {
		const n = makeNpc({ ...newGen(), ...o }, lib, dice(i * 77 + 5)), p = npcSheet(n, lib), a = await createNpc(n, lib), s = a.system, tag = `${n.plan.race.id}/${n.plan.levels[0].class} ${o.level}: `;
		if (s.attributes.hp.max !== p.hp || a.doc.system.attributes.hp.value !== p.hp) bad.push(`${tag}PV ${a.doc.system.attributes.hp.value}/${s.attributes.hp.max} x ${p.hp}`);
		if (s.attributes.ac.value !== p.ac) bad.push(`${tag}CA ${s.attributes.ac.value} x ${p.ac}`);
		for (const [k, name] of [["fortitude", "Fortitude"], ["reflex", "Reflexos"], ["will", "Vontade"]]) { const v = s.saves[k].save; if (v !== p.saves[name]) bad.push(`${tag}${name} ${v} x ${p.saves[name]}`); }
		const worn = a.doc.items.filter((x) => ["weapon", "equipment"].includes(x.type) && x.system.equipped); if (!worn.some((x) => x.type === "weapon")) bad.push(`${tag}sem arma na mão`);
		if (!a.doc.system.details.biography.value.includes(n.traits.secret) || a.doc.system.details.biography.public.includes(n.traits.secret)) bad.push(`${tag}segredo no lugar errado`);
		if (a.data.ownership.default !== 0 || a.data.prototypeToken.disposition !== Number(o.side ?? -1) || a.doc.flags.trpg.npc.profile !== n.profile) bad.push(`${tag}dono, lado ou marca`);
		const spell = a.actor.items.find((x) => x.type === "spell"); if (spell && spell.castingMode !== "spontaneous") bad.push(`${tag}magia ${spell.castingMode}`); if (["mago", "clerigo", "druida"].includes(o.class) && !spell) bad.push(`${tag}sem magia`);
	}
	assert.deepEqual(bad, []);
});
test("se a gravação falha no meio, a ficha pela metade é apagada e o erro aparece", async () => {
	const { createNpc } = await ready(); world.fail = true; const before = world.gone;
	await assert.rejects(createNpc(makeNpc({ ...newGen(), class: "guerreiro", level: "1" }, lib, dice(3)), lib), /rede caiu/); assert.equal(world.gone, before + 1); world.fail = false;
});
test("formulário: vazio, fora do limite e talento inexistente não quebram; toda raça tem nome", () => {
	assert.deepEqual(requestOf({ ...newGen(), level: "", feat: "não existe" }, lib), { level: 1, profile: "comum", surprise: false }); assert.equal(requestOf({ ...newGen(), level: "99" }, lib).level, 20);
	assert.deepEqual(requestOf({ ...newGen(), level: "4", feat: "ataque poderoso", featAt: "9" }, lib).feats, [{ id: "ataque-poderoso", at: 4 }]);
	for (const r of pools(lib).races) assert.match(npcName(r.id, dice(r.id.length)), /^\S+ \S+/);
	const html = npcHTML({ ...makeNpc({ ...newGen(), level: "2" }, lib, dice(8)), name: '<b>"x"' }, lib, newGen()); assert.ok(!html.includes("<b>\"x\"") && !/undefined|NaN|\[object/.test(html));
});
test("nomes do grupo não se repetem", () => { const used = []; for (let i = 0; i < 12; i++) used.push(npcName("goblin", dice(7), used)); assert.equal(new Set(used).size, 12); });
test("a prévia mostra nomes, nunca códigos internos, nas escolhas dos talentos", () => {
	const codes = new Set([...lib.spells, ...lib.deities].filter((x) => x.id !== x.name.toLowerCase()).map((x) => x.id)), bad = [];
	for (let s = 1; s <= 25; s++) { const html = npcHTML(makeNpc({ ...newGen(), level: "9", surprise: true }, lib, dice(s * 97)), lib, newGen()); for (const [, c] of html.matchAll(/\(([a-z0-9-]+)\)/g)) if (codes.has(c)) bad.push(c); }
	assert.deepEqual(bad, []);
});
test("NPC com modelo: cada um entra na ficha, sobe o ND e respeita a tendência", async () => {
	const { createNpc } = await ready(), { npcModels } = await import("../module/modelos.js"), bad = [];
	for (const [i, m] of npcModels().entries()) { const n = makeNpc({ ...newGen(), level: "5", class: ["guerreiro", "ladino", "mago"][i % 3], model: m.id }, lib, dice(i * 41 + 3)), p = npcSheet(n, lib), a = await createNpc(n, lib), s = a.system;
		if (s.attributes.hp.max !== p.hp && !(m.noCon || m.hpLevel)) bad.push(`${m.id}: PV ${s.attributes.hp.max} x ${p.hp}`); if (s.attributes.ac.value !== p.ac) bad.push(`${m.id}: CA ${s.attributes.ac.value} x ${p.ac}`); if (n.cr <= 5 || a.doc.flags.trpg.npc.cr !== n.cr) bad.push(`${m.id}: ND ${n.cr}`);
		if (m.al && !n.plan.alignment.includes(m.al.at(-1))) bad.push(`${m.id}: ${n.plan.alignment}`); if (!a.doc.items.some((x) => x.name.includes(m.name) || (m.id === "meio-dragao" && /dragão/i.test(x.name)))) bad.push(`${m.id}: sem a habilidade do modelo`); if (n.problems.length) bad.push(`${m.id}: ${n.problems[0]}`); if (m.id === "vampiro" && s.attributes.hp.max < 20) bad.push(`vampiro PV ${s.attributes.hp.max}`); if (/undefined|NaN/.test(npcHTML(n, lib, newGen()))) bad.push(`${m.id}: texto`); }
	assert.deepEqual(bad, []);
});
