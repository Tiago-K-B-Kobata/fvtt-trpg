/**
 * Criaturas dos livros (data/livros/*-criaturas.json) em fichas de NPC. Os números ficam iguais aos do livro: a ficha
 * calcula o que sabe e a diferença entra como bônus, então condições, níveis negativos e magias continuam valendo.
 * Testado em trpg-preview/test/criaturas.test.mjs.
 */
import { sightFor } from "./mapa.js";
import { acervoIcon, acervoItemData } from "./acervo.js";
import { energyIn } from "./combat-rules.js";
import { cartItems, shopCatalog } from "./loja.js";
import { attackOf, damageOf } from "./roll20.js";

const num = (n) => Number(n) || 0;
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);
export const ABILITY = { for: "str", des: "dex", con: "con", int: "int", sab: "wis", car: "cha" };
const ACT = { action: "action", free: "free", full: "full", move: "bonus" };
const NO_BODY = "atordoamento, dano de habilidade, dano não letal, doença, encantamento, fadiga, paralisia, necromancia, sono e veneno";
export const TYPE_ICON = { animal: "icons/creatures/mammals/wolf-howl-moon-forest-blue.webp", construto: "icons/creatures/magical/construct-golem-stone-blue.webp", espirito: "icons/creatures/magical/spirit-undead-ghost-blue.webp", humanoid: "icons/creatures/magical/humanoid-giant-forest-blue.webp", monstro: "icons/creatures/reptiles/dragon-horned-blue.webp", mortoVivo: "icons/creatures/unholy/demon-hairy-winged-pink.webp" };
export const TREASURE = { nenhum: "Nenhum", metade: "Metade", padrao: "Padrão", dobro: "Dobro", triplo: "Triplo" };

/** "mordida +9 e 2 garras +8": texto dos ataques de uma vez só, para o cartão e a janela. */
export function attackText(a) {
	const dmg = [a.dice ? `${a.dice}${a.flat ? signed(a.flat) : ""}` : "", ...(a.extra ?? []).map(([f]) => f)].filter(Boolean).join(" + ");
	const crit = [a.threshold ? `${a.threshold}–20` : "", a.mult ? `×${a.mult}` : ""].filter(Boolean).join("/");
	return `${a.count ? `${a.count}× ` : ""}${a.name} ${signed(a.bonus)}${a.touch ? " (toque)" : ""}${dmg || crit ? `, ${[dmg, crit].filter(Boolean).join(", ")}` : ""}${a.hazard ? ` e ${a.hazard.name}` : ""}`;
}

