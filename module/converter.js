/**
 * Ficha montada à mão → ficha que o assistente entende: reconhece o que já está nela, guarda como plano e mostra, linha
 * por linha, o que difere do livro. Nada muda sem a pessoa marcar. Puro, sem Foundry; testado em
 * trpg-preview/test/converter.test.mjs.
 *
 * O plano ganha `adopted: n`: os n primeiros níveis já estavam prontos, então não cobram escolha nem são desfeitos.
 */
import { ALIGNMENTS, planItems } from "./ficha-itens.js";
import { ABILITY_NAMES, SKILL_NAMES } from "./livros.js";
import { MAX_LEVEL, castLevels, newPlan, planState } from "./plano-ficha.js";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
/** "Fúria 2/dia" e "Devoto: Khalmyr" → nome da habilidade. */
const bare = (s) => norm(s).replace(/\s*[:(].*$/, "").replace(/\s+[+−-]?\d.*$/, "").trim();
const inside = (s) => String(s ?? "").match(/\(([^)]+)\)\s*$/)?.[1]?.trim() ?? "";
const BAB = { low: "Baixo", med: "Médio", high: "Alto", none: "Nenhum" };
const MODES = { prepared: "Preparadas", spontaneous: "Espontâneas" };
/** Habilidade de cada perícia no livro. */
const BOOK_SKILLS = Object.fromEntries(Object.entries({
	str: ["ath"], dex: ["acr", "cav", "fur", "init", "lad"], cha: ["ani", "atu", "obinf", "dip", "eng", "inti", "jog"], wis: ["cur", "intu", "mdt", "prc", "sur"], int: ["ide"],
}).flatMap(([k, l]) => l.map((id) => [id, k])));
const skillAbility = (id) => BOOK_SKILLS[id] ?? (/^(con|ofi)[A-Z]/.test(id) ? "int" : null);
/** Erros que a versão antiga do sistema gravava sozinha: já vêm marcados. */
const OLD_BUGS = { ani: "wis", obinf: "int" };

const get = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const flatten = (o, prefix = "") => Object.entries(o ?? {}).flatMap(([k, v]) => (isObject(v) && Object.keys(v).length ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));
const isEmpty = (v) => v === undefined || v === null || v === "" || v === 0 || v === false || (Array.isArray(v) && !v.length) || (isObject(v) && !Object.keys(v).length);

/**
 * Lê a ficha e monta a proposta.
 * @param {{system, flags, items: object[]}} doc  dados de origem (toObject)
 * @returns {null | {problem: string} | {plan, tags: {_id, key}[], rows: object[], unknown: string[], outside: string[]}}
 *   rows: { id, kind: "fix"|"auto", label, before, after, on, actor?, item? }
 *   unknown: talentos e habilidades que os livros ligados não têm; outside: classes que os livros não têm
 */
