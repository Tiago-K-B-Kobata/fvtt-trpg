/**
 * Diário automático do personagem: nível, XP, dinheiro, itens, quedas, combates e descansos entram sozinhos;
 * o jogador escreve, corrige e apaga o que quiser. Fica em flags.trpg.diary = { id: { t, k, n, name, text… } }.
 * Um objeto por linha (e não uma lista) para duas pessoas gravando juntas não apagarem uma à outra.
 * Só o computador de quem fez a mudança anota, e tudo o que veio junto vira uma gravação só.
 */
import { readPlan } from "./ficha-itens.js";

export const LIMIT = 300;
const JOIN = 10 * 60000; // o que se repete em 10 minutos vira uma linha
const WAIT = 300;
const GEAR = new Set(["weapon", "equipment", "consumable", "backpack", "loot"]);
const num = (v) => Number(v) || 0;
const signed = (n) => String(n).replace("-", "−");
const nf = (v) => Math.abs(v).toLocaleString("pt-BR");

/* ---- Regras (sem Foundry) ---- */

/** Os números que o diário acompanha. */
export function numbersOf(actor) {
	const { details = {}, currency: c = {}, attributes = {} } = actor.system ?? {};
	const plan = readPlan(actor);
	return { xp: num(details.xp?.value), cp: num(c.pp) * 1000 + num(c.gp) * 100 + num(c.sp) * 10 + num(c.cp), hp: num(attributes.hp?.value), dead: attributes.hp?.state === "morto", lv: plan?.levels.length ?? 0, adopted: plan?.adopted ?? 0 };
}

/** O que aconteceu entre dois retratos da ficha. */
export function diff(a, b) {
	const out = [];
	if (a.lv !== b.lv && !(!a.lv && b.adopted) && b.lv) out.push({ k: "level", from: a.lv, to: b.lv });
	if (a.xp !== b.xp) out.push({ k: "xp", n: b.xp - a.xp });
	if (a.cp !== b.cp) out.push({ k: "money", n: b.cp - a.cp });
	if (!a.dead && b.dead) out.push({ k: "dead", n: b.hp });
	else if (a.hp > 0 && b.hp <= 0) out.push({ k: "fall", n: b.hp });
	else if (a.hp <= 0 && b.hp > 0) out.push({ k: "up", n: b.hp });
	return out;
}

/** Do mais novo para o mais velho. */
export const entries = (diary) => Object.entries(diary ?? {}).filter(([, e]) => e?.k).map(([id, e]) => ({ ...e, id })).sort((a, b) => b.t - a.t);

/** O que gravar para um evento entrar no diário: { id: linha | null (apagar) }. */
export function place(diary, ev, now, newId) {
	const all = entries(diary);
	const recent = all.filter((e) => now - e.t < JOIN && !e.text);
	if (ev.k === "undo") { const last = recent.find((e) => e.k === "fall" || e.k === "dead"); return last ? { [last.id]: null } : {}; }
	const same = recent.find((e) => e.k === ev.k && e.name === ev.name || (e.k === ev.k && ev.k === "level"));
	if (same && ev.k === "rest") return {};
	if (same && ev.k === "level") return { [same.id]: same.from === ev.to ? null : { ...clean(same), to: ev.to, name: ev.name ?? "", t: now } };
	if (same && ["xp", "money", "item"].includes(ev.k)) {
		const n = same.n + ev.n;
		if (!n) return { [same.id]: null };
		if (Math.sign(same.n) === Math.sign(ev.n)) return { [same.id]: { ...clean(same), n, t: now } };
	}
	const out = { [newId()]: { t: now, ...ev } };
	// Cheio: sai o automático mais velho; o que a pessoa escreveu fica
	for (const e of all.filter((x) => !x.text).reverse().slice(0, Math.max(0, all.length + 1 - LIMIT))) out[e.id] = null;
	return out;
}
const clean = ({ id, ...e }) => e;

