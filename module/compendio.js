/**
 * Compêndios a partir dos livros: os mesmos itens que o assistente, a loja e o Bestiário fabricam. Puro, sem Foundry.
 * O gerador (tools/compendios.mjs) grava o resultado; na ficha, o que pede escolha é refeito aqui com a escolha feita.
 */
import { acervoIcon, acervoItemData } from "./acervo.js";
import { creatureData } from "./criaturas.js";
import { planItems } from "./ficha-itens.js";
import { SKILL_NAMES, classTable, requirementList } from "./livros.js";
import { cartItems, shopCatalog } from "./loja.js";
import { featChoices, newPlan } from "./plano-ficha.js";

const TEN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const strip = (item) => { const out = structuredClone(item), t = out.flags?.trpg; if (t) { delete t.plan; delete t.origin; delete t.vez; delete t.vezes; } return out; };
const marked = (item, kind, x) => { item.flags = { ...item.flags, trpg: { ...item.flags?.trpg, compendio: { kind, id: x.id, book: x.book ?? "basico" } } }; return item; };
const bookName = (x) => x.bookName ?? "Módulo Básico";
const cite = (x) => [bookName(x), x.page].filter(Boolean).join(" ");
const base = (over = {}) => newPlan({ race: { id: "humano", picks: ["str", "con"] }, abilities: TEN, ...over });
const PC = (x) => !x.ally && !x.hidden;

/** Talento pronto, com ou sem a escolha feita. */
export function featItem(feat, lib, choice = "") {
	const plan = { ...base(feat.choice === "deity" && choice ? { deity: choice } : {}), levels: [{ class: "guerreiro", feats: [{ id: feat.id, ...(choice ? { choice } : {}) }] }] };
	const items = planItems(plan, lib, { standalone: true }).filter((i) => i.flags.trpg.plan.startsWith(`feat:${feat.id}`) && i.flags.trpg.livro?.id === feat.id), item = items.at(-1);
	if (!item) return null;
	const out = marked(strip(item), "feat", feat);
	if (feat.choice && !choice) out.flags.trpg.fx = out.flags.trpg.fx.filter((e) => !/\.nenhuma$/.test(e.target)); // sem escolha não há perícia nem arma para somar
	return out;
}
const ARMOR = { leve: "lgt", media: "med", pesada: "hvy", escudo: "shl" }, WEAPON = { simples: "sim", marcial: "mar" };
/** O que o talento dá e mora na ficha, não no item: perícia treinada e proficiências. @returns {{updates: object, texts: string[]}} */
export function featGrants(feat, choice, actor, lib) {
	const g = feat.grants ?? {}, updates = {}, texts = [], traits = actor.system.traits ?? {}, god = lib.deities.find((d) => d.name === actor.flags?.trpg?.deity || d.id === actor.flags?.trpg?.deity)?.weapon;
	for (const s of g.skill ?? []) { const id = s === "choice" ? choice : s, now = actor.system.skills?.[id]; if (now && !(Number(now.value) > 0)) { updates[`system.skills.${id}.value`] = 1; texts.push(`treinado em ${SKILL_NAMES[id] ?? id}`); } }
	const add = (key, ids, own) => {
		const have = [...(traits[key]?.value ?? [])], custom = String(traits[key]?.custom ?? "").split(/[;,]\s*/).filter(Boolean), v = [...have], c = [...custom];
		for (const x of ids) { const code = own[x], name = x === "choice" ? choice : x === "deity" ? god : ""; if (code && !v.includes(code)) v.push(code); else if (!code && name && !c.includes(name)) c.push(name); }
		if (v.length !== have.length) updates[`system.traits.${key}.value`] = v; if (c.length !== custom.length) updates[`system.traits.${key}.custom`] = c.join("; ");
		if (v.length !== have.length || c.length !== custom.length) texts.push(key === "armorProf" ? "nova proficiência em armadura" : "nova proficiência em arma");
	};
	add("armorProf", g.armor ?? [], ARMOR); add("weaponProf", g.weapon ?? [], WEAPON);
	return { updates, texts };
}

