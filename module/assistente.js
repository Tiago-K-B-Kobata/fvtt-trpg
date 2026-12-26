/**
 * Lógica dos assistentes de criar personagem e subir de nível, sem tela e sem Foundry: o que cada escolha oferece, trocar
 * de ideia, limpar o que deixou de valer e sugerir o que falta. O plano segue o formato de module/plano-ficha.js.
 * Testado em trpg-preview/test/assistente.test.mjs.
 */
import { RACE_MODELS } from "./modelos.js";
import { collectEffects } from "./efeitos.js";
import { planItems } from "./ficha-itens.js";
import { ABILITY_NAMES, SKILL_NAMES, availableOptions, canRepeatFeat, resolveVariants, sameAs, unmetRequirements } from "./livros.js";
import { LANGUAGES, MAX_LEVEL, featChoices, fillLevel, heroFor, levelNeeds, magicOf, planState, raceOf, spellsOf } from "./plano-ficha.js";
import { sizeModifiers } from "./rules.js";

export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
/** Custo de cada valor nos 20 pontos (Básico, p. 16). */
const POINTS = { 7: -4, 8: -2, 9: -1, 10: 0, 11: 1, 12: 2, 13: 3, 14: 4, 15: 6, 16: 8, 17: 11, 18: 14 };
export const POINT_BUDGET = 20;
export const ELITE = [17, 15, 13, 12, 10, 8];
const mod = (v) => Math.floor((v - 10) / 2);
const slug = (s) => String(s).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const allSkills = Object.keys(SKILL_NAMES).filter((id) => !id.endsWith("*"));
const inList = (rules, id) => !rules || rules.some((r) => (r.endsWith("*") ? id.startsWith(r.slice(0, -1)) : r === id));

/* -------------------------------------------- */
/*  Dados                                       */
/* -------------------------------------------- */

/** Junta os arquivos dos livros, completa as variantes de classe e acrescenta as listas de armas e armaduras da Forja. */
export function prepareLibrary(files) {
	const { allies, more, ...books } = files;
	// Outros livros: entram depois do Básico, com o nome do livro em cada item. Repetido: vale a versão conferida do Básico
	for (const b of more ?? []) for (const k of ["feats", "classes", "races", "models", "creatures"]) if (b[k]?.length) {
		const have = new Set((books[k] ?? []).map((x) => x.id));
		books[k] = [...(books[k] ?? []), ...b[k].filter((x) => !have.has(x.id)).map((x) => ({ ...x, book: b.book, bookName: x.bookName ?? b.bookName }))];
	}
	// Animais de familiar dos especialistas: a ficha do bicho precisa conhecê-los
	const pets = (more ?? []).flatMap((b) => (b.familiars ?? []).map((x) => ({ ...x, book: b.book })));
	const kinds = pets.length ? allies?.races?.find((r) => r.id === "familiar")?.traits.find((t) => t.id === "especie")?.options : null;
	if (kinds) kinds.push(...pets.filter((p) => !kinds.some((k) => k.id === p.id)));
	for (const b of more ?? []) if (b.allies && allies) for (const k of ["races", "classes"]) allies[k] = [...allies[k], ...b.allies[k].filter((x) => !allies[k].some((y) => y.id === x.id)).map((x) => ({ ...x, book: b.book }))];
	const magic = (more ?? []).flatMap((b) => (b.items ?? []).map((x) => ({ ...x, book: b.book })));
	if (magic.length && books.treasure) books.treasure = { ...books.treasure, items: [...books.treasure.items, ...magic] };
	files = { ...files, ...books, more: undefined };
	// Aliados (companheiro, montaria, familiar) usam o mesmo motor; `ally` os tira das listas do jogador
	files = { ...books, classes: [...resolveVariants(files.classes), ...(allies?.classes ?? [])], races: [...files.races, ...(allies?.races ?? [])], models: [...(files.models ?? []), ...(allies?.models ?? []), ...RACE_MODELS] };
	if (!files.forge) return files;
	const fromForge = (list) => list.filter((b) => !b.monstruosa).map((b) => ({ id: b.id, name: b.nome, category: b.categoria }));
	return { ...files, weapons: fromForge(files.forge.armas.base), armors: fromForge(files.forge.armaduras.base) };
}