export function convert(doc, lib) {
	const classItems = doc.items.filter((i) => i.type === "class" && (parseInt(i.system.levels) || 0) > 0);
	if (!classItems.length) return null;
	const total = classItems.reduce((n, i) => n + parseInt(i.system.levels), 0);
	if (total > MAX_LEVEL) return { problem: `A ficha soma ${total} níveis e o livro vai até ${MAX_LEVEL}. Acerte os níveis das classes e tente de novo.` };

	const feats = doc.items.filter((i) => i.type === "feat");
	const race = lib.races.find((r) => norm(r.name) === norm(doc.system.details?.race));
	const alignment = Object.keys(ALIGNMENTS).find((k) => norm(ALIGNMENTS[k]) === norm(doc.system.details?.alignment)) ?? "tn";
	const deity = lib.deities.find((d) => norm(d.name) === norm(doc.flags?.trpg?.deity))?.id ?? "";
	const plan = newPlan({ race: { id: race?.id ?? "" }, abilities: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, alignment, deity });
	plan.adopted = total;

	const outside = [];
	const classOf = new Map();
	const used = new Set();
	for (const i of classItems) {
		const cls = lib.classes.find((c) => (c.id === i.flags?.trpg?.livro?.id || norm(c.name) === norm(i.name)) && !used.has(c.id));
		if (cls) { used.add(cls.id); classOf.set(i._id, cls); } else outside.push(i.name);
		for (let n = parseInt(i.system.levels); n > 0; n--) plan.levels.push(cls ? { class: cls.id } : { class: null, other: i.name });
	}
	const first = plan.levels[0];

	// Talentos: os que a classe ou a raça já dão não entram de novo
	const given = planState(plan, lib).feats.map((f) => f.id);
	for (const i of feats) {
		const feat = lib.feats.find((f) => norm(f.name) === norm(i.name)) ?? lib.feats.find((f) => f.choice && norm(f.name) === bare(i.name));
		if (!feat) continue;
		const at = given.indexOf(feat.id);
		if (at >= 0) { given.splice(at, 1); continue; }
		const choice = i.flags?.trpg?.choice || inside(i.name);
		(first.feats ??= []).push({ id: feat.id, ...(feat.choice && choice ? { choice: choiceId(feat, choice, lib) } : {}) });
	}
	const trained = Object.entries(doc.system.skills ?? {}).filter(([id, s]) => Number(s?.value) > 0 && SKILL_NAMES[id]).map(([id]) => id);
	if (trained.length) first.skills = trained;

	// Magias: na classe marcada, senão na primeira classe do livro que tem a lista da magia
	const casters = Object.keys(castLevels(plan, lib)).map((id) => lib.classes.find((c) => c.id === id));
	for (const i of doc.items.filter((x) => x.type === "spell")) {
		const spell = lib.spells?.find((s) => norm(s.name) === norm(i.name));
		if (!spell) continue;
		const owner = casters.find((c) => c.id === i.flags?.trpg?.classId) ?? casters.find((c) => c.magic?.lists.some((k) => spell.lists?.[k] !== undefined));
		const level = owner && plan.levels.find((l) => l.class === owner.id);
		if (level && !level.spells?.includes(spell.id)) (level.spells ??= []).push(spell.id);
	}

	// Valores-base: o que falta para a conta do plano dar o que está na ficha
	const state = planState(plan, lib);
	for (const k of Object.keys(plan.abilities)) plan.abilities[k] = (Number(doc.system.abilities?.[k]?.value) || 0) - state.abilities[k];

	// Cada item da ficha com o item do plano que ele representa
	const book = planItems(plan, lib);
	const free = new Set(doc.items.map((i) => i._id));
	const tags = [];
	const pair = (b, test) => { const i = doc.items.find((x) => free.has(x._id) && x.type === b.type && test(x)); if (i) { free.delete(i._id); tags.push({ _id: i._id, key: b.flags.trpg.plan, book: b, item: i }); } return !!i; };
	for (const b of book.filter((x) => x.type === "class")) pair(b, (i) => classOf.get(i._id)?.id === b.flags.trpg.plan.slice(6));
	const rest = book.filter((b) => b.type !== "class" && !(b.type !== "spell" && pair(b, (i) => norm(i.name) === norm(b.name))));
	for (const b of rest) pair(b, (i) => (b.type === "spell" ? norm(i.name) === norm(b.name) : b.type === "feat" && !!bare(i.name) && bare(i.name) === bare(b.name)));

	const rows = [];
	const row = (kind, id, label, before, after, patch, on = true) => rows.push({ id: `${kind}:${id}`, kind, label, before, after, on, ...patch });
	for (const { _id, book: b, item } of tags) {
		if (b.type === "class") {
			const fix = (path, name, words) => { const [x, y] = [get(item, path), get(b, path)]; if (y && x !== y) row("fix", `${_id}/${path}`, `${item.name}: ${name}`, words[x] ?? "Não definido", words[y] ?? y, { item: { _id, [path]: y } }); };
			fix("system.bab", "bônus de ataque", BAB);
			if (get(b, "system.spellcasting.progression") === "full") {
				fix("system.spellcasting.ability", "habilidade das magias", ABILITY_NAMES);
				if (get(item, "system.spellcasting.progression") === "none") row("fix", `${_id}/magia`, `${item.name}: lança magias`, "Não", "Sim", { item: { _id, "system.spellcasting.progression": "full" } });
			}
			fix("flags.trpg.castingMode", "magias", MODES);
			continue;
		}
		const f = b.flags.trpg;
		if (b.type !== "feat" || item.flags?.trpg?.fx?.length || !(f.fx?.length || f.toggle || f.threat || f.finesse || f.buff || Object.keys(f.sets ?? {}).length || b.system.uses || b.system.damage || b.system.formula)) continue;
		const patch = { _id };
		for (const [path, v] of flatten({ system: b.system, flags: b.flags })) {
			if (path === "flags.trpg.plan" || (path !== "system.description.value" && /^system\.(description|source|type|requirements)/.test(path))) continue;
			if (isEmpty(get(item, path)) && !isEmpty(v)) patch[path] = v;
		}
		row("auto", _id, item.name, "Só texto", f.toggle ? "Liga e desliga na ficha" : f.fx?.length || f.threat || f.finesse ? "Entra na conta" : "Pronto para usar", { item: patch });
	}
	for (const [id, s] of Object.entries(doc.system.skills ?? {})) {
		const right = skillAbility(id);
		if (!right || !s?.ability || s.ability === right) continue;
		row("fix", `skill/${id}`, `${SKILL_NAMES[id] ?? id}: habilidade`, ABILITY_NAMES[s.ability] ?? s.ability, ABILITY_NAMES[right], { actor: { [`system.skills.${id}.ability`]: right } }, OLD_BUGS[id] === s.ability);
	}
	const unknown = feats.filter((i) => free.has(i._id)).map((i) => i.name);
	return { plan, tags: tags.map(({ _id, key, book: b }) => ({ _id, key, livro: b.flags.trpg.livro })), rows, unknown, outside };
}