/** A magia que o talento ensina (Estudioso Arcano), pronta para a ficha. */
export function learnedSpell(feat, choice, lib) {
	const s = feat.learns && lib.spells?.find((x) => x.id === choice); if (!s) return null;
	return marked(acervoItemData(s, { img: acervoIcon(s), prefer: feat.learns.lists.find((k) => s.lists?.[k] != null) }), "spell", s);
}

/** O que dá para escolher neste talento, para uma ficha qualquer. */
export const choicesFor = (feat, lib, skills = []) => (feat.choice ? featChoices(feat, lib, { skills, spells: [] }) : []);

const listed = (options) => (options?.length ? `<p><strong>Opções:</strong></p><ul>${options.map((o) => `<li><strong>${esc(o.name)}.</strong> ${esc(o.summary ?? "")}</li>`).join("")}</ul>` : "");
/** Traços da raça, um item cada. choices: { traço: opção } já escolhida; sem ela, o texto lista as opções. */
export function raceItems(race, lib, choices = {}) {
	return planItems({ ...base({ race: { id: race.id, picks: [], choices } }), levels: [{ class: "guerreiro" }] }, lib, { standalone: true }).filter((i) => i.flags.trpg.plan.startsWith("trait:") || i.flags.trpg.plan.startsWith("attack:trait/")).map((i) => {
		const key = i.flags.trpg.plan, id = key.startsWith("trait:") ? key.slice(6) : "", t = race.traits.find((x) => x.id === id), out = marked(strip(i), "trait", race);
		if (id) out.flags.trpg.compendio.trait = id;
		if (t && !choices[id]) out.system.description.value += listed(t.options);
		return out;
	});
}
/** A raça inteira num item: solto na ficha, abre o assistente com ela. */
export function raceItem(race, lib) {
	const mods = Object.entries(race.abilities ?? {}).filter(([, v]) => typeof v === "number").map(([k, v]) => `${{ str: "For", dex: "Des", con: "Con", int: "Int", wis: "Sab", cha: "Car" }[k] ?? k} ${v > 0 ? `+${v}` : `−${-v}`}`).join(", ");
	return marked({ name: race.name, type: "feat", img: "icons/svg/mystery-man.svg", system: { description: { value: `${mods ? `<p><strong>Habilidades:</strong> ${mods}.</p>` : ""}${(race.traits ?? []).map((t) => `<p><strong>${esc(t.name)}.</strong> ${esc(t.summary)}</p>`).join("")}`, chat: "", unidentified: "" }, source: cite(race), type: "Raça" }, flags: { trpg: { featCategory: "racial", livro: { id: race.id, book: race.book ?? "basico" } } } }, "race", race);
}