/** Quanto custam os valores nos 20 pontos; null se algum sai da tabela (7 a 18). */
export function pointCost(abilities) {
	let sum = 0;
	for (const k of ABILITIES) {
		if (POINTS[abilities[k]] === undefined) return null;
		sum += POINTS[abilities[k]];
	}
	return sum;
}

/** 4d6, tira o menor. */
export const dropLowest = (rolls) => rolls.reduce((a, b) => a + b, 0) - Math.min(...rolls);

/** Conjunto que o livro deixa rolar de novo: modificadores somam 0 ou menos, ou o maior valor é 13 ou menos. */
export const isWeakSet = (values) => values.reduce((s, v) => s + mod(v), 0) <= 0 || Math.max(...values) <= 13;

/* -------------------------------------------- */
/*  Ler e gravar cada escolha                   */
/* -------------------------------------------- */

const [WHERE, INNER] = [(key) => key.split(":")[0], (key) => key.slice(key.indexOf(":") + 1)];

/** Escolhas já feitas para uma pendência, como lista. */
export function getPicks(plan, index, key) {
	const l = plan.levels[index];
	switch (WHERE(key)) {
		case "ability": return l.ability ? [l.ability] : [];
		case "feats": case "skills": case "spells": case "cantrips": return l[key] ?? [];
		case "race-feats": return l.raceFeats?.[key] ?? [];
		case "race-skills": return l.raceSkills ?? [];
		case "race": return plan.race.choices[INNER(key)] ? [plan.race.choices[INNER(key)]] : [];
		case "multiclass": return l.multiclass ? [l.multiclass.skill ?? l.multiclass.feat] : [];
		case "class": return l.picks?.[INNER(key)] ?? [];
		case "feat": return l.featPicks?.[INNER(key)] ?? [];
		case "advance": return l.advance?.[INNER(key)] ?? [];
		case "more-spells": return l.moreSpells?.[INNER(key)] ?? [];
		case "choice": return l.choices?.[INNER(key)] ? [l.choices[INNER(key)]] : [];
		default: return [];
	}
}

const omit = (o, k) => Object.fromEntries(Object.entries(o ?? {}).filter(([x]) => x !== k));
const nested = (o, k, v) => { const out = v.length ? { ...o, [k]: v } : omit(o, k); return Object.keys(out).length ? out : undefined; };

function setPicks(plan, index, key, list) {
	const l = plan.levels[index];
	const inner = INNER(key);
	if (WHERE(key) === "race") return { ...plan, race: { ...plan.race, choices: list.length ? { ...plan.race.choices, [inner]: list[0] } : omit(plan.race.choices, inner) } };
	const patch = {
		ability: () => ({ ability: list[0] }),
		"race-feats": () => ({ raceFeats: nested(l.raceFeats, key, list) }),
		"race-skills": () => ({ raceSkills: list.length ? list : undefined }),
		multiclass: () => ({ multiclass: list.length ? (list[0].id ? { feat: list[0] } : { skill: list[0] }) : undefined }),
		class: () => ({ picks: nested(l.picks, inner, list) }),
		feat: () => ({ featPicks: nested(l.featPicks, inner, list) }),
		advance: () => ({ advance: nested(l.advance, inner, list) }),
		"more-spells": () => ({ moreSpells: nested(l.moreSpells, inner, list) }),
		choice: () => ({ choices: nested(l.choices, inner, list)}),
	}[WHERE(key)]?.() ?? { [key]: list.length ? list : undefined };
	if (WHERE(key) === "choice" && list.length) patch.choices = { ...l.choices, [inner]: list[0] };
	const next = Object.fromEntries(Object.entries({ ...l, ...patch }).filter(([, v]) => v !== undefined));
	return { ...plan, levels: plan.levels.map((x, i) => (i === index ? next : x)) };
}