const COINS = [["TO", 100], ["TP", 10], ["T$", 1]];
/** Valor em T$ por extenso: "12 TO e 5 TP". */
export function moneyText(cp) {
	let left = Math.round(Math.abs(cp));
	const parts = COINS.flatMap(([name, worth]) => { const n = Math.floor(left / worth); left -= n * worth; return n ? [`${n.toLocaleString("pt-BR")} ${name}`] : []; });
	return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : parts[0] ?? "0 TO";
}

const many = (e) => (Math.abs(e.n) === 1 ? e.name : `${nf(e.n)} × ${e.name}`);
const rounds = (n) => `${n} ${n === 1 ? "rodada" : "rodadas"}`;
const TEXT = {
	level: (e) => `${!e.from ? "Personagem criado" : e.to > e.from ? `Subiu para o ${e.to}º nível` : `Voltou ao ${e.to}º nível`}${e.name ? ` (${e.name})` : ""}`,
	xp: (e) => `${e.n > 0 ? "Ganhou" : "Perdeu"} ${nf(e.n)} XP`,
	money: (e) => `${e.n > 0 ? "Ganhou" : "Gastou"} ${moneyText(e.n)}`,
	item: (e) => (e.n > 0 ? `Recebeu ${many(e)}` : e.used ? `Gastou ${many(e)}` : `Saiu do inventário: ${many(e)}`),
	fall: (e) => `Caiu com ${signed(e.n)} PV`,
	dead: () => "Morreu",
	up: (e) => `Voltou à luta com ${e.n} PV`,
	fight: (e) => (e.name ? `Lutou contra ${e.name} (${rounds(e.n)})` : `Combate de ${rounds(e.n)}`),
	rest: () => "Descansou",
	ally: (e) => e.name,
};
/** A frase da linha. O texto da pessoa vale mais que o automático. */
export const textOf = (e) => e.text || TEXT[e.k]?.(e) || "";

/** Inimigos à vista no fim do combate: "2 × Goblin e Ogro". Quem o mestre escondeu não aparece. */
export function foesOf(combatants) {
	const count = new Map();
	for (const c of combatants) {
		if (c.hidden || !c.actor || (c.actor.type === "character" && !c.actor.flags?.trpg?.npc) || num(c.token?.disposition) > 0) continue;
		const name = String(c.name ?? "").replace(/\s*\(\d+\)$/, "");
		count.set(name, (count.get(name) ?? 0) + 1);
	}
	const list = [...count].map(([name, n]) => (n > 1 ? `${n} × ${name}` : name));
	const show = list.length > 6 ? [...list.slice(0, 5), `mais ${list.length - 5}`] : list;
	return show.length > 1 ? `${show.slice(0, -1).join(", ")} e ${show.at(-1)}` : show[0] ?? "";
}

/* ---- Ligação com a ficha ---- */

const QUEUE = new Map();
const on = () => game.settings.get("trpg", "autoDiary");
const mine = (userId) => userId === game.user?.id;
const writes = (changes) => Object.fromEntries(Object.entries(changes).map(([id, e]) => (e ? [`flags.trpg.diary.${id}`, e] : [`flags.trpg.diary.-=${id}`, null])));

/** Anota um acontecimento; o que vier logo em seguida entra na mesma gravação. */
export function noteDiary(actor, ...events) {
	if (!events.length || actor?.type !== "character" || !actor.isOwner || !on()) return;
	const q = QUEUE.get(actor.uuid) ?? { actor, list: [] };
	q.list.push(...events);
	clearTimeout(q.timer);
	q.timer = setTimeout(() => flushDiary(actor).catch((err) => console.error("TRPG | diário", err)), WAIT);
	q.timer.unref?.();
	QUEUE.set(actor.uuid, q);
}

/** Grava agora o que está na fila. */
export async function flushDiary(actor) {
	const q = QUEUE.get(actor.uuid);
	if (!q) return;
	clearTimeout(q.timer);
	QUEUE.delete(actor.uuid);
	const was = actor.flags?.trpg?.diary ?? {};
	const diary = { ...was };
	const all = {};
	let t = Date.now();
	for (const ev of q.list) {
		const name = ev.k === "level" ? actor.itemTypes.class.map((c) => `${c.name} ${c.system.levels}`).join(" / ") : ev.name;
		const changes = place(diary, name === undefined ? ev : { ...ev, name }, t++, () => foundry.utils.randomID());
		for (const [id, e] of Object.entries(changes)) { all[id] = e; if (e) diary[id] = e; else delete diary[id]; }
	}
	for (const [id, e] of Object.entries(all)) if (!e && !was[id]) delete all[id]; // entrou e saiu antes de gravar
	if (Object.keys(all).length) await actor.update(writes(all), { trpgDiary: false });
}

