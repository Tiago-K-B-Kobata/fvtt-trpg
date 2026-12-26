/**
 * Importar a ficha "Tormenta RPG (abas)" do Roll20: lê o arquivo, acha nos livros o que tem nome igual ou parecido, deixa
 * a pessoa escolher e monta a ficha com os MESMOS números de lá (as contas são as da própria ficha do Roll20).
 * Puro, sem Foundry; testado em trpg-preview/test/roll20.test.mjs. Tela em roll20-ui.js.
 */
import { acervoItemData } from "./acervo.js";
import { convert } from "./converter.js";
import { itemBonus } from "./efeitos.js";
import { ALIGNMENTS, planItems } from "./ficha-itens.js";
import { SKILL_NAMES } from "./livros.js";
import { cartItems, shopCatalog } from "./loja.js";

const num = (v) => { const n = parseFloat(String(v ?? "").trim().replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const ABILITIES = { for: "str", des: "dex", con: "con", int: "int", sab: "wis", car: "cha" };
const SKILLS = { acrobacia: "acr", atletismo: "ath", cavalgar: "cav", cura: "cur", enganacao: "eng", identificar_magia: "ide", intimidacao: "inti", meditacao: "mdt", jogatina: "jog", sobrevivencia: "sur", adestrar_animais: "ani", atuacao: "atu", diplomacia: "dip", furtividade: "fur", iniciativa: "init", intuicao: "intu", ladinagem: "lad", obter_informacao: "obinf", percepcao: "prc" };
const SKILL_KEY = { acrobacia: "des", atletismo: "for", cavalgar: "des", cura: "sab", enganacao: "car", identificar_magia: "int", intimidacao: "car", meditacao: "sab", jogatina: "car", sobrevivencia: "sab", adestrar_animais: "car", atuacao: "car", diplomacia: "car", furtividade: "des", iniciativa: "des", intuicao: "sab", ladinagem: "des", obter_informacao: "car", percepcao: "sab" };
const WITH_ARMOR = ["acrobacia", "atletismo", "furtividade", "ladinagem"];
const SIZES = { 4: "infimo", 3: "diminuto", 2: "tiny", 1: "sm", 0: "med", "-1": "lg", "-2": "huge", "-3": "grg", "-4": "colossal" };
const DAMAGE = [["cort", "slashing"], ["perf", "piercing"], ["esmag", "bludgeoning"], ["fogo", "fire"], ["frio", "cold"], ["gelo", "cold"], ["acid", "acid"], ["eletr", "lightning"], ["raio", "lightning"], ["son", "thunder"], ["negativ", "necrotic"], ["posit", "radiant"], ["luz", "radiant"], ["ess", "force"]];
export const BLANK = "em-branco";
const BLANK_NAME = "Nível em branco (ND +1)";
export const SURE = 0.8; // daqui para cima o nome parecido já vem escolhido

/* ---- Ler o arquivo ---- */

export function readRoll20(raw) {
	const c = raw?.character;
	if (!Array.isArray(c?.attribs)) return { problem: "Este arquivo do Roll20 não tem uma ficha de personagem." };
	const one = {};
	const sections = {};
	for (const a of c.attribs) {
		const m = /^repeating_([^_]+)_(.{20})_(.+)$/.exec(a.name ?? "");
		if (m) ((sections[m[1]] ??= {})[m[2]] ??= { id: m[2] })[m[3]] = String(a.current ?? "");
		else one[a.name] = a;
	}
	if (!["Raca", "Classe", "BBA"].some((k) => k in one)) return { problem: "Esta ficha do Roll20 não é a de Tormenta RPG." };
	const get = (k) => String(one[k]?.current ?? "").trim();
	return { name: String(c.name ?? "").trim() || get("Char_Name") || "Personagem", avatar: String(c.avatar ?? ""), bio: String(c.bio ?? ""), level: Math.max(0, Math.trunc(num(get("ND")))), get, max: (k) => String(one[k]?.max ?? "").trim(), rows: (s) => Object.values(sections[s] ?? {}) };
}

/* ---- Nomes ---- */

const MARK = /(?:nv\.?|n[íi]vel)\s*\d+|desv(?:antagem)?\.?|defeito/i;
/** "Foco em arma (Gládio) Nv 3" → { title: "Foco em arma", choice: "Gládio" }: nível e defeito são anotação. */
export function cleanName(text) {
	let choice = "";
	const title = String(text ?? "").replace(/\(((?:[^()]|\([^()]*\))*)\)/g, (_m, inner) => { if (!new RegExp(`^\\s*(?:${MARK.source})\\s*$`, "i").test(inner)) choice ||= inner.trim(); return " "; })
		.replace(new RegExp(`^\\s*(?:${MARK.source})\\s*[-–:]\\s*`, "i"), "")
		.replace(new RegExp(`\\s*(?:${MARK.source})\\s*$`, "i"), "")
		.replace(/\s+TH\s*$/, "").replace(/\s+/g, " ").replace(/\s*[:;,]\s*$/, "").trim();
	return { title, choice };
}

const WORDS = { 2: "duas", 1: "um", 3: "tres" };
/** Jeitos de ler o mesmo nome: inteiro, sem o "3d6" ou "2x/dia" do fim, com "2" por extenso, antes e depois dos dois-pontos. */
function readings(text) {
	const { title } = cleanName(text);
	const cut = title.replace(/\s*[+−-]\s*\d.*$|\s+x?\d.*$/i, "");
	const list = [title, title.replace(/\b[123]\b/g, (d) => WORDS[d]), ...(cut.length > 2 && !/\b(com|de|em)$/i.test(cut) ? [cut] : []), ...(title.includes(":") ? [title.split(":")[0], title.slice(title.indexOf(":") + 1)] : [])];
	return [...new Set(list.map((x) => norm(x).replace(/\batk\b/g, "ataque")).filter(Boolean))];
}

const GRAMS = new Map();
function grams(s) {
	let g = GRAMS.get(s);
	if (!g) { g = new Map(); const t = ` ${s} `; for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); g.set(k, (g.get(k) ?? 0) + 1); } g.size2 = t.length - 1; GRAMS.set(s, g); }
	return g;
}
/** 0 a 1: pares de letras em comum. Erro de digitação passa de 0,8; outra palavra fica abaixo. */
export function similarity(a, b) {
	if (a === b) return 1;
	const [x, y] = [grams(a), grams(b)];
	let hit = 0;
	for (const [k, n] of x) hit += Math.min(n, y.get(k) ?? 0);
	return Math.min(0.99, (2 * hit) / (x.size2 + y.size2));
}