const idOf = (v) => v?.id ?? v;
/** Talento da lista de uma classe: nome, ou { name, choice } quando a classe já diz qual arma. */
const featId = (x) => slug(x.name ?? x);
const isFeatNeed = (n) => n.kind === "feat";

/* -------------------------------------------- */
/*  O que dá para escolher                      */
/* -------------------------------------------- */

/**
 * Opções de uma pendência. `warnings` só avisa (pré-requisito); `blocked` diz por que não dá para marcar.
 * @returns {{id, name, summary, warnings: string[], blocked: string, picked: boolean, choice?, choices?, type?, circle?, page?}[]}
 */
/** Opções de um talento já marcado. Treino em Perícia treina a própria escolha: ela é conferida como se ainda não estivesse escolhida. */
function choicesOf(f, plan, lib, index, key, mine, state) {
	if (f.choice !== "untrained" || !mine?.choice) return featChoices(f, lib, state);
	const without = getPicks(plan, index, key).map((p) => (idOf(p) === f.id && p.choice === mine.choice ? { id: f.id } : p));
	return featChoices(f, lib, planState(setPicks(plan, index, key, without), lib, index + 1));
}

export function needOptions(plan, lib, index, need) {
	const picks = getPicks(plan, index, need.key);
	const picked = new Set(picks.map(idOf));
	const state = planState(plan, lib, index + 1);
	const opt = (o) => ({ summary: "", warnings: [], blocked: "", picked: picked.has(o.id), ...o });
	const skill = (id) => opt({ id, name: SKILL_NAMES[id], summary: "", blocked: state.skills.includes(id) && !picked.has(id) ? "Você já é treinado" : "" });
	const feat = (f, hero) => {
		const mine = picks.find((p) => idOf(p) === f.id);
		return opt({
			id: f.id, name: f.name, summary: f.summary, type: f.type, page: f.page, book: f.bookName ?? "Módulo Básico", ...(f.within ? { own: true } : {}),
			warnings: unmetRequirements(f, hero, { feats: lib.feats, deities: lib.deities, choice: mine?.choice }).filter((r) => f.choice && !mine?.choice ? !(r.requirement.same || r.requirement.skill === "choice" || r.requirement.worshipper) : true).map((r) => r.text),
			blocked: f.firstLevel && index > 0 ? "Disponível apenas no 1º nível" : mine || f.repeat === "choice" || canRepeatFeat(f, state.feats) ? "" : "Você já tem",
			firstLevel: !!f.firstLevel,
			...(f.choice ? { choices: choicesOf(f, plan, lib, index, need.key, mine, state), choice: mine?.choice ?? "" } : {}),
		});
	};
	switch (need.kind) {
		case "ability": return ABILITIES.map((id) => { const now = state.abilities[id] - (picked.has(id) ? 1 : 0); return opt({ id, name: ABILITY_NAMES[id], summary: `${now} → ${now + 1}${mod(now + 1) > mod(now) ? ` (modificador ${mod(now + 1) >= 0 ? "+" : ""}${mod(now + 1)})` : ""}` }); });
		case "feat": { const hero = heroFor(plan, lib, index + 1); return lib.feats.filter((f) => (picked.has(f.id) || ((!f.within || (need.types?.includes("magia") && f.within === plan.levels[index]?.class)) && !f.hidden && !lib.off?.has(f.book) && (need.types || !["desvantagem", "epico"].includes(f.type) || hero.level >= 20))) && (!need.types || need.types.includes(f.type))).map((f) => feat(f, hero)); }
		case "feat-choice": return featChoices(need.source, lib, state).map(opt);
		case "skill":
			if (need.feature || need.key.startsWith("feat:")) return allSkills.filter((id) => need.key.startsWith("feat:") || state.skills.includes(id)).map((id) => opt({ id, name: SKILL_NAMES[id], blocked: !picked.has(id) && state.featPicks.some((p) => p.kind === "skill" && p.feat === need.source?.id && p.id === id) ? "Já escolhida neste talento" : "" }));
			return allSkills.filter((id) => inList(need.list, id)).map(skill);
		case "skill-or-feat": {
			const hero = heroFor(plan, lib, index + 1);
			const given = need.feats.flatMap((x) => { const f = lib.feats.find((y) => y.id === featId(x)); return f ? [{ ...feat(f, hero), ...(x.choice ? { choices: undefined, choice: x.choice, summary: `${f.summary} (${x.choice})` } : {}), group: "Talento" }] : []; });
			return [...allSkills.filter((id) => inList(need.list, id)).map((id) => ({ ...skill(id), group: "Perícia" })), ...given];
		}
		case "race-option": return need.options.map((o) => opt({ ...o, summary: need.source.options?.find((x) => x.id === o.id)?.summary ?? "" }));
		case "option": case "boost": {
			const have = pickedBefore(plan, index, need.key.replace(/\+$/, ""), need.kind === "boost");
			const all = need.source.choice.options;
			if (need.kind === "boost") return all.filter((o) => have.includes(o.id)).map((o) => opt({ id: o.id, name: o.name, summary: `+${need.source.boost.value} no bônus` }));
			const free = availableOptions(need.source, state.classes[plan.levels[index].class], [...have, ...picks]);
			return all.map((o) => {
				const twin = sameAs(need.source, o, [...have, ...picks]);
				const why = have.includes(o.id) && !o.repeat ? "Você já tem" : twin && !picked.has(o.id) ? `Já tem ${twin.name}` : free.includes(o) || picked.has(o.id) ? "" : `Precisa de ${[o.requires?.level ? `nível ${o.requires.level}` : "", ...[o.requires?.options ?? []].flat().map((id) => all.find((x) => x.id === id)?.name ?? id)].filter(Boolean).join(" e ")}`;
				return opt({ id: o.id, name: o.name, summary: o.summary ?? "", blocked: why });
			});
		}
		case "deity": return lib.deities.filter((d) => !need.among || need.among.includes(d.name)).map((d) => opt({ id: d.id, name: d.name, summary: d.title, powers: d.powers, page: d.page }));
		case "advance": return need.options.map((id) => opt({ id, name: lib.classes.find((c) => c.id === id)?.name ?? id, summary: "PM, nível de magia e magias novas crescem nesta classe." }));
		case "language": return LANGUAGES.map((id) => opt({ id, name: id }));
		case "spell": {
			const lists = need.lists ?? (need.caps ? Object.keys(need.caps) : spellLists(plan, lib, index, need));
			const max = need.circle ?? 1;
			const exact = max === 0 || !!need.feature;
			// Magia de talento entra na classe que a lança: conta o que essa classe e os outros talentos já deram
			const owners = need.caps ? [...new Set(Object.values(need.caps).map((c) => c.classId))] : [need.classId ?? plan.levels[index].class];
			const known = new Set([...plan.levels.flatMap((l, i) => owners.flatMap((id) => spellsOf(l, id)).filter((id) => i !== index || !picked.has(id))), ...(need.caps ? state.featPicks.filter((p) => p.kind === "spell" && !picked.has(p.id)).map((p) => p.id) : [])]);
			return (lib.spells ?? []).flatMap((s) => {
				const circles = lists.flatMap((k) => { const c = s.lists?.[k]; return c !== undefined && c !== null && (need.caps ? c <= need.caps[k].max : exact ? c === max : c >= 1 && c <= max) ? [c] : []; });
				return circles.length ? [opt({ id: s.id, name: s.name, summary: wholeText(s.summary), book: s.book, circle: Math.min(...circles), school: s.descriptor ?? "", blocked: known.has(s.id) ? "Você já conhece" : "" })] : [];
			}).sort((a, b) => b.circle - a.circle || a.name.localeCompare(b.name, "pt-BR"));
		}
		default: return [];
	}
}

