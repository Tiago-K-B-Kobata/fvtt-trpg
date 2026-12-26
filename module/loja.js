/**
 * Loja da criação de personagem: catálogo (armas e armaduras da Forja, itens do livro), carrinho e troco.
 * Preços em TO. Puro; testado em trpg-preview/test/assistente.test.mjs.
 */
import { forgeItem, forgeItemData, needsEnergy } from "./forja.js";
import { ROUTES, fromPoison } from "./perigos.js";
import { itemFromRef, magicCatalog } from "./tesouro.js"; // os dois arquivos se usam: só chamar dentro de funções

const WEAPON_GROUPS = { simples: "Armas simples", marcial: "Armas marciais", exotica: "Armas exóticas", ninja: "Armas ninja", tecnologica: "Armas tecnológicas" };
const ITEM_GROUPS = { alquimicos: "Alquímicos", municao: "Munição", itens: "Itens gerais", vestimentas: "Vestimentas", animais: "Animais", veiculos: "Veículos", mercadorias: "Mercadorias" };
const ARMOR_GROUPS = { 1: "Armaduras leves", 2: "Armaduras médias", 3: "Armaduras pesadas" };
const short = (t, n = 110) => (t.length <= n ? t : `${t.slice(0, t.lastIndexOf(" ", n)).replace(/[,;:.]$/, "")}…`);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Dinheiro inicial em TO pelo nível de personagem (p. 129). */
export const startingMoney = (lib, level) => lib.gear.wealth[Math.max(1, Math.min(20, level)) - 1];

/** Tudo que dá para comprar: [{ id, name, group, price, weight, info, summary }]. */
export function shopCatalog(lib) {
	const weapons = lib.forge.armas.base.filter((b) => !b.monstruosa).map((b) => ({
		id: `arma:${b.id}`, name: b.nome, group: WEAPON_GROUPS[b.categoria] ?? "Armas", price: b.preco, weight: b.peso,
		info: [b.dano && b.dano !== "0" ? b.dano : "", b.margem > 1 || b.multiplicador > 2 ? `${b.margem > 1 ? `${21 - b.margem}-20/` : ""}x${b.multiplicador}` : "", b.distancia ? `${b.distancia}m` : ""].filter(Boolean).join(" · "), summary: b.descricao,
	}));
	const armors = lib.forge.armaduras.base.filter((b) => !b.monstruosa).map((b) => ({
		id: `armadura:${b.id}`, name: b.nome, group: b.tipo === "escudo" ? "Escudos" : ARMOR_GROUPS[b.categoria] ?? "Armaduras", price: b.preco, weight: b.peso,
		info: [`CA +${b.ca}`, b.penalidade ? `penalidade ${b.penalidade}` : ""].filter(Boolean).join(" · "), summary: b.descricao,
	}));
	const gear = lib.gear.items.filter((i) => i.kind !== "service").map((i) => ({ id: `item:${i.id}`, name: i.name, group: ITEM_GROUPS[i.group] ?? "Outros", price: i.price, weight: i.weight ?? 0, info: i.attack?.formula ?? (i.heal ? `cura ${i.heal}` : ""), summary: i.summary }));
	const poisons = (lib.hazards?.poisons ?? []).map((p) => ({ id: `veneno:${p.id}`, name: p.name, group: "Venenos", price: p.price, weight: 0, info: `CD ${p.dc}`, summary: `${ROUTES[p.route]}. ${p.summary}` }));
	const magic = lib.treasure ? magicCatalog(lib).filter((x) => x.price > 0 && !x.artifact).map((x) => ({ ...x, weight: 0, info: short(x.summary) })) : [];
	return [...weapons, ...armors, ...gear, ...poisons, ...magic];
}

const cents = (v) => Math.round(v * 100);

/** Código de carrinho de um item montado na Forja (a montagem vai dentro dele). */
export const forgedId = ({ kind, baseId, materialId = "", bonus = 0, aprimoramentos = [], poderes = [], energia = "" }) => `forja:${JSON.stringify({ kind, baseId, materialId, bonus, aprimoramentos: [...aprimoramentos].sort(), poderes: [...poderes].sort(), ...(energia && needsEnergy({ poderes }) ? { energia } : {}) })}`;

const forgedSel = (id) => { try { return JSON.parse(id.slice(6)); } catch { return null; } };
/** Nome da montagem: "Espada Longa obra-prima" quando é só isso; mágicas já são sempre obra-prima. */
const forgedName = (r, sel) => (sel.aprimoramentos.includes("obraPrima") && !r.magic ? `${r.nome} obra-prima` : r.nome);

/** O que um código do carrinho compra: { id, name, group, price, info, summary }, ou null se não existe ou a Forja recusa. */
export function cartEntry(id, catalog, lib) {
	if (!id.startsWith("forja:")) return catalog.find((x) => x.id === id) ?? null;
	const sel = forgedSel(id);
	const r = sel && forgeItem(lib.forge, sel);
	if (!r?.ok) return null;
	return { id, name: forgedName(r, sel), group: "Forja", price: r.price, weight: r.base.peso, info: r.priceParts.slice(1).map((p) => p.label).join(" · "), summary: r.base.descricao };
}

