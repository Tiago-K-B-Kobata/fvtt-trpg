// Foundry falso mínimo para rodar o Actor5e / Item5e REAIS nos testes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const repo = path.resolve(here, "../..");

/* ---------- Foundry falso ---------- */
export const getProperty = (o, k) => k.split(".").reduce((a, p) => (a == null ? undefined : a[p]), o);
Number.isNumeric = (n) => n !== null && n !== "" && !Number.isNaN(Number(n)) && Number.isFinite(Number(n));
Math.clamp = (n, a, b) => Math.min(Math.max(n, a), b);
Number.prototype.toNearest = function (i = 1) { return Math.round(this / i) * i; };
Object.defineProperty(Array.prototype, "filterJoin", { value(sep) { return this.filter(Boolean).join(sep); } });
String.prototype.slugify = function () { return this.toLowerCase().replace(/[^a-z0-9]+/g, "-"); };
export const settings = new Map([["trpg.idjMode", false], ["trpg.autoWeaponDamage", true]]);
globalThis.game = { settings: { get: (s, k) => settings.get(`${s}.${k}`) }, i18n: { localize: (k) => k, format: (k) => k } };
class Doc {
	getFlag(scope, key) { return getProperty(this.flags?.[scope] ?? {}, key); }
}
globalThis.foundry = {
	utils: { isEmpty: (o) => !o || !Object.keys(o).length, getProperty, deepClone: structuredClone, mergeObject: (a, b) => Object.assign(a, b) },
	documents: { Actor: Doc, Item: Doc, ChatMessage: { getSpeaker: () => ({}) } },
	dice: { Roll: Object.assign(class Roll { constructor(f) { this.formula = f; this.terms = []; } }, { getFormula: () => "0", replaceFormulaData: (f, data = {}, { missing } = {}) => String(f).replace(/@([a-z.0-9_-]+)/gi, (m, k) => getProperty(data, k) ?? missing ?? m), safeEval: (f) => Number(new Function("floor", "ceil", "max", "min", "abs", `return (${f});`)(Math.floor, Math.ceil, Math.max, Math.min, Math.abs)) }) },
	applications: {
		api: { HandlebarsApplicationMixin: (B) => class extends B {}, ApplicationV2: class {}, DialogV2: class {}, DocumentSheetV2: class {} },
		sheets: { ActorSheetV2: class {}, ItemSheetV2: class {} },
		ux: { TextEditor: class {} },
	},
};
globalThis.Hooks = { on() {}, once() {}, call() {}, callAll() {} };
export const notes = [];
globalThis.ui = { notifications: { warn: (m) => notes.push(["warn", m]), error: (m) => notes.push(["error", m]), info: (m) => notes.push(["info", m]) } };

export const { TRPG } = await import(pathToFileURL(path.join(repo, "module/config.js")).href);
globalThis.CONFIG = { TRPG };
export const Actor5e = (await import(pathToFileURL(path.join(repo, "module/actor/entity.js")).href)).default;
export const Item5e = (await import(pathToFileURL(path.join(repo, "module/item/entity.js")).href)).default;

export const template = JSON.parse(fs.readFileSync(path.join(repo, "template.json"), "utf8"));
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
export function deepMerge(a, b) {
	for (const [k, v] of Object.entries(b)) a[k] = isObj(v) && isObj(a[k]) ? deepMerge(a[k], v) : structuredClone(v);
	return a;
}
export function systemFor(type, tpl) {
	const def = structuredClone(tpl[type]);
	const out = {};
	for (const t of def.templates ?? []) deepMerge(out, tpl.templates[t]);
	delete def.templates;
	return deepMerge(out, def);
}

export function makeItem(actor, data) {
	const it = Object.create(Item5e.prototype);
	Object.assign(it, { id: data.id ?? Math.random().toString(36).slice(2), type: data.type, name: data.name ?? data.type, flags: data.flags ?? {}, labels: {} });
	it.system = Object.assign(systemFor(data.type, template.Item), structuredClone(data.system ?? {}));
	Object.defineProperty(it, "actor", { value: actor });
	Object.defineProperty(it, "isOwned", { value: true });
	it.getRollData = () => ({ ...structuredClone(actor.system), mod: actor.system.abilities[it.abilityMod]?.mod ?? 0, item: it.system });
	return it;
}

export function makeActor({ level = 5, abilities = {}, size = "med", statuses = [], flags = {}, classes = [{ levels: 5, bab: "high" }], items = [], system = null, type = "character" } = {}) {
	const a = Object.create(Actor5e.prototype);
	a.type = type;
	a.flags = { trpg: flags };
	a.statuses = new Set(statuses);
	a._preparationWarnings = [];
	a.system = systemFor(type, template.Actor);
	if (system) a.system = structuredClone(system);
	for (const [k, v] of Object.entries(abilities)) a.system.abilities[k].value = v;
	if (!system) a.system.traits.size = size;
	const list = [];
	for (const c of classes) list.push(makeItem(a, { type: "class", system: c }));
	for (const it of items) list.push(makeItem(a, it));
	a.items = Object.assign(list, { get: (id) => list.find((i) => i.id === id) });
	Object.defineProperty(a, "itemTypes", { configurable: true, get: () => ({ equipment: list.filter((i) => i.type === "equipment") }) });
	a.getRollData = () => ({ ...a.system }); // cópia rasa, como no Foundry (a CA guarda o item da armadura)
	a.prepareBaseData();
	a.prepareDerivedData();
	return a;
}