/** Resumo cortado no meio da frase ganha reticências na última palavra inteira. */
const wholeText = (t = "") => (/[.!?…)”"]$/.test(t.trim()) || !t ? t : `${t.trim().replace(/[\s,;:–-]*\S*$/, "")}…`);

/** Listas de magia da classe do nível (as escolhas de talento sem lista própria aceitam as duas). */
function spellLists(plan, lib, index, need) {
	if (need.key.startsWith("feat:")) return ["arcana", "divina"];
	const id = need.classId ?? plan.levels[index].class;
	return (id && magicOf(plan, lib, id, index + 1)?.lists) || ["divina"];
}

/** Opções da mesma habilidade escolhidas antes deste nível (ou até ele). */
function pickedBefore(plan, index, key, including = false) {
	const cls = plan.levels[index].class;
	return plan.levels.slice(0, index + (including ? 1 : 0)).filter((l) => l.class === cls).flatMap((l) => l.picks?.[INNER(key)] ?? []).map(idOf);
}

/* -------------------------------------------- */
/*  Mudar                                       */
/* -------------------------------------------- */

/** Marca ou desmarca. Escolha única troca; no limite, a nova não entra. */
export function togglePick(plan, lib, index, key, value, choice) {
	const need = levelNeeds(plan, lib, index).find((n) => n.key === key);
	if (!need) return plan;
	const picks = [...getPicks(plan, index, key)];
	const at = picks.findIndex((p) => idOf(p) === value);
	const isFeat = isFeatNeed(need) || (need.kind === "skill-or-feat" && !SKILL_NAMES[value]);
	choice ||= isFeat ? need.feats?.find((x) => x.choice && featId(x) === value)?.choice : undefined;
	const entry = isFeat ? { id: value, ...(choice ? { choice } : {}) } : value;
	if (at >= 0) picks.splice(at, 1);
	else if (need.count === 1) picks.splice(0, picks.length, entry);
	else if (picks.length < need.count) picks.push(entry);
	else return plan;
	return cleanPlan(setPicks(plan, index, key, picks), lib);
}

/** Arma, perícia… de um talento já marcado. */
export function setPickChoice(plan, lib, index, key, position, choice) {
	const picks = getPicks(plan, index, key).map((p, i) => (i === position ? { id: idOf(p), ...(choice ? { choice } : {}) } : p));
	return cleanPlan(setPicks(plan, index, key, picks), lib);
}

export function setAbilities(plan, lib, abilities) {
	return cleanPlan({ ...plan, abilities: { ...abilities } }, lib);
}

export function setRace(plan, lib, id) {
	if (plan.race.id === id) return plan;
	return cleanPlan({ ...plan, race: { id, picks: [], choices: {} } }, lib);
}

/** Habilidades em que a raça deixa pôr o bônus. No limite, a nova entra no lugar da mais antiga. */
export function toggleRacePick(plan, lib, ability) {
	const rule = lib.races.find((r) => r.id === plan.race.id)?.abilityChoice;
	if (!rule || rule.except?.includes(ability)) return plan;
	const has = plan.race.picks.includes(ability);
	const picks = has ? plan.race.picks.filter((k) => k !== ability) : [...plan.race.picks, ability].slice(-rule.count);
	return cleanPlan({ ...plan, race: { ...plan.race, picks } }, lib);
}

export function setDeity(plan, lib, id) {
	let next = { ...plan, deity: id };
	next.levels.forEach((l, i) => {
		const n = levelNeeds(next, lib, i).find((x) => x.kind === "deity");
		if (n) next = setPicks(next, i, n.key, needOptions(next, lib, i, n).some((o) => o.id === id) ? [id] : []);
	});
	return cleanPlan(next, lib);
}

export function setLevelClass(plan, lib, index, classId) {
	const l = plan.levels[index];
	if (l.class === classId) return plan;
	const { picks, spells, cantrips, multiclass, choices, advance, moreSpells, ...keep } = l;
	return cleanPlan({ ...plan, levels: plan.levels.map((x, i) => (i === index ? { ...keep, class: classId } : x)) }, lib);
}

/** Muda o nível inicial: os novos repetem a última classe. */
export function setLevelCount(plan, lib, count) {
	const n = Math.max(1, Math.min(MAX_LEVEL, Math.trunc(count) || 1));
	const last = plan.levels.at(-1)?.class ?? lib.classes[0].id;
	const levels = Array.from({ length: n }, (_, i) => plan.levels[i] ?? { class: last });
	return cleanPlan({ ...plan, levels }, lib);
}

/* -------------------------------------------- */
/*  Conferir                                    */
/* -------------------------------------------- */

/** A raça ainda pede habilidades para o bônus? Enquanto pede, a conta usa só o que é fixo. */
export function racePicksMissing(plan, lib) {
	const race = lib.races.find((r) => r.id === plan.race.id);
	return Math.max(0, (race?.abilityChoice?.count ?? 0) - plan.race.picks.length);
}

/** Tira do plano, a partir do nível `from`, o que deixou de valer: excesso, perícia repetida, opção que não existe mais. */
export function cleanPlan(plan, lib, from = 0) {
	for (let index = Math.max(from, plan.adopted ?? 0); index < plan.levels.length; index++) {
		for (let guard = 0; guard < 6; guard++) {
			const before = plan.levels[index];
			const needs = levelNeeds(plan, lib, index);
			const known = new Set(needs.map((n) => n.key));
			let next = { ...plan, levels: plan.levels.map((l, i) => (i === index ? { class: l.class } : l)) };
			let seen = plan; // cada escolha é conferida já sem as que caíram: de duas iguais, uma fica
			for (const n of needs) {
				if (n.key.startsWith("race:")) continue;
				const kept = validPicks(seen, lib, index, n);
				seen = setPicks(seen, index, n.key, kept);
				if (kept.length) next = setPicks(next, index, n.key, kept);
			}
			if (index === 0) next = { ...next, race: { ...next.race, choices: Object.fromEntries(Object.entries(next.race.choices).filter(([k]) => known.has(`race:${k}`))) } };
			const same = JSON.stringify(sortKeys(next.levels[index])) === JSON.stringify(sortKeys(before)) && JSON.stringify(next.race) === JSON.stringify(plan.race);
			if (same) break;
			plan = next;
		}
	}
	return plan;
}
const sortKeys = (o) => (Array.isArray(o) || o === null || typeof o !== "object" ? o : Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])])));