/**
 * O item da lista ({ id, name }) com o nome mais parecido, e os outros que lembram. Palavra a mais ("Conhecimento mágico
 * AMPLO") costuma ser outro talento: vira sugestão, não escolha.
 */
export function matchName(text, list) {
	let known = FOUND.get(list);
	if (!known) FOUND.set(list, (known = new Map()));
	if (!known.has(text)) known.set(text, findName(text, list));
	return known.get(text);
}
const FOUND = new WeakMap(); // trocar uma escolha refaz a proposta: as buscas já feitas não se repetem
const SHOPS = new WeakMap();
const shopOf = (lib) => { if (!SHOPS.has(lib)) { const all = lib.forge && lib.gear ? shopCatalog(lib) : []; SHOPS.set(lib, { all, arms: all.filter((x) => x.id.startsWith("arma:")), guards: all.filter((x) => x.id.startsWith("armadura:")) }); } return SHOPS.get(lib); };
const extraWord = (said, name) => { const n = name.split(" "); const s = said.split(" "); return s.length > n.length && n.every((w) => s.includes(w)) && s.some((w) => w.length > 3 && !n.includes(w)); };
function findName(text, list) {
	const said = readings(text);
	const scored = [];
	for (const item of list) {
		const names = [norm(item.name), norm(cleanName(item.name).title)];
		let score = 0;
		for (const s of said) for (const n of names) if (n) score = Math.max(score, extraWord(s, n) ? Math.min(SURE - 0.01, similarity(s, n)) : similarity(s, n));
		if (score > 0.55 || (score > 0.3 && names[1].length > 5 && said.some((s) => ` ${s} `.includes(` ${names[1]} `)))) scored.push({ item, score });
	}
	scored.sort((a, b) => b.score - a.score);
	return { best: scored[0]?.score >= SURE ? scored[0] : null, similar: scored.slice(0, 5) };
}

