// Ficha guardada de mentira + conferência contra o plano, para os testes de ficha-itens e os fluxos.
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeActor, template, systemFor, deepMerge, repo, TRPG } from "./fake-foundry.mjs";
export { TRPG, systemFor, template };
const read = (p) => JSON.parse(fs.readFileSync(`${repo}/data/${p}`, "utf8"));
export const lib = { ...read("livros/basico-racas.json"), ...read("livros/basico-classes.json"), ...read("livros/basico-talentos.json"), spells: read("acervo-magias.json").spells };
export const P = await import("../../module/plano-ficha.js");
export const F = await import("../../module/ficha-itens.js");
export const ELITE = { str: 17, dex: 13, con: 15, int: 12, wis: 10, cha: 8 };
export const hero = (o = {}) => P.newPlan({ race: { id: "humano", picks: ["str", "con"] }, abilities: ELITE, alignment: "lg", ...o });
export const lv = (cls, o = {}) => ({ class: cls, ...o });
export const add = (plan, ...levels) => levels.reduce((p, l) => P.withLevel(p, l), plan);

/* ---------- ficha guardada (o que o Foundry grava) ---------- */
let ids = 0;
export const blank = () => ({ system: systemFor("character", template.Actor), flags: { trpg: {} }, items: [] });
export const setPath = (o, path, v) => { const k = path.split("."); const last = k.pop(); k.reduce((a, p) => (a[p] ??= {}), o)[last] = structuredClone(v); };
export const get = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);
export function store(doc, changes) {
	const out = structuredClone(doc);
	for (const [p, v] of Object.entries(changes.actor)) setPath(out, p, v);
	out.items = out.items.filter((i) => !changes.delete.includes(i._id));
	for (const { _id, ...u } of changes.update) for (const [p, v] of Object.entries(u)) setPath(out.items.find((i) => i._id === _id), p, v);
	for (const d of changes.create) out.items.push({ ...structuredClone(d), system: deepMerge(systemFor(d.type, template.Item), d.system), _id: `i${++ids}` });
	return out;
}
export const apply = (doc, plan) => store(doc, F.planChanges(doc, plan, lib));
/** Ficha real calculada (Actor5e/Item5e) a partir do guardado. */
export function live(doc) {
	const a = makeActor({ type: doc.type ?? "character", statuses: (doc.effects ?? []).flatMap((e) => e.statuses ?? []), classes: [], items: doc.items.map((i) => ({ ...i, id: i._id })), flags: structuredClone(doc.flags.trpg), system: doc.system });
	for (const i of a.items) { delete i.getRollData; i.prepareFinalAttributes(); } // usa o getRollData de verdade
	return a;
}
/** Reserva de PM zerada = classe que não conjura mais; a ficha ignora. */
export const cleanFlags = ({ trpg: { mp, ...rest } }) => { const live = Object.entries(mp ?? {}).filter(([, p]) => p.max); return { ...rest, ...(live.length ? { mp: Object.fromEntries(live) } : {}) }; };
export const view = (doc) => ({ system: doc.system, flags: cleanFlags(doc.flags), items: Object.fromEntries(doc.items.map(({ _id, ...i }) => [i.flags.trpg.plan ?? i.name, i])) });
export const item = (doc, key) => doc.items.find((i) => i.flags.trpg.plan === key);

/** Compara a ficha calculada com o plano. */
export function check(doc, plan, label) {
	const s = P.planState(plan, lib);
	const a = live(doc);
	const got = a.system;
	assert.equal(got.details.level, s.level, `${label}: nível`);
	assert.equal(got.attributes.bab.total, s.bab, `${label}: BBA`);
	assert.equal(got.attributes.hp.max, s.hp, `${label}: PV`);
	for (const [k, v] of Object.entries(s.abilities)) assert.deepEqual([got.abilities[k].value, got.abilities[k].mod], [v, s.mods[k]], `${label}: ${k}`);
	assert.deepEqual(Object.keys(got.skills).filter((k) => got.skills[k].value > 0).sort(), [...s.skills].sort(), `${label}: perícias treinadas`);
	const pools = Object.fromEntries(Object.keys(s.mp).map((id) => [id, a.mpPool(id).max]));
	assert.deepEqual(pools, s.mp, `${label}: PM por classe`);
	return a;
}
/** Cria pessoa sorteada sempre igual para a mesma semente. */
export const dice = (seed) => (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