/** Hook preUpdateActor: guarda os números de antes. */
export function beforeUpdate(actor, changed, options) {
	if (actor.type !== "character" || options.trpgDiary === false) return;
	const s = changed.system ?? {};
	if (s.details?.xp || s.currency || s.attributes?.hp || changed.flags?.trpg?.plano !== undefined) options.trpgDiaryBefore = numbersOf(actor);
}
/** Hook updateActor. */
export function afterUpdate(actor, _changed, options, userId) {
	if (!options.trpgDiaryBefore || options.trpgDiary === false || !mine(userId)) return;
	const events = diff(options.trpgDiaryBefore, numbersOf(actor));
	noteDiary(actor, ...(options.trpgUndo ? events.map((e) => (e.k === "up" ? { k: "undo" } : e)) : events));
}

const tracked = (item, options, userId) => mine(userId) && options.trpgDiary !== false && GEAR.has(item.type) && item.system?.weaponType !== "natural" && !item.flags?.trpg?.plan && !item.flags?.trpg?.form;
const amount = (item) => Math.max(1, num(item.system?.quantity));
/** Hooks createItem, deleteItem, preUpdateItem e updateItem: o que entra e sai do inventário. */
export function itemCreated(item, options, userId) {
	if (tracked(item, options, userId)) noteDiary(item.parent, { k: "item", n: amount(item), name: item.name });
}
export function itemDeleted(item, options, userId) {
	if (tracked(item, options, userId)) noteDiary(item.parent, { k: "item", n: -amount(item), name: item.name, ...(item.type === "consumable" && !num(item.system?.quantity) ? { used: true } : {}) });
}
export function beforeItem(item, changed, options) {
	if (changed.system?.quantity !== undefined) (options.trpgQuantity ??= {})[item.id ?? item._id ?? item.name] = num(item.system.quantity);
}
export function itemUpdated(item, changed, options, userId) {
	const was = options.trpgQuantity?.[item.id ?? item._id ?? item.name];
	if (was === undefined || changed.system?.quantity === undefined || !tracked(item, options, userId)) return;
	const n = num(item.system.quantity) - was;
	if (!n || (n < 0 && item.system.consumableType === "ammo")) return; // flecha a flecha não é história
	noteDiary(item.parent, { k: "item", n, name: item.name, ...(n < 0 && item.type === "consumable" ? { used: true } : {}) });
}

/** Hook deleteCombat: cada personagem anota com quem lutou. */
export function combatEnded(combat, _options, userId) {
	if (!mine(userId) || !(combat.round > 0)) return;
	const list = [...combat.combatants];
	const name = foesOf(list);
	for (const actor of new Set(list.map((c) => c.actor).filter(Boolean))) noteDiary(actor, { k: "fight", n: combat.round, name });
}

/* ---- O que a pessoa faz na ficha ---- */

const MAX_TEXT = 2000;
export const writeNote = (actor, text, id = foundry.utils.randomID()) => { const t = String(text).trim().slice(0, MAX_TEXT); return t ? actor.update({ [`flags.trpg.diary.${id}`]: { t: Date.now(), k: "note", text: t } }, { trpgDiary: false }) : null; };
/** Texto vazio volta ao automático; nota vazia não grava. */
export const rewrite = (actor, id, text) => { const e = actor.flags?.trpg?.diary?.[id]; const t = String(text).trim().slice(0, MAX_TEXT); return !e || (e.k === "note" && !t) ? null : actor.update({ [`flags.trpg.diary.${id}.text`]: t === textOf({ ...e, text: "" }) ? "" : t }, { trpgDiary: false }); };
export const erase = (actor, id) => actor.update({ [`flags.trpg.diary.-=${id}`]: null }, { trpgDiary: false });