/** "Swash 1/ Feiticeiro (Fogo) 8" → [{ name, levels, id, detail }]. "+1" com o nome da raça é o nível em branco (ND +1). */
export function parseClasses(text, level, race, lib) {
	const out = [];
	const push = (raw, levels, plus) => {
		const { title, choice } = cleanName(raw.replace(/^[\s,;+/-]+/, ""));
		if (!title || !(levels > 0)) return;
		const n = norm(title);
		if (plus && norm(race).startsWith(n)) return void out.push({ id: BLANK, name: BLANK_NAME, levels, detail: title, said: title });
		const short = n.length >= 4 && lib.classes.find((c) => !c.ally && norm(c.name).startsWith(n));
		const near = matchName(title, lib.classes.filter((c) => !c.ally)).similar[0];
		const found = short || (near?.score >= 0.7 && !extraWord(n, norm(near.item.name)) ? near.item : null);
		out.push({ id: found?.id ?? "", name: found?.name ?? title[0].toUpperCase() + title.slice(1), levels, detail: choice, said: title });
	};
	for (const m of String(text ?? "").matchAll(/([^\d/+,;(]*(?:\((?:[^()]|\([^()]*\))*\)[^\d/+,;(]*)*)(\+?)\s*(\d+)/g)) push(m[1], Number(m[3]), !!m[2]);
	if (!out.length) push(String(text ?? ""), level, false);
	return out;
}

/* ---- Texto ---- */

const LINK = /\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g;
/** Texto do Roll20 em HTML seguro: negrito, conta entre [[ ]] e links. */
const html = (t) => esc(String(t ?? "").trim()).replace(LINK, (_m, url) => `<a href="${url}">${url}</a>`).replace(/\*\*\s*([^*]+?)\s*\*\*/g, "<strong>$1</strong> ").replace(/\[\[([^\]]*)\]\]/g, "$1").replace(/ {2,}/g, " ").replace(/\r?\n/g, "<br>");
const para = (t) => (html(t) ? `<p>${html(t)}</p>` : "");
/** O primeiro link do texto: na ficha antiga era assim que se punha o GIF. */
const gifOf = (t) => [...String(t ?? "").matchAll(LINK)][0]?.[1] ?? "";

/** Soma de números ("6+6", "1.250"). */
const sumOf = (t) => String(t ?? "").split("+").reduce((s, p) => s + num(p), 0);
const coins = (t) => num(String(t ?? "").replace(/\.(?=\d{3}\b)/g, ""));
/** Dinheiro escrito como item ("6240 TOs", "111 TOs e 9 TPs") em T$, ou null. */
function moneyItem(name) {
	const m = /^\s*([\d.]+)\s*TOs?(?:\s*e\s*([\d.]+)\s*TPs?)?\s*$/i.exec(name);
	return m ? coins(m[1]) * 100 + coins(m[2]) * 10 : null;
}
const quantityOf = (name, qtd) => { const m = /^\s*(\d+)\s*x?\s+\D/i.exec(name) ?? /\s(\d+)\s*x\s*$/i.exec(name); return Math.max(1, Math.trunc(num(qtd)) || Number(m?.[1]) || 1); };
const bareItem = (name) => name.replace(/^\s*\d+\s*x?\s+(?=\D)/i, "").replace(/\s\d+\s*x\s*$/i, "").trim();

/* ---- Proposta ---- */

const ALIGN = { l: "l", o: "l", n: "n", c: "c" };
function alignmentOf(text) {
	const t = norm(text).replace(/ /g, "");
	const full = Object.entries(ALIGNMENTS).find(([, name]) => norm(name) === norm(text));
	if (full) return full[1];
	if (!/^[lonc][bgnme]?$/.test(t)) return "";
	const moral = { b: "g", g: "g", n: "n", m: "e", e: "e" }[t[1] ?? "n"];
	return ALIGNMENTS[`${ALIGN[t[0]]}${moral}`] ?? ALIGNMENTS.tn;
}

/** Ficha mínima para o conversor montar o plano com as classes, a raça, os talentos e as magias escolhidos. */
function planOf(sheet, { race, deity, alignment, classes, rows }, lib) {
	const items = classes.map((c, i) => ({ _id: `c${i}`, type: "class", name: c.name, system: { levels: c.levels }, flags: { trpg: c.id && c.id !== BLANK ? { livro: { id: c.id } } : {} } }));
	const seen = new Set();
	for (const r of rows) {
		if (r.section !== "talento" || !r.pick || r.pick === "skip") continue;
		const f = lib.feats.find((x) => x.id === r.pick);
		const choice = f?.choice ? choiceName(f, r.choice, lib) : "";
		const name = `${f.name}${choice ? ` (${choice})` : ""}`;
		if (seen.has(name) && !f.repeatable && !f.repeat) continue;
		seen.add(name);
		items.push({ _id: r.id, type: "feat", name, system: {}, flags: { trpg: {} } });
	}
	for (const r of rows) if (r.section === "magia" && r.pick && r.pick !== "skip") items.push({ _id: r.id, type: "spell", name: lib.spells.find((s) => s.id === r.pick).name, system: {}, flags: { trpg: {} } });
	const abilities = Object.fromEntries(Object.entries(ABILITIES).map(([k, id]) => [id, { value: scoreOf(sheet, k) }]));
	const skills = Object.fromEntries(trainedOf(sheet, rows).map((id) => [id, { value: 1 }]));
	const r = convert({ system: { abilities, details: { race: race.name, alignment }, skills }, flags: { trpg: { deity } }, items }, lib);
	return r?.plan ?? null;
}
const scoreOf = (sheet, k) => Math.trunc(num(sheet.get(k) || 10));
const trainedOf = (sheet, rows) => [...Object.keys(SKILLS).filter((k) => num(sheet.get(`${k}flag`)) === 1).map((k) => SKILLS[k]), ...rows.filter((r) => r.section === "pericia" && r.pick && r.pick !== "skip").map((r) => r.pick)];

/** A escolha do talento com o nome do livro ("Sonico" → "Sônico"); sem par, como foi escrita. */
function choiceName(feat, text, lib) {
	if (!text) return "";
	const list = feat.options ?? { deity: lib.deities, skill: SKILL_LIST, untrained: SKILL_LIST, spell: lib.spells }[feat.choice] ?? [];
	return matchName(text, list).best?.item.name ?? text;
}
const SKILL_LIST = Object.entries(SKILL_NAMES).filter(([id]) => !id.includes("*")).map(([id, name]) => ({ id, name }));

/** "Usar Armaduras (leves e médias), Vontade de Ferro." → um talento por pedaço. */
const piecesOf = (text) => String(text ?? "").replace(/usar armaduras?\s*\(([^)]*)\)/gi, (_m, kinds) => (kinds.match(/leves?|m[ée]dias?|pesadas?/gi) ?? []).map((k) => `Usar Armaduras ${k}`).join(", ")).split(/[,;\n]+(?![^(]*\))/).map((x) => x.trim().replace(/\.$/, "")).filter(Boolean);

