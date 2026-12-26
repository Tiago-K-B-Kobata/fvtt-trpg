// Mundo de mentira completo, para ligar o sistema inteiro como o Foundry: importa trpg.js, dispara init → i18nInit → setup → ready e depois cada gancho.
// O ajuste é rígido como no Foundry: ler um que não foi registrado é erro.
import assert from "node:assert/strict";
import fs from "node:fs";
import { repo } from "./fake-foundry.mjs";

String.prototype.titleCase ??= function () { return this.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()); };
Array.fromRange ??= (n, min = 0) => Array.from({ length: n }, (_, i) => i + min); // extensão do Foundry
const lang = JSON.parse(fs.readFileSync(`${repo}/lang/en.json`, "utf8")); const words = {}; (function flat(o, p) { for (const k in o) typeof o[k] === "object" ? flat(o[k], `${p}${k}.`) : (words[p + k] = o[k]); })(lang, "");
const hooks = {}, reg = new Map(), val = new Map(), errors = [], sheets = [], menus = [], keys = [];
const put = (once) => (h, fn) => { assert.equal(typeof fn, "function", `gancho ${h} sem função`); (hooks[h] ??= []).push({ fn, once }); };
globalThis.Hooks = { on: put(false), once: put(true), call: (h, ...a) => fire(h, ...a), callAll: (h, ...a) => fire(h, ...a) };
async function fire(h, ...a) { for (const x of [...(hooks[h] ?? [])]) { try { await x.fn(...a); } catch (err) { errors.push(`${h}: ${err.message} @ ${err.stack.split("\n").find((l) => /[\\/](module|trpg\.js)/.test(l))?.match(/[\w-]+\.js:\d+/)?.[0]}`); } } }
class Collection extends Map { [Symbol.iterator]() { return this.values(); } filter(f) { return [...this].filter(f); } map(f) { return [...this].map(f); } find(f) { return [...this].find(f); } some(f) { return [...this].some(f); } get contents() { return [...this]; } }
const F = globalThis.foundry, C = (n) => ({ [n]: class { static implementation = this; } })[n], node = () => new Proxy({}, { get: (_t, k) => (k === "dataset" ? {} : k === "querySelectorAll" ? () => [] : k === "querySelector" ? () => null : k === "classList" ? { add() {}, remove() {}, toggle() {} } : k === "style" ? { setProperty() {} } : () => {}), set: () => true });
Object.assign(F.utils, { debounce: (f) => f, escapeHTML: (x) => String(x), randomID: () => "id", flattenObject: (o) => o, expandObject: (o) => o, setProperty() {}, hasProperty: () => false, getType: (x) => typeof x, isNewerVersion: (a, b) => a > b });
for (const n of ["ActiveEffect", "TokenDocument", "Combatant", "Combat", "Folder", "Macro", "RegionDocument"]) F.documents[n] ??= C(n);
F.documents.ChatMessage = Object.assign(C("ChatMessage"), { getSpeaker: () => ({}), create: async () => ({}), getSpeakerActor: () => null, applyMode() {} });
F.documents.collections = { CompendiumCollection: C("CompendiumCollection") };
F.canvas = { placeables: { Token: C("Token"), tokens: { TokenRuler: C("TokenRuler") } } };
F.dice.terms = Object.fromEntries(["DiceTerm", "Die", "NumericTerm", "OperatorTerm"].map((n) => [n, C(n)]));
F.applications.apps = { DocumentSheetConfig: { registerSheet: (d, s, k, o) => { assert.ok(d && k, "ficha sem classe"); sheets.push(o.label); } }, FilePicker: C("FilePicker") };
F.applications.handlebars = { loadTemplates: async (l) => { for (const p of Array.isArray(l) ? l : Object.values(l)) assert.ok(fs.existsSync(`${repo}/${p.replace("systems/trpg/", "")}`), p); }, renderTemplate: async () => "" };
F.applications.instances = new Collection(); F.audio = { AudioHelper: { play() {} } };
globalThis.HTMLElement ??= class { static [Symbol.hasInstance](o) { return typeof o === "object" && o !== null; } }; globalThis.document ??= new Proxy({}, { get: (_t, k) => (["body", "documentElement", "head"].includes(k) ? node() : k === "createElement" ? node : k === "querySelectorAll" ? () => [] : k === "querySelector" || k === "getElementById" ? () => null : () => {}) }); globalThis.window ??= globalThis; globalThis.$ ??= () => node();
globalThis.Handlebars = { registerHelper: (n, f) => { if (typeof n === "string") assert.equal(typeof f, "function", n); }, SafeString: String, registerPartial() {} };
const user = { id: "gm", isGM: true, isSelf: true, active: true, targets: new Set(), can: () => true, name: "Mestre" };
Object.assign(game, { user, users: Object.assign(new Collection([["gm", user]]), { activeGM: user }), actors: Object.assign(new Collection(), { invalidDocumentIds: new Set() }), items: new Collection(), scenes: new Collection(), combats: new Collection(), messages: new Collection(), packs: new Collection(), modules: new Collection(), folders: new Collection(), macros: new Collection(), tables: new Collection(), combat: null, time: { worldTime: 0 }, world: { id: "w" }, system: { id: "trpg", version: "9.9.9" }, socket: { on() {}, emit() {} }, keybindings: { register: (...a) => keys.push(a[1]) },
	i18n: { lang: "pt-BR", localize: (k) => words[k] ?? k, format: (k) => words[k] ?? k },
	settings: { settings: reg, register: (s, k, o) => { assert.ok(!reg.has(`${s}.${k}`), `ajuste repetido: ${k}`); reg.set(`${s}.${k}`, o); val.set(`${s}.${k}`, typeof o.default === "function" && !o.type?.prototype ? o.default() : o.default); }, registerMenu: (s, k, o) => { assert.equal(typeof o.type, "function", `menu ${k}`); menus.push(k); }, get: (s, k) => { if (s === "core") return "public"; if (!reg.has(`${s}.${k}`)) throw new Error(`ajuste não registrado: ${k}`); return val.get(`${s}.${k}`); }, set: async (s, k, v) => { if (!reg.has(`${s}.${k}`)) throw new Error(`ajuste não registrado: ${k}`); val.set(`${s}.${k}`, v); return v; } } });
