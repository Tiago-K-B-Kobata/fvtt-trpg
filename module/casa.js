/**
 * Livro "Da casa": o que o mestre cria (talentos, raças, classes, prestígio, itens, criaturas) no mesmo formato dos livros,
 * guardado no ajuste do mundo houseBook. Entra nos assistentes, na loja, no tesouro e no Bestiário como o que é oficial.
 * Só regras puras; a janela fica em casa-ui.js. Testado em trpg-preview/test/casa.test.mjs.
 */
import { SKILL_NAMES, isKnownTarget } from "./livros.js";

export const KINDS = {
	feats: { one: "Talento", many: "Talentos", icon: "fa-star" }, races: { one: "Raça", many: "Raças", icon: "fa-people-group" },
	classes: { one: "Classe", many: "Classes", icon: "fa-shield-halved" }, prestige: { one: "Classe de prestígio", many: "Prestígio", icon: "fa-crown" },
	items: { one: "Item", many: "Itens", icon: "fa-gem" }, creatures: { one: "Criatura", many: "Criaturas", icon: "fa-dragon" },
};
export const BOOK = { book: "casa", bookName: "Da casa" };
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const slug = (s) => plain(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sem-nome";
const num = (n) => Number(String(n ?? "").replace(",", ".")) || 0;
export const emptyHouse = () => Object.fromEntries(Object.keys(KINDS).map((k) => [k, []]));
export const readHouse = (raw) => { const h = emptyHouse(); for (const k of Object.keys(h)) if (Array.isArray(raw?.[k])) h[k] = raw[k].filter((x) => x?.id && x.name).map((x) => tidy(k, x)); return h; };
/** Código seguro para ir em atributo do HTML e em caminho de flag. */
const safeId = (id) => String(id).replace(/[^\w*-]+/g, "-");
const walk = (v) => { if (Array.isArray(v)) return v.map(walk); if (!v || typeof v !== "object") return v; return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "id" && typeof x === "string" ? safeId(x) : walk(x)])); };
const LISTS = ["fx", "requires", "traits", "features", "attacks", "specials"];
const numbers = (o) => Object.fromEntries(Object.entries(o && typeof o === "object" && !Array.isArray(o) ? o : {}).map(([k, v]) => [k, num(v)]));
/** Completa o que falta, tira o que não serve e troca texto por número: campo vazio ou arquivo de fora nunca quebra a ficha. */
export function tidy(kind, raw) {
	const x = { ...structuredClone(BLANK[kind]), ...walk(structuredClone(raw)) };
	for (const k of LISTS) if (k in x) x[k] = (Array.isArray(x[k]) ? x[k] : []).filter((e) => e && typeof e === "object" && !Array.isArray(e));
	for (const f of [...(x.traits ?? []), ...(x.features ?? []), ...(x.specials ?? [])]) if ("fx" in f && !Array.isArray(f.fx)) f.fx = [];
	if (Array.isArray(x.hp)) x.hp = [num(x.hp[0]), num(x.hp[1])]; else if ("hp" in x) x.hp = kind === "creatures" ? num(x.hp) : [...BLANK[kind].hp];
	if (x.abilities) x.abilities = numbers(x.abilities);
	if (x.saves) x.saves = { ...BLANK.creatures.saves, ...numbers(x.saves) };
	if (kind === "creatures") { x.skills = Object.fromEntries(Object.entries(numbers(x.skills)).filter(([k]) => k in SKILL_NAMES)); for (const k of ["ac", "level", "init", "perception", "cr"]) x[k] = num(x[k]); x.senses = String(x.senses ?? ""); x.gear = String(x.gear ?? ""); }
	if (kind === "classes") x.skills = { count: num(x.skills?.count), list: (Array.isArray(x.skills?.list) ? x.skills.list : []).filter((k) => k in SKILL_NAMES || /^(con|ofi)\*$/.test(k)) };
	if (kind === "prestige") x.max = num(x.max) || 10;
	return x;
}

const BLANK = {
	feats: { type: "destino", summary: "", requires: [], fx: [] },
	races: { page: 0, size: "med", speed: 9, abilities: {}, traits: [], languages: ["Comum"], summary: "" },
	classes: { page: 0, hp: [16, 4], bab: "med", skills: { count: 4, list: ["prc", "init", "ath"] }, feats: ["Usar Armas Simples"], features: [] },
	prestige: { page: 0, prestige: true, max: 10, hp: [4, 4], bab: "med", requires: [], features: [] },
	items: { kind: "acessorio", price: 0, summary: "", fx: [] },
	creatures: { page: 0, group: "Da casa", cr: 1, crLabel: "1", type: "monstro", level: 1, size: "med", align: "Neutro", init: 0, perception: 0, senses: "", ac: 12, hp: 10, saves: { fortitude: 0, reflex: 0, will: 0 }, speed: { walk: 9 }, abilities: { for: 10, des: 10, con: 10, int: 10, sab: 10, car: 10 }, skills: {}, attacks: [], specials: [], gear: "", treasure: "padrao" },
};
/** Nome livre no livro da casa e nos outros: "casa-<nome>", "casa-<nome>-2"… */
export function freeId(house, name) {
	const used = new Set(Object.values(house).flat().map((x) => x.id));
	let id = `casa-${slug(name)}`;
	for (let n = 2; used.has(id); n++) id = `casa-${slug(name)}-${n}`;
	return id;
}
export const create = (house, kind, name) => ({ ...structuredClone(BLANK[kind]), id: freeId(house, name), name, open: false });
/** Cópia de algo do livro (ou da casa) para mudar. */
export function copyOf(house, kind, source) {
	const { book: _b, bookName: _n, ally: _a, ...rest } = structuredClone(source);
	const name = `${source.name} (da casa)`;
	return { ...rest, id: freeId(house, name), name, open: false, from: source.id };
}