/** Ofício e Conhecimento digitados: "Con: Historia", "Alquimia". */
function skillRow(text) {
	const s = norm(text);
	const know = /^con(hecimento)?\b/.test(s);
	const craft = /^of(icio)?\b/.test(s);
	const bare = s.replace(/^(con(hecimento)?|of(icio)?)\s+/, "");
	const list = SKILL_LIST.filter(({ id }) => (know ? /^con[A-Z]/ : craft ? /^ofi[A-Z]/ : /^(con|ofi)[A-Z]/).test(id)).map((x) => ({ ...x, name: x.name.match(/\(([^)]+)\)/)[1] }));
	const { best, similar } = matchName(bare, list);
	const full = (x) => ({ id: x.item.id, name: SKILL_NAMES[x.item.id] });
	return { best: best && { score: best.score, item: full(best) }, options: [...similar.map(full), ...list.map((x) => ({ id: x.id, name: SKILL_NAMES[x.id] })).filter((x) => !similar.some((y) => y.item.id === x.id))] };
}

/**
 * O que a ficha tem e o que o livro tem de parecido.
 * @param {{picks?: Record<string, string>, classes?: object[], raceId?: string}} [chosen]  o que a pessoa já trocou
 *   pick: código do livro | "" (só o texto) | "skip" (não trazer)
 */