const text = (t) => `<p>${esc(t)}</p>`;
/** Uma arma (natural ou da Forja) com o dado do livro; os bônus entram depois, na conferência. */
function attackItem(a, c, lib, shop) {
	const base = a.weapon ? cartItems({ [`arma:${a.weapon}`]: 1 }, shop, lib)[0] : { type: "weapon", img: a.name.startsWith("Mordida") || a.name.startsWith("Bicada") ? "icons/creatures/abilities/mouth-teeth-human.webp" : "icons/creatures/claws/claw-talons-glowing-orange.webp", system: { weaponType: "natural", weight: 0, price: 0 }, flags: {} };
	const type = a.type ?? base.system.damage?.parts?.[0]?.[1] ?? "";
	const ranged = Boolean(a.ranged);
	const all = c.attacks.filter((x) => x.multi === a.multi);
	const spare = a.multi && c.attacks.some((x) => !x.multi && x.weapon && x.weapon === a.weapon); // a mesma arma outra vez: sem peso nem preço em dobro
	return {
		...base, name: `${a.name}${a.count ? ` ×${a.count}` : ""}${a.multi ? " (múltiplo)" : ""}`,
		system: {
			...base.system, quantity: 1, equipped: true, proficient: true, attackBonus: 0, actionType: ranged ? "rwak" : "mwak", ...(spare ? { weight: 0, price: 0 } : {}),
			description: { value: a.multi && all.length > 1 ? text(`Ataque múltiplo: ${all.map(attackText).join(" e ")}.`) : "", chat: "", unidentified: "" },
			damage: { parts: [...(a.dice || a.flat ? [[a.dice || String(a.flat), type]] : []), ...(a.extra ?? [])], versatile: "" }, critical: { threshold: a.threshold ?? 20, multiplier: a.mult ?? 2 },
			activation: { type: a.multi ? "full" : "action", cost: 1, condition: "" },
		},
		flags: { trpg: { ...(base.flags?.trpg ?? {}), monster: true, ...(a.touch ? { touch: true } : {}), ...(a.hazard ? { hazard: a.hazard } : {}), ...(a.buff ? { buff: a.buff } : {}), ...(a.hit ? { hitNote: a.hit } : {}), ...(a.fx ? { fx: a.fx } : {}), ...(a.magic ? { magic: { kind: "arma", bonus: a.magic } } : {}) } },
	};
}
function specialItem(s) {
	const uses = s.uses ? { value: s.uses, max: String(s.uses), per: "day" } : { value: 0, max: 0, per: null };
	const usable = s.act || s.damage || s.save || s.hazard || s.buff || s.uses;
	return {
		name: s.name, type: "feat", img: s.kind ? "icons/svg/book.svg" : "icons/svg/aura.svg",
		system: {
			description: { value: text(s.text), chat: "", unidentified: "" }, activation: { type: usable ? ACT[s.act] ?? "special" : "", cost: usable ? 1 : 0, condition: "" }, uses,
			actionType: s.save ? "save" : s.damage ? "other" : "", damage: { parts: s.damage ?? [], versatile: "" }, save: { ability: s.save?.ability ?? "", dc: s.save?.dc ?? null, scaling: "flat" },
			...(s.area ? { target: { value: s.area.value, width: null, units: "m", type: s.area.type } } : {}),
		},
		flags: { trpg: { addHalfLevel: false, ...(s.magic ? { magicAbility: true } : {}), ...(s.onSave ? { saveEffect: s.onSave } : {}), ...(s.recharge ? { recharge: s.recharge } : {}), ...Object.fromEntries(["hazard", "buff", "dot", "fx", "summon"].filter((k) => s[k]).map((k) => [k, structuredClone(s[k])])) } },
	};
}
function spellItems(sp, lib) {
	const byId = new Map(lib.spells.map((s) => [s.id, s]));
	const make = (id, free, copies = 1) => {
		const s = byId.get(id);
		const d = acervoItemData(s, { prefer: sp.kind, img: acervoIcon(s) });
		const dc = sp.dcs?.[id] ?? (sp.dc ? sp.dc + num(d.system.level) : null);
		if (dc && d.system.save.ability) d.system.save = { ...d.system.save, dc, scaling: "flat" };
		if (free) d.flags.trpg.atWill = true;
		else if (sp.prepared) d.system.preparation = { ...d.system.preparation, mode: "prepared", prepared: true, count: copies };
		return d;
	};
	const count = new Map();
	for (const id of sp.list) count.set(id, (count.get(id) ?? 0) + 1);
	return [...[...count].map(([id, n]) => make(id, false, n)), ...(sp.free ?? []).map((id) => make(id, true))];
}
/** "arco curto, 20 flechas, couro batido" em itens da ficha; o que já é ataque não repete. */
function gearItems(c, lib, shop) {
	const own = new Set(c.attacks.map((a) => a.weapon).filter(Boolean));
	const out = [];
	for (const part of c.gear.split(/,\s*/).filter(Boolean)) {
		const [, n, raw] = part.match(/^(\d+)?\s*(.*)$/);
		const name = plain(raw).replace(/ de mitral| obra-prima|:.*$/g, "");
		const found = shop.find((x) => /^(arma|armadura):/.test(x.id) && [name, `armadura de ${name}`].includes(plain(x.name)));
		if (found?.id.startsWith("arma:") && own.has(found.id.slice(5))) continue;
		if (c.attacks.some((a) => plain(a.name) === name)) continue;
		if (found) { const [d] = cartItems({ [found.id]: 1 }, shop, lib); if (d.type === "equipment") Object.assign(d.system, { equipped: true, proficient: true }); out.push(d); continue; }
		const ammo = n && lib.gear.items.find((i) => i.ammo && plain(i.name).startsWith(name.slice(0, 5)));
		if (ammo) { const [d] = cartItems({ [`item:${ammo.id}`]: 1 }, shop, lib); d.system.quantity = num(n); out.push(d); continue; }
		out.push({ name: raw, type: "loot", img: "icons/svg/item-bag.svg", system: { quantity: num(n) || 1 } });
	}
	return out;
}

/**
 * Dados do ator, com os números do livro.
 * @param {object} c  criatura do livro  @param {{draft:(data)=>Actor}} o  draft calcula a ficha sem gravar
 */