/** Problemas que impedem usar: [texto]. Vazio = pode salvar. */
export function problemsOf(kind, x) {
	const out = [];
	if (!String(x.name ?? "").trim()) out.push("Dê um nome.");
	for (const e of [...(x.fx ?? []), ...(x.toggle?.fx ?? []), ...[...(x.traits ?? []), ...(x.features ?? []), ...(x.specials ?? [])].flatMap((f) => f.fx ?? [])]) {
		if (!isKnownTarget(e.target)) out.push("Um dos bônus está sem o que ele muda.");
		else if (e.value === "" || e.value === undefined || e.value === null) out.push("Um dos bônus está sem valor.");
	}
	if (kind === "classes" || kind === "prestige") {
		if (!(num(x.hp?.[0]) > 0) || !(num(x.hp?.[1]) > 0)) out.push("Diga quantos PV a classe dá.");
		const top = kind === "prestige" ? num(x.max) || 10 : 20;
		for (const f of x.features ?? []) { if (!f.name) out.push("Uma habilidade está sem nome."); if ([f.at].flat().some((n) => !(num(n) >= 1 && num(n) <= top))) out.push(`${f.name || "Uma habilidade"}: o nível vai de 1 a ${top}.`); }
	}
	if (kind === "creatures") { if (!(num(x.hp) > 0)) out.push("Diga os PV da criatura."); if (!(num(x.ac) > 0)) out.push("Diga a CA da criatura."); for (const a of x.attacks ?? []) if (!a.name) out.push("Um ataque está sem nome."); }
	if (kind === "races" && !(num(x.speed) >= 0)) out.push("Diga o deslocamento.");
	return [...new Set(out)];
}

/**
 * A biblioteca com o livro da casa dentro. O que o mestre não liberou (open) vai marcado `hidden`: o jogador não vê nas
 * escolhas, mas a ficha que já usa continua funcionando.
 * @param {object} lib  biblioteca pronta  @param {object} house  @param {{gm?:boolean}} o
 */
export function withHouse(lib, house, { gm = false } = {}) {
	const h = readHouse(house);
	const tag = (l) => l.map((x) => ({ ...x, ...BOOK, ...(gm || x.open ? {} : { hidden: true }) }));
	const classes = [...tag(h.classes), ...tag(h.prestige)];
	const all = [...tag(h.feats), ...tag(h.races), ...classes, ...tag(h.creatures), ...tag(h.items)];
	if (!all.length) return lib;
	return {
		...lib,
		feats: [...lib.feats, ...tag(h.feats)], races: [...lib.races, ...tag(h.races)], classes: [...lib.classes, ...classes], creatures: [...(lib.creatures ?? []), ...tag(h.creatures)],
		...(lib.treasure ? { treasure: { ...lib.treasure, items: [...lib.treasure.items, ...tag(h.items)] } } : {}),
	};
}

/** Fichas que usam isto: [nome]. O que veio do assistente guarda o id em flags.trpg.livro ou no plano. */
export function usedBy(actors, kind, id) {
	return [...(actors ?? [])].filter((a) => {
		const f = a.flags?.trpg ?? {};
		if (kind === "creatures") return f.creature?.id === id;
		return [...(a.items ?? [])].some((i) => i.flags?.trpg?.livro?.id === id) || String(f.plano ?? "").includes(`"${id}"`);
	}).map((a) => a.name);
}

/* ---- Levar para outra mesa ---- */
export const exportHouse = (house, only = null) => JSON.stringify({ trpgHouse: 1, ...(only ? { [only.kind]: [only.entry] } : readHouse(house)) }, null, "\t");
/** Junta um arquivo ao livro da casa. Mesmo id: troca só se `replace`; senão entra como cópia. @returns {{house, added:number, bad:string[]}} */
export function importHouse(house, text, { replace = false } = {}) {
	let data;
	try { data = JSON.parse(text, (_k, v) => (typeof v === "string" ? v.replace(/<\/?[a-z][^>]*>/gi, "") : v)); } catch { return { house, added: 0, bad: ["O arquivo não é um livro da casa."] }; }
	if (!data?.trpgHouse) return { house, added: 0, bad: ["O arquivo não é um livro da casa."] };
	const out = readHouse(house);
	const bad = [];
	let added = 0;
	for (const kind of Object.keys(KINDS)) for (const from of Array.isArray(data[kind]) ? data[kind] : []) {
		let x = from, why = ["Dados quebrados."];
		try { if (from && typeof from === "object") { x = tidy(kind, from); why = problemsOf(kind, x); } } catch { /* fica como dado quebrado */ }
		if (!why.length && !/^casa-[\w-]+$/.test(x.id ?? "")) x.id = freeId(out, x.name); // código de livro oficial nunca entra
		if (why.length || !x.id) { bad.push(`${x?.name ?? KINDS[kind].one}: ${why[0] ?? "sem código"}`); continue; }
		const at = out[kind].findIndex((y) => y.id === x.id);
		if (at >= 0 && replace) out[kind][at] = x;
		else out[kind].push(at >= 0 ? { ...x, id: freeId(out, x.name) } : x);
		added++;
	}
	return { house: out, added, bad };
}
