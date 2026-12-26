/**
 * Tesouro e itens mágicos (Módulo Básico, p. 246–273): sorteio nas tabelas, itens prontos no formato da ficha, item não
 * identificado e conta das moedas. Funções puras; a mesa fica em module/bau.js, o uso dos poderes em module/poderes.js.
 *
 * Entrada do tesouro: { kind: "moeda", coin, amount } | { kind: "valor", what: "gema"|"arte", name, value, qty }
 *                     | { kind: "item", ref, qty, size? }
 * ref: o que gera o item: { src: "forja", sel } | { src: "item", id } (loja) | { src: "veneno", id } | { src: "municao", id, bonus, poderes }
 *      | { src: "pronto", id } | { src: "pocao"|"pergaminho"|"varinha", spell, level, price, list?, oil? }
 */
import { ENERGY, forgeItem, forgeItemData, materialBlock, armorCategoryKey } from "./forja.js";
import { gearItem, poisonItem, shopCatalog } from "./loja.js";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const num = (n) => Number(n) || 0;
export const COINS = { pp: ["TL", 1000], gp: ["TO", 100], sp: ["TP", 10], cp: ["T$", 1] }; // valor em T$ (p. 128)
export { ENERGY };
export const SIZES = { min: "Mínima", dim: "Diminuta", tiny: "Miúda", sm: "Pequena", med: "", lg: "Grande", huge: "Enorme", grg: "Descomunal", col: "Colossal" };
const SIZE_STEP = Object.keys(SIZES); // o Médio é o 4, como na tabela de dano por tamanho
export const KINDS = { nenhum: "Nenhum", metade: "Metade", padrao: "Padrão", dobro: "Dobro", triplo: "Triplo" };
const TIMES = { padrao: 1, dobro: 2, triplo: 3 };