function validPicks(plan, lib, index, need) {
	const picks = getPicks(plan, index, need.key);
	if (!picks.length) return picks;
	let list = picks;
	const others = (key) => plan.levels.slice(0, index + 1).flatMap((l, i) => [
		...(i === index && key === "skills" ? [] : l.skills ?? []), ...(i === index && key === "race-skills" ? [] : l.raceSkills ?? []),
		...(i === index && key === "multiclass" ? [] : l.multiclass?.skill ? [l.multiclass.skill] : []),
	]);
	const unique = (l) => l.filter((v, i) => l.findIndex((x) => idOf(x) === idOf(v)) === i);
	if (["skills", "race-skills"].includes(need.key)) {
		// Em conflito no mesmo nível, a perícia da classe fica e a da raça sai
		const taken = need.key === "skills" ? plan.levels.slice(0, index).flatMap((l) => [...(l.skills ?? []), ...(l.raceSkills ?? []), ...(l.multiclass?.skill ? [l.multiclass.skill] : [])]) : others(need.key);
		list = unique(list).filter((id) => inList(need.list, id) && !taken.includes(id));
	} else if (need.kind === "skill-or-feat") {
		list = list.filter((p) => (p.id ? need.feats.some((x) => featId(x) === p.id) : inList(need.list, p) && !others("multiclass").includes(p)));
	} else if (need.kind === "feat") {
		const state = planState(plan, lib, index + 1);
		list = list.filter((p) => {
			const f = lib.feats.find((x) => x.id === p.id);
			if (!f || (f.firstLevel && index > 0) || (need.types && !need.types.includes(f.type))) return false;
			const mine = state.feats.findIndex((x) => x.id === p.id && x.at === index + 1 && x.choice === p.choice && x.origin !== plan.race.id);
			return canRepeatFeat(f, state.feats.filter((_, i) => i !== mine), p.choice) || (f.choice && !p.choice);
		}).map((p) => { // Foco em Perícia (Intimidação) sem Intimidação: o talento fica, a escolha é pedida de novo
			const f = lib.feats.find((x) => x.id === p.id), options = f.choice && p.choice ? choicesOf(f, plan, lib, index, need.key, p, state) : [];
			const { choice, ...rest } = p;
			return choice && (options.length || f.choice === "skill") && !options.some((o) => o.id === choice) ? rest : p;
		});
	} else if (["option", "boost", "deity", "ability", "race-option", "feat-choice", "advance"].includes(need.kind)) {
		const have = need.kind === "option" ? pickedBefore(plan, index, need.key) : [];
		const cls = need.kind === "option" ? planState(plan, lib, index + 1).classes[plan.levels[index].class] : 0;
		const out = [];
		for (const id of list) {
			const ok = need.kind === "option" ? availableOptions(need.source, cls, [...have, ...out]).some((o) => o.id === id) : needOptions(plan, lib, index, need).some((o) => o.id === id);
			if (ok) out.push(id);
		}
		list = out;
	} else if (need.kind === "spell") {
		const ok = lib.spells ? new Set(needOptions(plan, lib, index, need).filter((o) => !o.blocked).map((o) => o.id)) : null;
		list = unique(list).filter((id) => !ok || ok.has(id));
	} else list = unique(list);
	return list.slice(0, need.count);
}