/** A escolha escrita à mão, no código do livro quando existe. */
function choiceId(feat, text, lib) {
	const t = norm(text);
	const hit = { skill: Object.entries(SKILL_NAMES).map(([id, name]) => ({ id, name })), deity: lib.deities, spell: lib.spells }[feat.choice === "untrained" ? "skill" : feat.choice] ?? feat.options ?? [];
	return hit.find((x) => norm(x.name) === t || x.id === text)?.id ?? text;
}

/**
 * O que gravar: o plano, as marcas e só as linhas escolhidas, com uma cópia do que havia para poder voltar.
 * @param {string[]} chosen  ids das linhas marcadas
 */
export function conversionChanges(doc, { plan, tags, rows }, chosen) {
	const on = rows.filter((r) => chosen.includes(r.id));
	const actor = { "flags.trpg.plano": JSON.stringify(plan), ...Object.assign({}, ...on.map((r) => r.actor ?? {})) };
	const byItem = new Map(tags.map(({ _id, key, livro }) => [_id, { _id, "flags.trpg.plan": key, ...(livro ? { "flags.trpg.livro": livro } : {}) }]));
	for (const { item } of on) if (item) Object.assign(byItem.get(item._id) ?? byItem.set(item._id, {}).get(item._id), item);
	const update = [...byItem.values()];
	const old = (source, patch) => Object.fromEntries(Object.keys(patch).filter((k) => k !== "_id").map((k) => [k, get(source, k) ?? null]));
	const backup = { actor: old(doc, actor), items: update.map((u) => ({ _id: u._id, ...old(doc.items.find((i) => i._id === u._id), u) })) };
	actor["flags.trpg.antesConversao"] = JSON.stringify(backup);
	return { actor, update, create: [], delete: [] };
}

/** Volta ao que era antes da conversão, ou null se não dá (já subiu de nível depois). */
export function revertChanges(doc) {
	const parse = (raw) => { try { return JSON.parse(raw); } catch { return null; } };
	const backup = parse(doc.flags?.trpg?.antesConversao);
	const plan = parse(doc.flags?.trpg?.plano);
	if (!backup || !plan?.adopted || plan.levels.length > plan.adopted) return null;
	const here = new Set(doc.items.map((i) => i._id));
	return { actor: { ...backup.actor, "flags.trpg.antesConversao": null }, update: backup.items.filter((i) => here.has(i._id)), create: [], delete: [] };
}

/** Números que o jogador confere: { "PV máximo": 47, … }. Recebe a ficha calculada. */
export function sheetNumbers(actor) {
	const s = actor.system;
	const n = (v) => Number(v) || 0;
	return {
		"PV máximo": n(s.attributes?.hp?.max), "PM máximo": n(s.attributes?.mp?.max), "Bônus base de ataque": n(s.attributes?.bab?.total), CA: n(s.attributes?.ac?.value),
		Fortitude: n(s.saves?.fortitude?.save), Reflexos: n(s.saves?.reflex?.save), Vontade: n(s.saves?.will?.save), Deslocamento: n(s.attributes?.movement?.walk),
		...Object.fromEntries(Object.entries(ABILITY_NAMES).map(([k, name]) => [name, n(s.abilities?.[k]?.effectiveValue ?? s.abilities?.[k]?.value)])),
		...Object.fromEntries(Object.entries(s.skills ?? {}).filter(([id]) => SKILL_NAMES[id]).map(([id, x]) => [SKILL_NAMES[id], n(x.total)])),
	};
}
/** Só o que muda: [{ label, before, after }]. */
export const numberChanges = (a, b) => Object.keys(b).filter((k) => a[k] !== b[k]).map((label) => ({ label, before: a[label], after: b[label] }));