const T = CONFIG.TRPG;
Object.assign(CONFIG, { ActiveEffect: {}, Actor: { typeLabels: {} }, Item: { typeLabels: {} }, Token: {}, Combat: { initiative: {}, documentClass: F.documents.Combat }, ChatMessage: { modes: {} }, Dice: { rolls: [], randomUniform: Math.random }, time: {}, statusEffects: [{ id: "dead", name: "Morto", img: "x" }], sounds: {}, ui: {}, TextEditor: { enrichers: [] }, queries: {}, fontDefinitions: {} });
globalThis.CONST = { ACTIVE_EFFECT_SHOW_ICON: { ALWAYS: 2 }, DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 }, REGION_VISIBILITY: { ALWAYS: 2 }, DEFAULT_TOKEN: "x" }; globalThis.canvas = { ready: false, tokens: { placeables: [], controlled: [] } };
globalThis.fetch = async (p) => { const f = `${repo}/${String(p).replace(/^\/?systems\/trpg\//, "").split("?")[0]}`; return { ok: fs.existsSync(f), json: async () => JSON.parse(fs.readFileSync(f, "utf8")), text: async () => fs.readFileSync(f, "utf8") }; };
globalThis.fromUuid = async () => null; globalThis.requestAnimationFrame ??= (f) => f(); process.on("unhandledRejection", (e) => errors.push(`solto: ${e.message} @ ${e.stack?.split("\n").find((l) => /[\\/](module|trpg\.js)/.test(l))?.match(/[\w-]+\.js:\d+/)?.[0]}`));


export { hooks, reg, val, errors, sheets, words, fire, node, Collection, user, T };