/** Tudo que ainda falta escolher, na ordem: [{ index, key, kind, missing, … }]. */
export function openNeeds(plan, lib) {
	return plan.levels.flatMap((_, index) => levelNeeds(plan, lib, index).filter((n) => n.missing > 0).map((n) => ({ ...n, index })));
}

/** Preenche o que falta sem mexer no que já foi escolhido. */
export function suggestAll(plan, lib, only = null) {
	for (let guard = 0; guard < 4 && openNeeds(plan, lib).length; guard++) {
		for (let i = 0; i < plan.levels.length; i++) {
			if ((only !== null && i !== only) || (i < (plan.adopted ?? 0) && !plan.ally)) continue;
			const rest = plan.levels.slice(i + 1);
			const part = fillLevel({ ...plan, levels: plan.levels.slice(0, i + 1) }, lib);
			plan = { ...part, levels: [...part.levels, ...rest] };
		}
		plan = cleanPlan(plan, lib);
		if (only !== null) break;
	}
	return plan;
}

/* -------------------------------------------- */
/*  Resumo                                      */
/* -------------------------------------------- */

/** Resumo de uma mudança de ficha: números de antes e depois e a lista de novidades. */
export function summarize(before, after, lib) {
	const className = (id) => lib.classes.find((c) => c.id === id)?.name ?? id;
	const row = (label, a, b) => (a === b ? [] : [{ label, before: a ?? 0, after: b ?? 0 }]);
	const numbers = [
		...row("Nível", before.level, after.level),
		...row("Pontos de vida", before.hp, after.hp),
		...[...new Set([...Object.keys(before.mp), ...Object.keys(after.mp)])].flatMap((id) => row(Object.keys(after.mp).length > 1 ? `PM de ${className(id)}` : "Pontos de magia", before.mp[id] ?? 0, after.mp[id] ?? 0)),
		...row("Bônus base de ataque", before.bab, after.bab),
		...ABILITIES.flatMap((k) => row(ABILITY_NAMES[k], before.abilities[k], after.abilities[k])),
	];
	const key = (f) => `${f.classId}/${f.id}`;
	const old = new Map(before.features.map((f) => [key(f), JSON.stringify(f)]));
	const chosen = (f) => (f.chosen?.length ? ` ${f.chosen.map((o) => o.name).join(", ")}.` : "");
	const news = after.features.filter((f) => old.get(key(f)) !== JSON.stringify(f)).map((f) => ({ name: f.name, text: `${f.summary ?? ""}${chosen(f)}`, kind: old.has(key(f)) ? "melhorou" : "novo" }));
	const count = (list, f) => list.filter((x) => x.id === f.id && x.choice === f.choice).length;
	const seen = new Set();
	for (const f of after.feats) {
		const id = `${f.id}|${f.choice}`;
		if (seen.has(id) || count(after.feats, f) <= count(before.feats, f)) continue;
		seen.add(id);
		const def = lib.feats.find((x) => x.id === f.id);
		if (def) news.push({ name: `${def.name}${f.choice ? ` (${SKILL_NAMES[f.choice] ?? lib.deities.find((d) => d.id === f.choice)?.name ?? lib.spells?.find((s) => s.id === f.choice)?.name ?? def.options?.find((o) => o.id === f.choice)?.name ?? f.choice})` : ""}`, text: def.summary, kind: "talento" });
	}
	for (const id of after.skills.filter((s) => !before.skills.includes(s))) news.push({ name: SKILL_NAMES[id], text: "Perícia treinada.", kind: "perícia" });
	for (const id of after.spells.filter((s) => !before.spells.includes(s))) { const s = lib.spells?.find((x) => x.id === id); news.push({ name: s?.name ?? id, text: "Magia conhecida.", kind: "magia" }); }
	return { numbers, news };
}