export function propose(sheet, lib, { picks = {}, classes = null, raceId = null } = {}) {
	const raceText = sheet.get("Raca");
	const races = lib.races.filter((r) => !r.ally);
	const race = raceId !== null ? races.find((r) => r.id === raceId) : matchName(raceText.replace(/\+\d+/, ""), races).best?.item;
	const deityText = sheet.get("Divindade");
	const deity = matchName(deityText, lib.deities).best?.item.name ?? deityText;
	const p = { name: sheet.name, race: { id: race?.id ?? "", name: race?.name ?? raceText, said: raceText }, deity, alignment: alignmentOf(sheet.get("Tendencia")), classes: classes ?? parseClasses(sheet.get("Classe"), sheet.level, raceText, lib), rows: [], money: 0 };
	const row = (section, id, name, list, { text = "", data = {}, found = null, options = null, ...more } = {}) => {
		if (!/\p{L}/u.test(name ?? "")) return null;
		const { best, similar } = found ?? matchName(name, list);
		const r = { id, section, name: name.trim(), choice: cleanName(name).choice, text, data, options: options ?? similar.map((s) => ({ id: s.item.id, name: s.item.name })), score: best?.score ?? 0, pick: best?.item.id ?? "", ...more };
		if (id in picks) Object.assign(r, { pick: picks[id], check: false, touched: true });
		else r.check ??= r.pick ? r.pick !== "skip" && r.score < 0.9 : r.options.length > 0 && section !== "pericia";
		p.rows.push(r);
		return r;
	};
	const { feats } = lib;

	// Talentos primeiro: o plano precisa deles para dizer o que o livro já dá
	for (const t of sheet.rows("talento")) row("talento", t.id, t.talento_nome, feats, { text: t.desctalento });
	const bundle = /^(talentos? (adiciona|extra|inicia|bonus)|iniciais)/;
	for (const c of sheet.rows("classe").filter((x) => bundle.test(norm(x.classe_nome)))) {
		piecesOf(c.descclasse).forEach((part, i) => {
			const { best } = matchName(part, lib.feats);
			if (best && !p.rows.some((r) => r.pick === best.item.id && norm(r.choice) === norm(cleanName(part).choice))) row("talento", `${c.id}/${i}`, part, feats, { from: c.classe_nome });
		});
	}
	for (const m of ["magiatruques", 1, 2, 3, 4, 5, 6, 7, 8, 9]) for (const s of sheet.rows(m === "magiatruques" ? m : `magianivel${m}`)) {
		const r = row("magia", s.id, s.nomemagia, lib.spells, { text: s.descmagia, data: { level: Number(m) || 0, ...s } });
		if (r?.pick && !r.touched && p.rows.some((x) => x !== r && x.section === "magia" && x.pick === r.pick)) Object.assign(r, { pick: "skip", check: false, note: "Repetida" });
	}
	for (const s of sheet.rows("oficio")) { const { best, options } = skillRow(s.oficiotipo ?? ""); row("pericia", s.id, s.oficiotipo, [], { found: { best, similar: [] }, options, data: s }); }

	// Raça e classe: só entre o que o livro dá neste nível
	p.plan = planOf(sheet, p, lib);
	const given = p.plan ? planItems(p.plan, lib) : [];
	const listOf = (kinds) => given.filter((i) => kinds.some((k) => i.flags.trpg.plan.startsWith(k))).map((i) => ({ id: i.flags.trpg.plan, name: i.name }));
	const own = { raca: listOf(["trait:", "feat:"]), habilidade: listOf(["feature:", "feat:"]) };
	const taken = new Set();
	const once = (r) => { if (!r?.pick || r.pick === "skip") return; if (taken.has(r.pick)) Object.assign(r, { pick: "", check: false }); else taken.add(r.pick); };
	for (const t of sheet.rows("raciais")) once(row("raca", t.id, t.raciais_nome, own.raca, { text: t.descraciais }));
	for (const c of sheet.rows("classe")) once(row("habilidade", c.id, c.classe_nome, own.habilidade, { text: c.descclasse, ...(bundle.test(norm(c.classe_nome)) ? { check: false } : {}) }));
	for (const r of p.rows) if (r.section === "talento" && r.pick) for (const i of given) if (i.flags.trpg.livro?.id === r.pick && i.flags.trpg.plan.startsWith("feat:")) taken.add(i.flags.trpg.plan);

	// Armas e itens
	const { all: shop, arms, guards } = shopOf(lib);
	for (const w of sheet.rows("armas")) row("arma", w.id, w.nomearma, arms, { text: w.efeitoarma, data: w, check: false });
	const powers = [...given.map((i) => ({ id: i.flags.trpg.plan, name: i.name })), ...sheet.rows("classe").map((c) => ({ id: c.id, name: c.classe_nome ?? "" }))];
	const worn = [];
	for (const [kind, name, value] of [["armadura", sheet.get("armadura_nome"), sheet.get("armadura")], ["escudo", sheet.get("escudo_nome"), sheet.get("escudo")]]) {
		const [names, values] = [name.split("+"), value.split("+")];
		const parts = names.length > 1 && names.length === values.length ? names.map((n, i) => [n.trim(), num(values[i])]) : [[name, sumOf(value)]];
		parts.forEach(([n, ac], i) => {
			if (!n) return;
			const power = matchName(n, powers).best; // Autoconfiança anotada como armadura
			const r = row("arma", `${kind}/${i}`, n, guards, { data: { armor: kind, ac, dex: i ? "" : sheet.get(`${kind}_desmax`), penalty: i ? 0 : num(sheet.get(`${kind}_redutor`)) }, ...(power && !(`${kind}/${i}` in picks) ? { found: { best: { score: 1, item: { id: "skip" } }, similar: matchName(n, guards).similar }, note: "Já vem da habilidade" } : {}), check: false });
			if (r) worn.push({ id: r.id, name: n });
		});
	}
	p.money = ["tibarplatina", "tibarouro", "tibarprata", "tibarcobre"].reduce((s, k, i) => s + coins(sheet.get(k)) * [1000, 100, 10, 1][i], 0);
	const already = [...sheet.rows("armas").map((w) => ({ id: w.id, name: w.nomearma ?? "" })), ...worn];
	for (const e of sheet.rows("equipamento")) {
		const cash = moneyItem(e.equip_nome ?? "");
		if (cash !== null) { p.money ||= cash; continue; }
		const name = bareItem(e.equip_nome ?? "");
		const dup = matchName(name, already).best;
		const found = matchName(name, shop);
		row("item", e.id, e.equip_nome, shop, { text: e.descitem, data: { quantity: quantityOf(e.equip_nome ?? "", e.qtd), weight: num(e.equip_peso) }, found: dup ? { best: { score: 1, item: { id: "skip" } }, similar: found.similar } : found, ...(dup ? { note: "Já entrou nas armas e proteções" } : {}) });
	}
	// O que o livro dá e a ficha não cita
	for (const i of given) if (/^(trait|feature|feat|attack):/.test(i.flags.trpg.plan) && !taken.has(i.flags.trpg.plan)) row("extra", i.flags.trpg.plan, i.name, [], { found: { best: { score: 1, item: { id: i.flags.trpg.plan } }, similar: [] }, options: [{ id: i.flags.trpg.plan, name: i.name }] });
	const sum = p.classes.reduce((s, c) => s + c.levels, 0);
	p.warning = sheet.level && sum !== sheet.level ? `As classes somam ${sum}, mas a ficha diz ND ${sheet.level}. Acerte os níveis das classes.` : sum > 20 ? `As classes somam ${sum} níveis e o livro vai até 20.` : "";
	return p;
}

/* ---- Números do Roll20 (fórmulas da ficha de lá) ---- */

function targetsOf(sheet, rows) {
	const n = (k) => num(sheet.get(k));
	const half = Math.floor(sheet.level / 2);
	const mod = Object.fromEntries(Object.keys(ABILITIES).map((k) => [k, Math.floor((scoreOf(sheet, k) - 10) / 2)]));
	const drag = sumOf(sheet.get("armadura_redutor")) + sumOf(sheet.get("escudo_redutor")) - 2 * n("redutorcarga");
	const grade = (trained) => (trained ? sheet.level + 3 : half);
	const skills = Object.fromEntries(Object.entries(SKILLS).map(([k, id]) => [id, grade(n(`${k}flag`) === 1) + mod[SKILL_KEY[k]] + n(`${k}mod`) + (WITH_ARMOR.includes(k) ? drag : 0)]));
	for (const r of rows) if (r.section === "pericia" && r.pick && r.pick !== "skip") skills[r.pick] = sheet.level + 3 + mod.int + num(r.data.oficiotipo_mod);
	return {
		mod, skills, bab: n("BBA"), melee: n("melee_outro"), ranged: n("ranged_outro"), size: n("ca_mod_tam"),
		ac: 10 + n("ca_mod_tam") + (sheet.get("des_mod_ca") === "" ? mod.des : n("des_mod_ca")) + half + n("ca_mod") + sumOf(sheet.get("armadura")) + sumOf(sheet.get("escudo")),
		saves: { fortitude: mod.con + half + n("fortitude_mod"), reflex: mod.des + half + n("reflexos_mod"), will: mod.sab + half + n("vontade_mod") },
		hp: Math.trunc(num(sheet.max("HP")) || n("HP")), mp: Math.trunc(num(sheet.max("PM")) || n("PM")),
	};
}

