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
	const items = planItems(plan, lib).filter((i) => i.flags.trpg.plan.startsWith(`feat:${feat.id}`) && i.flags.trpg.livro?.id === feat.id), item = items.at(-1);
	if (!item) return null;
	const out = marked(strip(item), "feat", feat);
	if (feat.choice && !choice) out.flags.trpg.fx = out.flags.trpg.fx.filter((e) => !/\.nenhuma$/.test(e.target)); // sem escolha não há perícia nem arma para somar
	return out;
}
/** O que dá para escolher neste talento, para uma ficha qualquer. */
export const choicesFor = (feat, lib, skills = []) => (feat.choice ? featChoices(feat, lib, { skills, spells: [] }) : []);

/** Traços da raça, um item cada. */
export function raceItems(race, lib) {
	return planItems({ ...base({ race: { id: race.id, picks: [], choices: {} } }), levels: [{ class: "guerreiro" }] }, lib).filter((i) => i.flags.trpg.plan.startsWith("trait:") || i.flags.trpg.plan.startsWith("attack:trait/")).map((i) => marked(strip(i), "trait", race));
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
		for (const i of planItems({ ...base(), levels }, lib)) {
			const key = i.flags.trpg.plan; if (!key.startsWith(`feature:${cls.id}/`) || seen.has(key)) continue;
			const out = marked(strip(i), "feature", cls); out.system.requirements = `${cls.name}, ${n}º nível`; out.flags.trpg.compendio.level = n;
			const f = cls.features.find((x) => key === `feature:${cls.id}/${x.id}`), options = f?.choice?.options ?? [];
			if (options.length) out.system.description.value += `<p><strong>Opções:</strong></p><ul>${options.map((o) => `<li><strong>${esc(o.name)}.</strong> ${esc(o.summary ?? "")}</li>`).join("")}</ul>`;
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
	for (const i of catalog) for (const d of cartItems({ [i.id]: 1 }, catalog, lib)) if (!out.itens.some((x) => x.data.name === d.name)) put("itens", i.group, marked(strip(d), "item", i));
	if (draft) for (const c of (lib.creatures ?? []).filter(PC)) put("criaturas", { animal: "Animais", construto: "Construtos", espirito: "Espíritos", humanoid: "Humanoides", monstro: "Monstros", mortoVivo: "Mortos-vivos" }[c.type] ?? "Outras", creatureData(c, lib, { draft, sizes, bookName: bookName(c) }));
	return out;
}