/** Linha da tabela para um ND: fração usa a do 1º nível; acima de 20, a do 20º. */
export const treasureLevel = (nd) => Math.min(20, Math.max(1, Math.floor(/\//.test(String(nd)) ? 1 : num(nd)) || 1));

const pick = (rows, n) => rows.find(([to]) => n <= to)?.[1] ?? null;
const roll = (formula, die) => { const [n, f] = String(formula).split("d").map(Number); if (!f) return n; let s = 0; for (let i = 0; i < n; i++) s += die(f); return s; };
const nameOf = (list, id) => list.find((x) => x.id === id);

function jewel(what, lib, die) {
	const v = pick(what === "gema" ? lib.treasure.gems : lib.treasure.art, die(100));
	return { kind: "valor", what, name: v.names[die(v.names.length) - 1], value: roll(v.dice, die) * v.mult, qty: 1 };
}

/** 30% Pequeno, 60% Médio, 10% outro, à escolha do mestre (sai Grande, e a tela deixa trocar). */
const sizeRoll = (die) => { const n = die(100); return n <= 30 ? "sm" : n <= 90 ? "med" : "lg"; };

const shield = (lib, id) => nameOf(lib.forge.armaduras.base, id)?.tipo === "escudo";
/** Rola a arma ou armadura comum da tabela. Munição volta como { ammo }. */
function baseRoll(kind, lib, die) {
	const T = lib.treasure;
	if (kind === "armadura") return { baseId: pick(T.armors, die(100)) };
	const id = pick(T.weapons, die(100));
	return id === "municao" ? { ammo: pick(T.ammo, die(100)) } : { baseId: id };
}

function plainGear(want, lib, die) {
	if (want.kind === "diverso") return { kind: "item", ref: { src: "item", id: pick(lib.treasure.diverse, die(100)) }, qty: 1 };
	const b = baseRoll(want.kind, lib, die);
	if (b.ammo) return { kind: "item", ref: { src: "municao", id: b.ammo, bonus: 0, poderes: [], ...(want.quality === "obraPrima" ? { obraPrima: true } : {}) }, qty: 50 };
	const sel = { kind: want.kind, baseId: b.baseId, bonus: 0, poderes: [], aprimoramentos: want.quality === "obraPrima" ? ["obraPrima"] : [] };
	if (want.quality === "material") {
		const F = want.kind === "arma" ? lib.forge.armas : lib.forge.armaduras;
		const base = nameOf(F.base, b.baseId);
		// Material que não existe para esta peça (aço-rubi em escudo leve): rola de novo
		for (let i = 0; i < 12 && !sel.materialId; i++) {
			const id = pick(lib.treasure.materials, die(100));
			const mat = nameOf(F.materiais, id) ?? (id === "madeiraTollon" ? nameOf(F.materiais, "madeiraDeTollon") : null);
			if (mat && !materialBlock(base, mat, want.kind === "armadura" ? armorCategoryKey(base) : null)) sel.materialId = mat.id;
		}
	}
	return { kind: "item", ref: { src: "forja", sel }, qty: 1, size: sizeRoll(die) };
}

const ANTI = ["animal", "construto", "espirito", "humanoide", "monstro", "morto-vivo"];
const ENERGIES = ["acid", "lightning", "fire", "cold", "thunder", "necrotic"];

/** Arma, armadura ou escudo mágico: bônus, poderes ("role de novo") ou um item específico. */
function magicGear(kind, power, lib, die) {
	const M = lib.treasure.magic;
	const F = kind === "arma" ? lib.forge.armas : lib.forge.armaduras;
	const b = baseRoll(kind, lib, die);
	const base = nameOf(F.base, b.baseId);
	const isShield = shield(lib, b.baseId);
	const ranged = b.ammo || (base?.aDistancia && !base?.corpoACorpo);
	const powers = kind === "armadura" ? (isShield ? M.shieldPowers : M.armorPowers) : ranged ? M.rangedPowers : M.meleePowers;
	const sel = { kind, baseId: b.baseId, bonus: 0, poderes: [], aprimoramentos: [] };
	const cost = (id) => nameOf(F.poderes, id)?.bonus ?? 1;
	let spent = 0;
	for (let i = 0; i < 60; i++) {
		const got = pick(M.bonus[power], die(100));
		if (got === "especifico") {
			if (sel.poderes.length) continue; // já tem poder: precisa de um bônus
			return { kind: "item", ref: { src: "pronto", id: pick((kind === "arma" ? M.specificWeapons : isShield ? M.specificShields : M.specificArmors)[power], die(100)) }, qty: 1 };
		}
		if (got === "poder") {
			let id = pick(powers[power], die(100));
			if (id === "anticriatura") id = `anticriatura-${ANTI[die(6) - 1]}`;
			if (id === "retorno" && (b.ammo || !base.arremesso)) continue; // só arma de arremesso volta (p. 254)
			if (sel.poderes.some((p) => p === id) || spent + cost(id) > 9) continue; // repetido, ou passaria de +10 no total
			if (/^resistenciaAEnergia/.test(id)) { if (sel.energia) continue; sel.energia = ENERGIES[die(6) - 1]; }
			sel.poderes.push(id);
			spent += cost(id);
			continue;
		}
		sel.bonus = Math.min(got, 10 - spent);
		break;
	}
	sel.bonus ||= 1;
	if (b.ammo) return { kind: "item", ref: { src: "municao", id: b.ammo, bonus: sel.bonus, poderes: sel.poderes }, qty: 50 };
	return { kind: "item", ref: { src: "forja", sel }, qty: 1, size: sizeRoll(die) };
}

/** Um item mágico menor, médio ou maior; `type` pula o sorteio do tipo. */
export function magicEntry(power, lib, die, type = null) {
	const M = lib.treasure.magic;
	const kind = type ?? pick(M.type[power], die(100));
	if (kind === "arma" || kind === "armadura") return magicGear(kind, power, lib, die);
	const one = (ref) => ({ kind: "item", ref, qty: 1 });
	if (kind === "pocao" || kind === "varinha") return one({ src: kind, ...pick((kind === "pocao" ? M.potions : M.wands)[power], die(100)) });
	if (kind === "pergaminho") { const l = pick(M.scrollLevel[power], die(100)); return one({ src: kind, ...pick(M.scrolls[`${l.list}${l.level}`], die(100)) }); }
	const id = pick((kind === "cajado" ? M.staves : M.accessories)[power], die(100));
	return one({ src: "pronto", id: Array.isArray(id) ? id[die(id.length) - 1] : id });
}

/** Junta moedas iguais e itens iguais, na ordem em que apareceram. */
export function mergeEntries(list) {
	const out = [];
	for (const e of list) {
		const same = out.find((o) => o.kind === e.kind && (e.kind === "moeda" ? o.coin === e.coin : e.kind === "valor" ? o.name === e.name && o.value === e.value : o.size === e.size && !o.known === !e.known && JSON.stringify(o.ref) === JSON.stringify(e.ref)));
		if (!same) out.push({ ...e });
		else if (e.kind === "moeda") same.amount += e.amount;
		else same.qty += e.qty;
	}
	const rank = (e) => (e.kind === "moeda" ? Object.keys(COINS).indexOf(e.coin) : e.kind === "valor" ? 10 : isMagicRef(e) ? 12 : 11);
	return out.sort((a, b) => rank(a) - rank(b));
}
/** Item mágico numa linha do sorteio? */
export const isMagicRef = (e) => e.kind === "item" && (["pronto", "pocao", "pergaminho", "varinha"].includes(e.ref.src) || (e.ref.src === "municao" && num(e.ref.bonus) > 0) || (e.ref.src === "forja" && (num(e.ref.sel.bonus) > 0 || e.ref.sel.poderes?.length > 0)));

/**
 * Sorteia o tesouro: uma vez por criatura, uma rolagem de riquezas e outra de equipamento (p. 246).
 * Metade: moedas e quantidades pela metade; um item só tem 50% de chance de existir. Dobro e triplo multiplicam o que sair.
 * @param {{nd, count:number, kind:string}[]} rows  @param {(sides:number)=>number} die
 */
const MANY = 99; // o mesmo limite do campo; número colado não trava a mesa
export function rollTreasure(rows, lib, die) {
	const out = [];
	for (const r of rows) {
		if (!KINDS[r.kind] || r.kind === "nenhum") continue;
		const half = r.kind === "metade";
		const times = TIMES[r.kind] ?? 1;
		const T = lib.treasure.levels[treasureLevel(r.nd) - 1];
		for (let i = 0; i < Math.min(MANY, Math.max(1, Math.floor(num(r.count)))); i++) {
			const w = pick(T.wealth, die(100));
			if (w?.kind === "moeda") { const n = roll(w.dice, die) * w.mult; out.push({ kind: "moeda", coin: w.coin, amount: half ? Math.max(1, Math.floor(n / 2)) : n * times }); }
			else if (w) {
				let n = roll(w.dice, die);
				n = half ? (n > 1 ? Math.floor(n / 2) : die(2) === 1 ? 1 : 0) : n * times;
				for (let k = 0; k < n; k++) out.push({ ...jewel(w.kind, lib, die), from: { what: w.kind } });
			}
			const g = pick(T.gear, die(100));
			if (!g || (half && die(2) === 2)) continue;
			const e = g.kind === "magico" ? magicEntry(g.power, lib, die) : plainGear(g, lib, die);
			out.push({ ...e, qty: e.qty * times, from: { ...g, times } });
		}
	}
	return mergeEntries(out);
}

/** Troca uma linha por outra do mesmo tipo (`from` diz de que tabela ela veio). */
export function rerollEntry(e, lib, die) {
	const w = e.from;
	if (!w) return e;
	const n = w.what ? jewel(w.what, lib, die) : w.kind === "magico" ? magicEntry(w.power, lib, die) : plainGear(w, lib, die);
	return { ...n, qty: n.qty * (w.times ?? 1), from: w, ...(e.known === undefined ? {} : { known: e.known }) };
}

export const isMagic = (data) => Boolean(data?.flags?.trpg?.magic);

/* ---------------- Item da ficha ---------------- */

const spellOf = (lib, id) => (lib.spellById ??= new Map(lib.spells.map((s) => [s.id, s]))).get(id);
const SIDE = { pocao: ["Poção de", "potion", "icons/svg/tankard.svg"], pergaminho: ["Pergaminho de", "scroll", "icons/svg/book.svg"], varinha: ["Varinha de", "wand", "icons/svg/light.svg"] };
const PAGE = { pocao: 260, pergaminho: 261, varinha: 264 };

function spellItem(ref, lib) {
	const s = spellOf(lib, ref.spell);
	const [label, type, img] = SIDE[ref.src];
	const how = ref.src === "pocao" ? (ref.oil ? "Aplique na criatura ou no objeto (ação padrão)." : "Beba (ação padrão), ou dê a alguém inconsciente (ação completa).")
		: `Exige saber lançar a magia, ou Identificar Magia CD 25. ${ref.src === "varinha" ? "Cada uso gasta os PM da magia; sem PM, vira um pedaço de madeira." : "Some depois de lido."}`;
	const power = { id: s.id, name: s.name, spell: s.id, level: ref.level, ...(ref.list ? { list: ref.list } : {}) };
	return {
		name: `${ref.oil ? "Óleo de" : label} ${s.name}`, type: "consumable", img,
		system: { description: { value: `<p>${esc(s.summary ?? "")}</p><p>${how}</p>`, chat: "", unidentified: "" }, source: `Módulo Básico ${PAGE[ref.src]}`, quantity: 1, weight: 0, price: ref.price, consumableType: type, activation: { type: "action", cost: 1, condition: "" } },
		flags: { trpg: { magic: { kind: ref.src }, device: ref.src, powers: [power], ...(ref.src === "varinha" ? { pm: { value: 50, max: 50 } } : {}) } },
	};
}

const energyName = (sel) => (sel.energia ? ` (${ENERGY[sel.energia]})` : "");
/** Nome curto de arma ou armadura da Forja: "Espada Longa flamejante +1", "Couraça de mitral obra-prima". */
function forgedName(r, sel) {
	const powers = r.poderes.map((p) => p.nome.toLowerCase() + (/^resistenciaAEnergia/.test(p.id) ? energyName(sel) : ""));
	const op = sel.aprimoramentos?.includes("obraPrima") && !r.magic && !r.base.obraPrima ? " obra-prima" : "";
	return `${[r.base.nome, ...powers, r.material ? `de ${r.material.nome.toLowerCase()}` : ""].filter(Boolean).join(" ")}${r.bonus ? ` +${r.bonus}` : ""}${op}`;
}

function forgeRef(sel, lib) {
	const r = forgeItem(lib.forge, sel);
	const data = forgeItemData({ ...r, nome: forgedName(r, sel), sel });
	if (r.magic) data.flags.trpg.magic = { kind: sel.kind, bonus: r.bonusTotal };
	return data;
}

/** Peça de outro tamanho: o dado da arma muda pela tabela de dano por tamanho. */
function resize(data, size, lib) {
	if (!SIZES[size]) return data;
	const step = SIZE_STEP.indexOf(size);
	const part = data.type === "weapon" ? data.system.damage?.parts?.[0] : null;
	if (part) part[0] = String(part[0]).replace(/^\d*d?\d+/, (d) => lib.forge.armas.danoPorTamanho[d]?.[step] ?? d);
	const word = data.type === "weapon" || !/^(escudo|gibão|corselete|couro)/i.test(data.name) ? SIZES[size] : SIZES[size].replace(/a$/, "o");
	data.name += ` (${word})`;
	data.flags.trpg.size = size;
	return data;
}

const KIND_IMG = { acessorio: "icons/svg/aura.svg", cajado: "icons/svg/ice-aura.svg", artefato: "icons/svg/sun.svg" };
function readyItem(x, lib) {
	const text = `<p>${esc(x.summary)}</p>`;
	const magic = { kind: x.kind, ...(x.base?.bonus ? { bonus: x.base.bonus } : {}) };
	const flags = { livro: { id: x.id, book: x.book ?? "basico" }, magic, ...Object.fromEntries(["fx", "powers", "pm", "hitNote", "onCrit", "hazard", "beast", "req", "onDrop"].filter((k) => x[k]).map((k) => [k, structuredClone(x[k])])) };
	const common = { source: `${x.bookName ?? "Módulo Básico"} ${x.page ?? ""}`.trim(), price: x.price ?? 0 };
	if (x.kind === "municao") {
		const d = ammoItem({ id: x.gear, bonus: x.bonus, poderes: [] }, lib);
		return { ...d, name: x.name, system: { ...d.system, ...common, quantity: 1, description: { ...d.system.description, value: text } }, flags: { trpg: { ...flags, magic: { kind: "municao", bonus: x.bonus } } } };
	}
	if (x.base) {
		const d = forgeRef({ aprimoramentos: [], ...x.base }, lib);
		const o = x.over ?? {};
		Object.assign(d, { name: x.name, system: { ...d.system, ...common, description: { ...d.system.description, value: text } } });
		if (o.weight !== undefined) d.system.weight = o.weight;
		if (d.type === "equipment") {
			if (o.type) d.system.armor.type = o.type;
			if (o.dex !== undefined) d.system.armor.dex = o.dex;
			if (o.stealth !== undefined) d.system.stealth = o.stealth;
		} else {
			const [part] = d.system.damage.parts;
			if (o.die) part[0] = `${o.die} + ${x.base.bonus}`;
			if (o.type) part[1] = o.type;
			if (o.bonus) { d.system.attackBonus = o.bonus; part[0] = part[0].replace(/\+ \d+$/, `+ ${o.bonus}`); }
			if (o.threshold) d.system.critical = { threshold: o.threshold, multiplier: o.multiplier ?? 2 };
			const range = o.range ?? x.range;
			if (range) { d.system.range = { value: range, long: null, units: "m" }; d.system.properties.thr = true; }
		}
		if (d.flags.trpg.fx && flags.fx) flags.fx.unshift(...d.flags.trpg.fx);
		d.flags.trpg = { ...d.flags.trpg, ...flags, baseName: nameOf((x.base.kind === "arma" ? lib.forge.armas : lib.forge.armaduras).base, x.base.baseId).nome };
		return d;
	}
	const used = x.consumable || x.kind === "cajado";
	return {
		name: x.name, type: x.consumable ? "consumable" : "equipment", img: KIND_IMG[x.kind] ?? "icons/svg/aura.svg",
		system: {
			description: { value: text, chat: "", unidentified: "" }, ...common, quantity: 1, weight: x.weight ?? 0,
			...(x.consumable ? { consumableType: "trinket", activation: { type: "action", cost: 1, condition: "" } } : { armor: { type: "trinket", value: 0, dex: null }, ...(x.powers?.length ? { activation: { type: "action", cost: 1, condition: "" } } : {}) }),
		},
		flags: { trpg: { ...flags, ...(used ? { device: x.kind === "cajado" ? "cajado" : "uso" } : {}), ...(x.pm ? { pm: { value: x.pm, max: x.pm } } : {}) } },
	};
}

/** Munição mágica, em unidades. O bônus e os dados dos poderes entram no tiro. */
function ammoItem(ref, lib) {
	const gear = nameOf(lib.gear.items, ref.id);
	const d = gearItem(gear, 1, lib.gear);
	const powers = (ref.poderes ?? []).map((p) => nameOf(lib.forge.armas.poderes, p)).filter(Boolean);
	const total = num(ref.bonus) + powers.reduce((s, p) => s + p.bonus, 0);
	const TYPE = { congelante: "cold", explosaoCongelante: "cold", eletrica: "lightning", explosaoEletrica: "lightning", flamejante: "fire", explosaoFlamejante: "fire" };
	const unit = (gear.price / gear.ammo) + (total || ref.obraPrima ? (300 + num(lib.forge.precoBonus.arma[Math.min(10, total)])) / 50 : 0);
	d.name = `${gear.name.replace(/ \(\d+\)$/, "")}${powers.map((p) => ` ${p.nome.toLowerCase()}`).join("")}${ref.bonus ? ` +${ref.bonus}` : ref.obraPrima ? " obra-prima" : ""}`;
	Object.assign(d.system, { price: Math.round(unit * 100) / 100, quantity: 1 });
	if (ref.bonus || ref.obraPrima) d.system.attackBonus = ref.bonus || 1;
	if (total) {
		d.system.damage = { parts: [[String(ref.bonus), "piercing"], ...powers.filter((p) => p.dano).map((p) => [p.dano, TYPE[p.id] ?? "piercing"])], versatile: "" };
		d.system.description.value += powers.map((p) => `<p><strong>${esc(p.nome)}:</strong> ${esc(p.descricao)}</p>`).join("");
		d.flags.trpg = { ...d.flags.trpg, magic: { kind: "municao", bonus: total }, ammoPowers: [...(ref.poderes ?? [])] };
	}
	return d;
}

/** Dados do item (1 unidade; munição vem no tamanho da entrada). */
export function itemFromRef(ref, lib) {
	if (ref.src === "forja") return forgeRef(ref.sel, lib);
	if (ref.src === "item") return gearItem(nameOf(lib.gear.items, ref.id), 1, lib.gear);
	if (ref.src === "veneno") return poisonItem(nameOf(lib.hazards.poisons, ref.id));
	if (ref.src === "municao") return ammoItem(ref, lib);
	if (ref.src === "pronto") return readyItem(nameOf(lib.treasure.items, ref.id), lib);
	return spellItem(ref, lib);
}

/** Item pronto para a ficha, com a quantidade da entrada. Gema e obra de arte viram objeto de valor. */
export function entryItem(e, lib) {
	if (e.kind === "valor") return { name: e.name, type: "loot", img: e.what === "gema" ? "icons/svg/ruins.svg" : "icons/svg/statue.svg", system: { description: { value: `<p>${e.what === "gema" ? "Gema" : "Obra de arte"} de ${num(e.value).toLocaleString("pt-BR")} TO.</p>`, chat: "", unidentified: "" }, source: "Módulo Básico 248", quantity: e.qty, weight: 0, price: e.value }, flags: { trpg: { treasure: e.what } } };
	const d = e.size && e.size !== "med" ? resize(itemFromRef(e.ref, lib), e.size, lib) : itemFromRef(e.ref, lib);
	if (e.rename) d.name = e.rename;
	d.system.quantity = num(d.system.quantity || 1) * e.qty;
	return d;
}

export const entryName = (e, lib) => (e.kind === "moeda" ? COINS[e.coin][0] : e.kind === "valor" ? e.name : entryItem({ ...e, qty: 1 }, lib).name);
/** Valor em TO de toda a linha. */
export const entryValue = (e, lib) => (e.kind === "moeda" ? (e.amount * COINS[e.coin][1]) / 100 : e.kind === "valor" ? e.value * e.qty : Math.round(num(itemFromRef(e.ref, lib).system.price) * e.qty * 100) / 100);

/* ---------------- Não identificado ---------------- */

const VAGUE = { potion: "Poção (não identificada)", scroll: "Pergaminho (não identificado)", wand: "Varinha (não identificada)" };
const FEMALE = /^(espada|adaga|arma|azagaia|besta|foice|funda|katana|lan[çc]a|ma[çc]a|machadinha|manopla|marreta|picareta|pistola|rede|clava|cimitarra|alabarda|corrente|wakizashi|flecha|bala|muni|armadura|camisa|cota|coura[çc]a|loriga|meia|brunea|bainha|bola|bota|bra[çc]adeira|caveira|corda|ferradura|flauta|garrafa|gema|lanterna|luva|mochila|orbe|tiara|vassoura|esp)/i;
/** Primeiro nome de um acessório: "Anel", "Botas", "Manto". */
const vague = (name) => { const w = name.split(/[ (]/)[0]; const many = /s$/.test(w) && !/^periapto/i.test(w); return `${w} (não identificad${FEMALE.test(w) ? "a" : "o"}${many ? "s" : ""})`; };

/**
 * O que o jogador recebe enquanto ninguém identifica: a peça comum (obra-prima, porque toda mágica é) ou um objeto sem nome.
 * Nada do item verdadeiro vai junto: os dados da ficha chegam ao computador do jogador.
 */
export function disguise(data, lib, name = "") {
	const t = data.flags?.trpg ?? {};
	const sel = t.forged?.sel;
	const note = "<p>Parece ter algo de especial, mas ninguém sabe o quê. Identificação, Analisar Encantamento ou tentativa e erro revelam.</p>";
	const qty = num(data.system?.quantity) || 1;
	let d;
	if (sel?.baseId) {
		d = forgeItemData({ ...forgeItem(lib.forge, { kind: sel.kind, baseId: sel.baseId, aprimoramentos: ["obraPrima"] }), sel: null });
		const base = d.name;
		if (t.size) resize(d, t.size, lib);
		d.name = name || `${base} (não identificad${FEMALE.test(base) ? "a" : "o"})`;
		for (const k of ["forged", "fx"]) delete d.flags.trpg[k];
		d.system.description.value = note;
	} else if (t.magic?.kind === "municao") {
		const gear = nameOf(lib.gear.items, /virote/i.test(data.name) ? "virotes-10" : /bala/i.test(data.name) ? "balas-10" : /mosquete/i.test(data.name) ? "municao-de-mosquete-10" : "flechas-20");
		d = gearItem(gear, 1, lib.gear);
		d.name = name || `${gear.name.replace(/ \(\d+\)$/, "")} (não identificadas)`;
		d.system.description.value = note;
		d.flags = { trpg: {} };
	} else {
		d = { name: name || VAGUE[data.system?.consumableType] || vague(data.name), type: data.type, img: data.img, system: { description: { value: note, chat: "", unidentified: "" }, weight: num(data.system?.weight), ...(data.type === "equipment" ? { armor: { type: "trinket", value: 0, dex: null } } : { consumableType: data.system?.consumableType ?? "trinket" }) }, flags: { trpg: {} } };
	}
	d.system.source = "";
	d.system.price = 0;
	d.system.quantity = qty;
	return d;
}

/* ---------------- Moedas ---------------- */

const cents = (c) => Object.entries(COINS).reduce((s, [k, [, v]]) => s + num(c?.[k]) * v, 0);
/** Total em TO. */
export const coinTotal = (c) => cents(c) / 100;
export const addCoins = (a, b) => Object.fromEntries(Object.keys(COINS).map((k) => [k, num(a?.[k]) + num(b?.[k])]));
/** "2 TL, 35 TO e 4 TP" */
export function coinText(c) {
	const parts = Object.entries(COINS).filter(([k]) => num(c?.[k])).map(([k, [label]]) => `${num(c[k]).toLocaleString("pt-BR")} ${label}`);
	return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : parts[0] ?? "nenhuma moeda";
}
/** Partes iguais em TO, e o que sobra. */
export function splitCoins(c, n) {
	const total = cents(c);
	const each = n > 0 ? Math.floor(total / n) : 0;
	return { each: each / 100, left: (total - each * n) / 100 };
}
/** O monte depois de tirar `amount` TO; null se não tem tanto. Só troca moedas quando precisa. */
export function takeCoins(c, amount) {
	const want = Math.round(num(amount) * 100);
	let left = cents(c) - want;
	if (left < 0 || want < 0) return null;
	const out = { pp: num(c?.pp), gp: num(c?.gp), sp: num(c?.sp), cp: num(c?.cp) };
	let owe = want;
	for (const k of ["gp", "sp", "cp"]) { const n = Math.min(out[k], Math.floor(owe / COINS[k][1])); out[k] -= n; owe -= n * COINS[k][1]; }
	if (!owe) return out;
	const keep = { pp: 0, gp: 0, sp: 0, cp: 0 };
	for (const k of ["gp", "sp", "cp"]) { keep[k] = Math.floor(left / COINS[k][1]); left -= keep[k] * COINS[k][1]; }
	return keep;
}

/* ---------------- Catálogo (pôr à mão) ---------------- */

const READY_GROUP = { acessorio: "Acessórios", cajado: "Cajados", arma: "Armas mágicas", municao: "Armas mágicas", armadura: "Armaduras mágicas", artefato: "Artefatos" };
/** Tudo o que o mestre pode acrescentar: a loja mais os itens mágicos. [{ id, name, group, price, summary, ref, magic }] */
export function catalogOf(lib) {
	const shop = shopCatalog(lib).filter((x) => !x.magic).map((x) => {
		const [kind, key] = [x.id.slice(0, x.id.indexOf(":")), x.id.slice(x.id.indexOf(":") + 1)];
		const ref = kind === "item" ? { src: "item", id: key } : kind === "veneno" ? { src: "veneno", id: key } : { src: "forja", sel: { kind, baseId: key, bonus: 0, poderes: [], aprimoramentos: [] } };
		return { id: x.id, name: x.name, group: x.group, price: x.price, summary: x.summary, ref };
	});
	return [...shop, ...magicCatalog(lib)];
}
/** Só os mágicos prontos: específicos, acessórios, cajados, poções, pergaminhos e varinhas. */
export function magicCatalog(lib) {
	const M = lib.treasure.magic;
	const out = lib.treasure.items.filter((x) => !x.hidden && !lib.off?.has(x.book)).map((x) => ({ id: `pronto:${x.id}`, name: x.name, group: READY_GROUP[x.kind], price: x.price, summary: x.summary, ref: { src: "pronto", id: x.id }, magic: true, ...(x.kind === "artefato" ? { artifact: true } : {}) }));
	const seen = new Set();
	const spellRows = (src, group, rows) => {
		for (const row of rows) {
			const id = `${src}:${row.spell}:${row.list ?? ""}${row.level}`;
			if (seen.has(id)) continue;
			seen.add(id);
			const s = spellOf(lib, row.spell);
			const twice = row.list && s.lists?.arcana != null && s.lists?.divina != null ? ` (${row.list})` : "";
			out.push({ id, name: `${row.oil ? "Óleo de" : SIDE[src][0]} ${s.name}${twice}`, group, price: row.price, summary: s.summary ?? "", ref: { src, ...row }, magic: true });
		}
	};
	spellRows("pocao", "Poções", Object.values(M.potions).flatMap((l) => l.map((r) => r[1])));
	spellRows("pergaminho", "Pergaminhos", Object.values(M.scrolls).flatMap((l) => l.map((r) => r[1])));
	spellRows("varinha", "Varinhas", Object.values(M.wands).flatMap((l) => l.map((r) => r[1])));
	return out;
}