const constant = (t) => (String(t).replace(/\s+/g, "").match(/(^|[+-])\d+(?=$|[+-])/g) ?? []).reduce((s, x) => s + Number(x), 0);
/** Bônus fixo de ataque e de dano de uma arma já calculada na ficha. */
export function attackOf(item) {
	const { parts, rollData } = item.getAttackToHit() ?? { parts: [] };
	return parts.reduce((s, p) => s + constant(foundry.dice.Roll.replaceFormulaData(String(p), rollData, { missing: "0" })), 0);
}
export function damageOf(item) {
	const auto = item.weaponAutoDamageExtras();
	return constant(item.system.damage?.parts?.[0]?.[0] ?? "") + auto.halfLevel + auto.str + itemBonus(item.actor, item, "damage").total;
}

/* ---- Montar a ficha ---- */

const damageType = (t) => DAMAGE.find(([k]) => norm(t).includes(k))?.[1] ?? "";
const distance = (t) => num(String(t ?? "").match(/[\d,.]+/)?.[0]);
const own = (name, type, text, trpg = {}, system = {}, img = "icons/svg/book.svg") => { const gif = gifOf(text); return { name, type, img, system: { description: { value: para(text), chat: "", unidentified: "" }, source: "Roll20", ...system }, flags: { trpg: { ...trpg, ...(gif ? { gif } : {}) } } }; };
/** Item do livro com o texto do jogador na frente. */
function withText(data, text) {
	const d = structuredClone(data);
	const gif = gifOf(text);
	d.system.description = { chat: "", unidentified: "", ...d.system.description, value: para(text) + (d.system.description?.value ?? "") };
	if (gif) d.flags = { ...d.flags, trpg: { ...d.flags?.trpg, gif } };
	return d;
}

function weaponOf(r, lib, shop) {
	const w = r.data;
	const ranged = num(String(w.rangearma ?? "").replace(/[[\]]/g, "")) === 1;
	const key = /@\{(\w+)_mod\}/.exec(w.atributochavearma ?? "")?.[1] ?? "for";
	const base = r.pick ? cartItems({ [r.pick]: 1 }, shop, lib)[0] : own(r.name, "weapon", "", {}, { weaponType: /garra|mordida|chifre|cauda|pancada|presas?$/.test(norm(r.name)) ? "natural" : "improv", properties: {}, quantity: 1, weight: 0 }, "icons/svg/sword.svg");
	const d = withText(base, w.efeitoarma);
	d.name = cleanName(r.name).choice ? r.name : cleanName(r.name).title;
	const formula = String(w.danoarma ?? "").replace(/\s+/g, "").replace(/−/g, "-");
	const simple = /^[+-]?(\d+d\d+|\d+)([+-](\d+d\d+|\d+))*$/.test(formula);
	const dice = (formula.match(/[+-]?\d+d\d+/g) ?? []).join("").replace(/^\+/, "");
	const usable = /^[\dd+\-*/().]+$/.test(formula);
	d.system = {
		...d.system, equipped: true, proficient: true, quantity: 1, attackBonus: 0, actionType: ranged ? "rwak" : "mwak",
		damage: { parts: formula && usable ? [[simple ? dice || formula : formula, damageType(w.tipoarma)]] : [], versatile: "" },
		critical: { threshold: Math.min(20, Math.max(2, num(w.critrangearma) || 20)), multiplier: Math.max(2, num(w.multiplierarma) || 2) },
		...(ABILITIES[key] && ABILITIES[key] !== (ranged ? "dex" : "str") ? { ability: ABILITIES[key] } : {}),
		...(ranged ? { range: { value: distance(w.distanciaarma) || null, long: null, units: "m" } } : {}),
	};
	if (!usable && formula) d.system.description.value += `<p>Dano no Roll20: ${esc(formula)}</p>`;
	if (!simple || !dice) d.flags = { ...d.flags, trpg: { ...d.flags?.trpg, autoDamage: false } };
	return { data: d, key, ranged, bonus: num(w.bonusarma), damage: simple && dice ? constant(formula) : null };
}

function armorOf(r, lib, shop) {
	const { armor, ac, dex, penalty } = r.data;
	const base = r.pick ? cartItems({ [r.pick]: 1 }, shop, lib)[0] : own(r.name, "equipment", r.text, {}, { quantity: 1, weight: 0 }, armor === "escudo" ? "icons/svg/shield.svg" : "icons/svg/statue.svg");
	const max = dex === "" || dex === undefined ? base.system.armor?.dex ?? null : num(dex);
	return { ...base, name: r.name, system: { ...base.system, equipped: true, proficient: true, stealth: penalty || base.system.stealth || 0, armor: { type: armor === "escudo" ? "shield" : base.system.armor?.type ?? "light", value: ac, dex: armor === "escudo" ? null : max } } };
}