/** Gasto e troco do carrinho ({ id: quantidade }). */
export function cartTotal(cart, catalog, money, lib) {
	const spent = Object.entries(cart).reduce((s, [id, n]) => s + cents(cartEntry(id, catalog, lib)?.price ?? 0) * n, 0);
	return { spent: spent / 100, left: (cents(money) - spent) / 100, over: spent > cents(money) };
}

/** Itens da ficha a partir do carrinho. O kit de aventureiro vira os itens de dentro dele. */
export function cartItems(cart, catalog, lib) {
	const gear = {};
	const out = [];
	const add = (id, n) => {
		const item = lib.gear.items.find((x) => x.id === id);
		if (!item) return;
		if (item.contains) for (const inner of item.contains) add(inner, n);
		else gear[id] = (gear[id] ?? 0) + n;
	};
	for (const [id, n] of Object.entries(cart)) {
		const entry = n > 0 ? cartEntry(id, catalog, lib) : null;
		if (!entry) continue;
		if (id.startsWith("forja:")) {
			const sel = forgedSel(id);
			const data = forgeItemData({ ...forgeItem(lib.forge, sel), nome: entry.name, sel });
			data.system.quantity = n;
			data.system.equipped = false;
			out.push(data);
			continue;
		}
		const [kind, key] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
		if (entry.ref) {
			const data = itemFromRef(entry.ref, lib);
			data.system.quantity = n;
			if (data.system.equipped !== undefined) data.system.equipped = false;
			out.push(data);
		}
		else if (kind === "item") add(key, n);
		else if (kind === "veneno") out.push(poisonItem(lib.hazards.poisons.find((p) => p.id === key), n));
		else {
			const data = forgeItemData({ ...forgeItem(lib.forge, { kind, baseId: key }), sel: null });
			data.system.quantity = n;
			data.system.equipped = false;
			data.system.description.value = `<p>${esc((kind === "arma" ? lib.forge.armas : lib.forge.armaduras).base.find((b) => b.id === key)?.descricao)}</p>`;
			delete data.flags.trpg.forged;
			out.push(data);
		}
	}
	for (const [id, n] of Object.entries(gear)) out.push(gearItem(lib.gear.items.find((x) => x.id === id), n, lib.gear));
	return out;
}

/** Um item geral do livro no formato da ficha. */
export function gearItem(i, quantity = 1, book = {}) {
	const type = { consumable: "consumable", backpack: "backpack", equipment: "equipment" }[i.kind] ?? "loot";
	const each = i.ammo ?? 1;
	const system = {
		description: { value: `<p>${esc(i.summary)}</p>`, chat: "", unidentified: "" }, source: `${book.bookName ?? "Módulo Básico"} ${i.page}`,
		quantity: quantity * each, weight: (i.weight ?? 0) / each, price: i.price / each,
	};
	if (type === "consumable") {
		system.consumableType = i.ammo ? "ammo" : i.heal ? "potion" : "trinket";
		if (i.attack) Object.assign(system, { actionType: "rwak", damage: { parts: [[i.attack.formula, i.attack.type]], versatile: "" }, range: { value: i.attack.range, long: null, units: "m" }, activation: { type: "action", cost: 1, condition: "" } });
		if (i.heal) Object.assign(system, { actionType: "heal", damage: { parts: [[i.heal, "healing"]], versatile: "" }, activation: { type: "full", cost: 1, condition: "" } });
	}
	if (type === "equipment") system.armor = { type: "clothing", value: 0, dex: null };
	return { name: i.name, type, img: { consumable: "icons/svg/item-bag.svg", backpack: "icons/svg/item-bag.svg", equipment: "icons/svg/statue.svg" }[type] ?? "icons/svg/item-bag.svg", system, flags: { trpg: { livro: { id: i.id, book: book.book ?? "basico" } } } };
}

/** Frasco de veneno: o cartão passa na arma, arremessa ou dá a alguém (module/perigos.js). */
export const poisonItem = (p, quantity = 1, bookName = "Módulo Básico") => ({
	name: p.name, type: "consumable", img: "icons/svg/poison.svg",
	system: { description: { value: `<p>${esc(`${ROUTES[p.route]}, Fortitude CD ${p.dc}: ${p.summary}`)}</p>`, chat: "", unidentified: "" }, source: `${bookName} ${p.page}`, quantity, weight: 0, price: p.price, consumableType: "poison", activation: { type: "action", cost: 1, condition: "" } },
	flags: { trpg: { livro: { id: p.id, book: "basico" }, poison: fromPoison(p) } },
});

/** Troco nas moedas da ficha (TO, TP e T$). */
export function moneyFields(left) {
	const c = Math.max(0, cents(left));
	return { "system.currency.gp": Math.floor(c / 100), "system.currency.sp": Math.floor((c % 100) / 10), "system.currency.cp": c % 10 };
}