export function creatureData(c, lib, { draft, bookName = "Módulo Básico", sizes = {} } = {}) {
	const shop = lib.creatureShop ??= shopCatalog(lib);
	const attacks = c.attacks.map((a) => attackItem(a, c, lib, shop));
	const noCon = ["construto", "mortoVivo"].includes(c.type);
	const immune = [...String(c.immune ?? "").split(/,\s*| e /), ...(noCon ? [NO_BODY] : [])].filter(Boolean);
	const items = [...attacks, ...c.specials.map(specialItem), ...(c.feats ? [specialItem({ name: "Talentos", text: c.feats })] : []), ...(c.spells ? spellItems(c.spells, lib) : []), ...gearItems(c, lib, shop), ...structuredClone(c.extra ?? [])]; // extra: habilidades, talentos e magias dos níveis de classe
	const img = TYPE_ICON[c.type];
	const side = sizes[c.size] ?? 1;
	const dark = /visão no escuro/.test(c.senses) ? 18 : 0;
	const flags = { creature: { id: c.id, book: c.book ?? "basico" }, treasure: c.treasure, ...(c.rd ? { rd: c.rd } : {}), ...(c.re ? { re: c.re } : {}), ...(c.fastHeal ? { fastHeal: c.fastHeal } : {}), ...(c.reach ? { reach: c.reach } : {}), ...(c.classed ? { npc: { classed: true } } : {}) };
	if (c.rm) items.push(specialItem({ name: "Resistência a magia", text: `+${c.rm} em testes de resistência contra magias.`, fx: [{ target: "rm", value: c.rm }] }));
	const data = {
		name: c.name, type: "npc", img, items, flags: { trpg: flags },
		prototypeToken: { name: c.name, width: side, height: side, disposition: -1, texture: { src: img }, sight: { ...sightFor({ darkvision: dark }), enabled: false } },
		...(c.incorporeal ? { effects: [{ name: "Incorpóreo", img: "icons/svg/mystery-man.svg", statuses: ["incorporeo"] }] } : {}),
		system: {
			abilities: Object.fromEntries(Object.entries(ABILITY).map(([k, id]) => [id, { value: c.abilities[k] ?? 10 }])),
			attributes: {
				hp: { value: c.hp, max: c.hp }, mp: { value: c.spells?.pm ?? 0, max: c.spells?.pm ?? 0 }, bab: { total: Math.floor(c.level * 0.75) }, ac: { calc: "default" }, movement: { ...c.speed, units: "m" },
				senses: { darkvision: dark, blindsight: num(c.senses.match(/às cegas (\d+)/)?.[1]), units: "m", special: c.senses.split(", ").filter((s) => !/^visão no escuro$|às cegas \d+ ?m$/.test(s)).join(", ") },
				spellcasting: c.castKey ?? (c.spells?.kind === "divina" ? "wis" : "cha"),
			},
			details: { type: { value: c.type, subtype: c.group ?? "" }, level: c.level, cr: c.cr, alignment: c.align, source: `${bookName} p. ${c.page}` },
			traits: { size: c.size, di: { value: [], custom: immune.filter(energyIn).join(", ") }, ci: { value: [], custom: immune.filter((x) => !energyIn(x)).join(", ") }, dv: { value: [], custom: c.weak ?? "" } },
			skills: Object.fromEntries(Object.keys(c.skills).map((id) => [id, { value: 1 }])),
		},
	};
	if (!draft) return data;

	// Diferença entre a conta da ficha e o livro
	let a = draft(data);
	const live = () => [...a.items];
	const first = c.attacks.findIndex((x) => !x.ranged);
	if (first >= 0) { data.system.attributes.bab.total += c.attacks[first].bonus - attackOf(live()[first]); a = draft(data); }
	const y = a.system;
	const pin = (key, want, got) => { if (want !== got) flags[key] = { "skill-bonus": signed(want - got).replace("−", "-") }; };
	for (const k of ["fortitude", "reflex", "will"]) pin(k, c.saves[k], y.saves[k].save);
	for (const [k, v] of Object.entries({ ...c.skills, init: c.init, prc: c.perception })) pin(k, v, y.skills[k].total);
	if (c.extra?.length) for (const [k, want] of [["hp", c.hp], ["mp", c.spells?.pm ?? 0]]) data.system.attributes[k].max -= y.attributes[k].max - want; // talento que soma PV ou PM já está no total
	const ac = c.ac - y.attributes.ac.value;
	c.attacks.forEach((x, i) => {
		const item = live()[i];
		attacks[i].system.attackBonus = x.bonus - attackOf(item);
		if (x.dice) { const d = x.flat - damageOf(item); if (d) attacks[i].system.damage.parts[0][0] += d > 0 ? ` + ${d}` : ` - ${-d}`; }
	});
	if (ac) items.push({ ...specialItem({ name: ac > 0 ? "Armadura natural" : "Ajuste da CA", text: `${signed(ac)} na classe de armadura, para dar a CA ${c.ac} do livro.`, fx: [{ target: "ac", value: ac }] }), img: "icons/svg/shield.svg" });
	return data;
}

/* ---- Busca ---- */

/** @param {{q?:string, type?:string, min?:number, max?:number}} f */
export function findCreatures(list, { q = "", type = "", min = 0, max = 99 } = {}) {
	const words = plain(q).split(/\s+/).filter(Boolean);
	return list.filter((c) => !c.hidden && (!type || c.type === type) && c.cr >= num(min) && c.cr <= (max === "" ? 99 : num(max)) && words.every((w) => plain(`${c.name} ${c.group}`).includes(w))).sort((a, b) => a.cr - b.cr || a.name.localeCompare(b.name));
}