/**
 * Os dados para criar a ficha.
 * @param {{draft: (data) => object, keep?: string[]}} o  `draft` calcula a ficha sem gravar; `keep` = números que ficam como no Roll20 (padrão: todos)
 * @returns {{data: object, numbers: {id, label, roll20, book}[]}}
 */
export function buildSheet(sheet, p, lib, { draft, keep = null, xp = [] }) {
	const plan = planOf(sheet, p, lib);
	const book = plan ? planItems(plan, lib) : [];
	const byKey = new Map(book.map((i) => [i.flags.trpg.plan, i]));
	const { all: shop } = shopOf(lib);
	const items = [];
	const weapons = [];
	const use = (key, text) => { const i = byKey.get(key); if (!i) return false; byKey.delete(key); items.push(withText(i, text)); return true; };
	for (const c of p.classes) {
		if (c.id && c.id !== BLANK && use(`class:${c.id}`, c.detail)) continue;
		items.push(own(c.name, "class", c.detail, { livro: { id: "", book: "casa" }, castingMode: "" }, { levels: c.levels, bab: c.id === BLANK ? "none" : "med", hitDice: "d8", spellcasting: { progression: "none", ability: "" } }, "icons/svg/upgrade.svg"));
	}
	const CATEGORY = { raca: "racial", habilidade: "class", talento: "talent" };
	for (const r of p.rows) {
		if (r.pick === "skip") continue;
		const { title, choice } = cleanName(r.name);
		if (r.section === "extra") { if (r.pick) use(r.pick, ""); continue; }
		if (r.section === "talento" && r.pick) {
			const f = lib.feats.find((x) => x.id === r.pick);
			const want = norm(choiceName(f, r.choice, lib));
			const mine = [...byKey].filter(([k, i]) => k.startsWith("feat:") && i.flags.trpg.livro?.id === r.pick);
			const hit = mine.find(([, i]) => want && norm(i.name).includes(want)) ?? mine[0];
			if (hit) use(hit[0], r.text);
			continue; // repetido: a classe ou outra linha já trouxe
		}
		if (CATEGORY[r.section]) { if (!r.pick || !use(r.pick, r.text)) items.push(own(`${title}${choice ? ` (${choice})` : ""}`, "feat", r.text, { featCategory: CATEGORY[r.section] })); continue; }
		if (r.section === "magia") {
			const known = r.pick && lib.spells.find((s) => s.id === r.pick);
			const inPlan = known && [...byKey].find(([, i]) => i.type === "spell" && i.flags.trpg.acervoId === known.id);
			if (inPlan) use(inPlan[0], r.text);
			else if (known) { const d = withText(acervoItemData(known, { img: "icons/svg/daze.svg", prefer: /div/i.test(r.data.tipomagia ?? "") ? "divina" : "arcana" }), r.text); d.system.level = r.data.level; items.push(d); }
			else items.push(own(title, "spell", [r.text, ...[["Tempo", "tempomagia"], ["Alcance", "alcancemagia"], ["Alvo", "alvomagia"], ["Duração", "duracaomagia"], ["Escola", "escolamagia"]].filter(([, k]) => r.data[k]).map(([l, k]) => `**${l}:** ${r.data[k]}`)].filter(Boolean).join("\n"), {}, { level: r.data.level, spellList: /div/i.test(r.data.tipomagia ?? "") ? "divina" : "arcana" }, "icons/svg/daze.svg"));
			continue;
		}
		if (r.section === "arma") {
			if (r.data.armor) { items.push(armorOf(r, lib, shop)); continue; }
			const w = weaponOf(r, lib, shop);
			if (weapons.some((x) => x.pick && x.pick === r.pick)) Object.assign(w.data.system, { weight: 0, price: 0 }); // a mesma arma em outra linha de ataque
			weapons.push({ ...w, pick: r.pick, at: items.length });
			items.push(w.data);
			continue;
		}
		if (r.section === "item") {
			const { quantity, weight } = r.data;
			const got = r.pick ? cartItems({ [r.pick]: 1 }, shop, lib) : [own(bareItem(r.name), "loot", "", {}, { quantity: 1, weight: 0, price: 0 }, "icons/svg/item-bag.svg")];
			got.forEach((d, i) => {
				const x = i ? d : withText(d, r.text);
				if (got.length === 1) { x.system.quantity = quantity; if (weight) x.system.weight = Math.round((weight / quantity) * 1000) / 1000; } else x.system.quantity = (x.system.quantity || 1) * quantity;
				items.push(x);
			});
		}
	}

	const t = targetsOf(sheet, p.rows);
	const mv = sheet.get("Deslocamento");
	const fly = num(mv.match(/([\d,.]+)\s*m?\s*(?:de\s*)?v[oô]o/i)?.[1]);
	const rd = sheet.get("rd");
	const resist = /^RE\b:?\s*/i.test(rd);
	const level = p.classes.reduce((s, c) => s + c.levels, 0);
	const life = [sheet.get("Idade") && `Idade: ${sheet.get("Idade")}`, sheet.get("Sexo") && `Sexo: ${sheet.get("Sexo")}`].filter(Boolean).join(". ");
	const data = {
		name: p.name, type: "character", items,
		...(/^https:\/\/[^\s"]+\.(png|jpe?g|webp|gif|svg|avif)(\?\S*)?$/i.test(sheet.avatar) ? { img: sheet.avatar } : {}),
		system: {
			abilities: Object.fromEntries(Object.entries(ABILITIES).map(([k, id]) => [id, { value: scoreOf(sheet, k) }])),
			attributes: { hp: { value: Math.trunc(num(sheet.get("HP"))), max: t.hp }, mp: { value: Math.trunc(num(sheet.get("PM"))), max: t.mp }, movement: { walk: distance(mv) || 9, fly, units: "m" } },
			details: {
				race: p.race.name, alignment: p.alignment, xp: { value: coins(sheet.get("XP")) || xp[level - 1] || 0 }, trait: sheet.get("personalidade"), appearance: [life, sheet.get("aparencia")].filter(Boolean).join("\n"),
				biography: { value: [para(sheet.get("historia")), para(sheet.bio.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " "))].join(""), public: "" },
			},
			traits: { size: SIZES[String(Math.trunc(num(sheet.get("Tamanho"))))] ?? "med" },
			currency: { pp: 0, gp: Math.floor(p.money / 100), sp: Math.floor((p.money % 100) / 10), cp: p.money % 10 },
			skills: Object.fromEntries(trainedOf(sheet, p.rows).map((id) => [id, { value: 1 }])),
		},
		flags: { trpg: { deity: p.deity, ...(plan ? { plano: JSON.stringify(plan) } : {}), ...(rd ? { [resist ? "re" : "rd"]: rd.replace(/^RE\b:?\s*/i, "") } : {}), ...(sheet.get("notas") ? { customNotes: [{ id: "roll20notas", title: "Notas", content: sheet.get("notas"), open: true }] } : {}) } },
	};

	// Uma conta sem ajuste nenhum mostra o que o livro dá; a diferença vira bônus para ficar igual ao Roll20
	const gap = (s) => (s.attributes.bab.total !== t.bab) + (s.attributes.ac.value !== t.ac) + ["fortitude", "reflex", "will"].filter((k) => s.saves[k].save !== t.saves[k]).length + Object.entries(t.skills).filter(([id, v]) => s.skills[id].total !== v).length;
	let a = draft(data);
	// Acessório mágico: entra em uso se os números do Roll20 contam com ele à parte; se já estava dentro do atributo, fica guardado e avisa
	for (const i of items.filter((x) => x.flags?.trpg?.magic?.kind === "acessorio" && x.flags.trpg.fx?.length)) {
		const was = i.system.equipped;
		i.system.equipped = true;
		const b = draft(data);
		if (gap(b.system) < gap(a.system)) { a = b; continue; }
		i.system.equipped = was ?? false;
		i.system.description.value += "<p><em>Veio do Roll20 guardado: os números da ficha já podem contar com ele. Se colocar em uso, confira se o bônus não entrou duas vezes.</em></p>";
	}
	const y = a.system;
	const numbers = [];
	const pin = (id, label, roll20, bookValue, fix) => { if (roll20 === bookValue) return 0; numbers.push({ id, label, roll20, book: bookValue }); if (keep && !keep.includes(id)) return 0; fix(roll20 - bookValue); return roll20 - bookValue; };
	const shift = pin("bab", "Bônus base de ataque", t.bab, y.attributes.bab.total, (d) => { data.flags.trpg.babBonus = String(d); });
	pin("ac", "CA", t.ac, y.attributes.ac.value, (d) => items.push({ ...own("Ajuste do Roll20", "feat", `Soma ${d > 0 ? "+" : ""}${d} na CA para ficar igual à ficha do Roll20. Apague quando a conta do livro já bastar.`, { featCategory: "class", fx: [{ target: "ac", value: d }] }, {}, "icons/svg/shield.svg") }));
	const bonus = (key) => (d) => { data.flags.trpg[key] = { "skill-bonus": `${d > 0 ? "+" : ""}${d}` }; };
	for (const [k, label] of [["fortitude", "Fortitude"], ["reflex", "Reflexos"], ["will", "Vontade"]]) pin(k, label, t.saves[k], y.saves[k].save, bonus(k));
	for (const [id, v] of Object.entries(t.skills)) pin(id, SKILL_NAMES[id], v, y.skills[id].total, bonus(id));
	for (const [k, v] of [["hp", t.hp], ["mp", t.mp]]) { const extra = y.attributes[k].max - v; if (extra > 0) data.system.attributes[k].max = v - extra; }
	const live = [...a.items];
	for (const w of weapons) {
		const item = live[w.at];
		w.data.system.attackBonus = t.bab + t.mod[w.key] + t.size + (w.ranged ? t.ranged : t.melee) + w.bonus - (attackOf(item) + shift);
		if (w.damage === null) continue;
		const d = w.damage - damageOf(item);
		if (d) w.data.system.damage.parts[0][0] += `${d > 0 ? "+" : ""}${d}`;
	}
	return { data, numbers };
}
