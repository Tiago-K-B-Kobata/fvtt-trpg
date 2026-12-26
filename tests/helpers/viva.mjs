// Ficha real (Actor5e) que se recalcula a cada gravação, para testes de fluxo na mesa: PV, efeitos, flags e chat.
import { makeActor, settings } from "./fake-foundry.mjs";

export const chat = [];
export const dice = []; // próximos resultados (total de cada rolagem); vazio = 3
const gm = { id: "gm", isGM: true, isSelf: true };
export function mesa() {
	for (const [k, v] of Object.entries({ autoVitals: true, autoVersus: true })) settings.set(`trpg.${k}`, v);
	settings.set("core.messageMode", "public");
	Object.assign(game, { user: { ...gm, targets: new Set() }, users: Object.assign([gm, { id: "p", isGM: false }], { activeGM: gm }), combat: null, messages: { contents: [] }, socket: { emit() {} } });
	CONFIG.statusEffects = []; CONFIG.ActiveEffect = {};
	foundry.utils.escapeHTML = (s) => s;
	foundry.applications.handlebars = { renderTemplate: async (_t, d) => JSON.stringify(d) };
	foundry.documents.ChatMessage.create = async (d) => { const m = { ...d, id: `m${chat.length}`, data: d.content?.startsWith?.("{") ? JSON.parse(d.content) : null, setFlag: async (_s, k, v) => { m.flags.trpg[k] = v; } }; chat.push(m); game.messages.contents.push(m); return m; };
	const Old = foundry.dice.Roll;
	foundry.dice.Roll = Object.assign(class { constructor(f) { this.formula = String(f); } async evaluate() { this.total = /^\s*\d+\s*$/.test(this.formula) ? Number(this.formula) : dice.length ? dice.shift() : 3; return this; } async toMessage(d) { chat.push(d); } }, { replaceFormulaData: Old.replaceFormulaData, safeEval: Old.safeEval, getFormula: Old.getFormula });
}
let n = 0;
/** @param {{saves?: number[]}} o  saves: totais dos próximos testes de resistência (o d20 fica em 10) */
export function viva(o = {}, { type = "", hp = 40, max = 40, saves = [], player = true, name = "Brom" } = {}) {
	const a = makeActor({ level: 5, abilities: { con: 14, str: 16, dex: 12, wis: 10 }, ...o });
	const src = { value: hp, max, temp: 0 };
	Object.assign(a, { uuid: `Actor.${++n}`, id: `a${n}`, name, img: "", isOwner: true, hasPlayerOwner: player, effects: [], tests: [] });
	if (type) a.system.details.type = { value: type };
	const calc = () => { Object.assign(a.system.attributes.hp, { value: src.value, max: src.max, temp: src.temp, tempmax: 0 }); a.prepareDerivedData(); };
	a.update = async (u) => {
		for (const [k, v] of Object.entries(u)) {
			if (k.startsWith("system.attributes.hp.")) src[k.split(".").at(-1)] = v;
			else if (k.startsWith("flags.trpg.")) { const path = k.split(".").slice(2); let at = a.flags.trpg; for (const p of path.slice(0, -1)) at = at[p] ??= {}; const last = path.at(-1); if (last.startsWith("-=")) delete at[last.slice(2)]; else at[last] = v; }
		}
		calc(); return a;
	};
	a.setFlag = (_s, k, v) => a.update({ [`flags.trpg.${k}`]: v });
	a.unsetFlag = async (_s, k) => { delete a.flags.trpg[k]; calc(); };
	a.applyDamage = async (d, m = 1) => a.update({ "system.attributes.hp.value": Math.min(a.system.attributes.hp.max, src.value - Math.floor(d * m)) });
	a.createEmbeddedDocuments = async (_t, l) => l.map((d) => {
		const fx = { ...structuredClone(d), id: `f${++n}`, uuid: `${a.uuid}.Fx.${n}`, isOwner: true, parent: a, statuses: new Set(d.statuses), flags: structuredClone(d.flags ?? {}) };
		fx.toObject = () => ({ ...structuredClone(d), _id: fx.id, flags: structuredClone(fx.flags) });
		fx.update = async (u) => { for (const [k, v] of Object.entries(u)) { const p = k.split("."); let at = fx; for (const x of p.slice(0, -1)) at = at[x] ??= {}; at[p.at(-1)] = structuredClone(v); } return fx; };
		fx.delete = async () => { a.effects.splice(a.effects.indexOf(fx), 1); for (const s of fx.statuses) a.statuses.delete(s); calc(); };
		a.effects.push(fx); for (const s of fx.statuses) a.statuses.add(s); calc(); return fx;
	});
	a.rollAbilitySave = async (id, opt = {}) => {
		const extra = (opt.parts ?? []).reduce((s, p) => s + Number(p), 0);
		const total = (saves.length ? saves.shift() : 10) + extra;
		a.tests.push({ id, against: opt.against ?? [], extra });
		return { total, formula: "1d20", options: {}, dice: [{ results: [{ result: 10, active: true }] }] };
	};
	calc();
	globalThis.fromUuid = async (u) => docs.get(u) ?? [...docs.values()].flatMap((x) => x.effects ?? []).find((e) => e.uuid === u) ?? null;
	docs.set(a.uuid, a);
	return a;
}
export const docs = new Map();
export const token = (a) => ({ name: a.name, actor: a, document: { uuid: `Token.${a.uuid}`, texture: {} } });