const levelsOf = (cls) => Number(cls.max) || (cls.prestige ? 10 : 20);
const NOBODY = { abilities: TEN, bab: 0, level: 0, classes: {}, race: "", skills: [], feats: [], features: [], alignment: "tn", deity: "", casts: [] };
/** Habilidades da classe, cada uma como fica no nível em que é ganha. */
export function classFeatureItems(cls, lib) {
	const seen = new Map(), before = cls.prestige ? 5 : 0;
	for (let n = 1; n <= levelsOf(cls); n++) {
		const levels = [...Array(before).fill({ class: "guerreiro" }), ...Array(Math.min(n, 20 - before)).fill({ class: cls.id })];
		for (const i of planItems({ ...base(), levels }, lib, { standalone: true })) {
			const key = i.flags.trpg.plan; if (!key.startsWith(`feature:${cls.id}/`) || seen.has(key)) continue;
			const out = marked(strip(i), "feature", cls); out.system.requirements = `${cls.name}, ${n}º nível`; out.flags.trpg.compendio.level = n;
			const f = cls.features.find((x) => key === `feature:${cls.id}/${x.id}`), options = f?.choice?.options ?? [];
			out.system.description.value += listed(options);
			seen.set(key, out);
		}
	}
	return [...seen.values()];
}
export function classItem(cls, lib) {
	const item = planItems({ ...base(), levels: [{ class: cls.id }] }, lib).find((i) => i.flags.trpg.plan === `class:${cls.id}`); if (!item) return null;
	const out = marked(strip(item), "class", cls), rows = [];
	for (let n = 1; n <= levelsOf(cls); n++) { const t = classTable(cls, n); if (t.length) rows.push(`<tr><td>${n}º</td><td>${esc(t.join(", "))}</td></tr>`); }
	const skills = (cls.skills?.list ?? cls.classSkills ?? []).map?.((id) => SKILL_NAMES[id]).filter(Boolean) ?? [];
	const needs = requirementList(cls, NOBODY, lib).map((r) => r.requirement.text ?? r.label);
	out.system.description.value += `${needs.length ? `<p><strong>Pré-requisitos:</strong> ${esc(needs.join("; "))}.</p>` : ""}${cls.hp ? `<p><strong>Pontos de vida:</strong> ${cls.hp[0]} no 1º nível, ${cls.hp[1]} por nível seguinte (mais Constituição).</p>` : ""}${skills.length ? `<p><strong>Perícias de classe:</strong> ${skills.join(", ")}.</p>` : ""}${rows.length ? `<table><thead><tr><th>Nível</th><th>Habilidades de classe</th></tr></thead><tbody>${rows.join("")}</tbody></table>` : ""}`;
	return out;
}

/** Tudo: { compêndio: [{ folder, data }] }. draft monta a ficha para acertar os números das criaturas. */
export function compendiumDocs(lib, { draft, sizes = {} } = {}) {
	const catalog = shopCatalog(lib), out = { classes: [], "habilidades-de-classe": [], racas: [], talentos: [], magias: [], itens: [], criaturas: [] };
	const put = (pack, folder, data) => { if (data) out[pack].push({ folder, data }); };
	for (const c of lib.classes.filter(PC)) { put("classes", c.prestige ? "Classes de prestígio" : c.variantOf ? "Variantes" : "Classes", classItem(c, lib)); for (const f of classFeatureItems(c, lib)) put("habilidades-de-classe", c.name, f); }
	for (const r of lib.races.filter(PC)) { put("racas", "Raças", raceItem(r, lib)); for (const t of raceItems(r, lib)) put("racas", `Traços: ${r.name}`, t); }
	for (const f of lib.feats.filter((x) => !x.hidden)) put("talentos", bookName(f), featItem(f, lib));
	for (const s of lib.spells ?? []) put("magias", s.level === 0 ? "Truques (0)" : `${s.level}º círculo`, marked(acervoItemData(s, { img: acervoIcon(s) }), "spell", s));
	const kits = new Set(lib.gear.items.filter((x) => x.contains).map((x) => `item:${x.id}`)), names = new Set(); // o kit é só a soma dos itens de dentro
	for (const i of catalog.filter((x) => !kits.has(x.id))) for (const d of cartItems({ [i.id]: 1 }, catalog, lib)) {
		if (names.has(d.name)) d.name = i.name; // pergaminho arcano e divino têm o mesmo nome na ficha
		if (names.has(d.name)) d.name += /:divina/.test(i.id) ? " (divina)" : " (arcana)";
		names.add(d.name); put("itens", i.group, marked(strip(d), "item", { ...i, book: d.flags?.trpg?.livro?.book }));
	}
	if (draft) for (const c of (lib.creatures ?? []).filter(PC)) put("criaturas", { animal: "Animais", construto: "Construtos", espirito: "Espíritos", humanoid: "Humanoides", monstro: "Monstros", mortoVivo: "Mortos-vivos" }[c.type] ?? "Outras", creatureData(c, lib, { draft, sizes, bookName: bookName(c) }));
	return out;
}