/* -------------------------------------------- */
/*  Ficha ao lado                               */
/* -------------------------------------------- */

/** Números prontos da ficha do plano (os mesmos que a ficha vai mostrar, sem equipamento). */
/** gear: itens vestidos que mudam bônus (o gerador de NPC passa; na criação a mochila ainda está vazia). */
export function previewSheet(plan, lib, gear = []) {
	const s = planState(plan, lib);
	const items = [...planItems(plan, lib), ...gear];
	const fx = collectEffects({ items: items.map((i, n) => ({ ...i, id: String(n), flags: i.flags })), effects: [], system: { details: { level: s.level }, abilities: Object.fromEntries(ABILITIES.map((k) => [k, { mod: s.mods[k] }])) } });
	const half = Math.floor(s.level / 2);
	const race = raceOf(plan, lib);
	const save = (id, key) => s.mods[key] + half + fx.sum(["all", "save", `save.${id}`]).total;
	const size = sizeModifiers(race?.size ?? "med");
	return {
		state: s,
		race: race?.name ?? "",
		classes: Object.entries(s.classes).map(([id, n]) => ({ id, n, name: lib.classes.find((c) => c.id === id)?.name ?? id })),
		blanks: plan.levels.filter((l) => !l.class).length,
		hp: s.hp,
		mp: Object.entries(s.mp).map(([id, value]) => ({ id, value, name: lib.classes.find((c) => c.id === id)?.name ?? id })),
		bab: s.bab,
		ac: 10 + half + s.mods.dex + (size.ac ?? 0) + fx.sum(["ac"]).total,
		saves: { Fortitude: save("fortitude", "con"), Reflexos: save("reflex", "dex"), Vontade: save("will", "wis") },
		speed: (race?.speed ?? 9) + fx.sum(["speed", "speed.walk"]).total,
	};
}
