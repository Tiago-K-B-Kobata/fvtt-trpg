/**
 * Plano da ficha: tudo que o jogador escolheu, nível por nível. A ficha é calculada a partir dele, então subir de nível é
 * acrescentar um nível ao plano e desfazer é tirar o último. Puro, sem Foundry; testado em
 * trpg-preview/test/plano-ficha.test.mjs.
 *
 * Plano: { v, race: { id, picks, choices }, abilities, alignment, deity, levels }
 * Nível: { class: id | null, ability?, feats?: [{id, choice}], picks?: { habilidade: [ids] }, skills?, multiclass?: {skill}|{feat},
 *          spells?, cantrips?, featPicks?: { talento: [ids] },
 *          moreSpells?: { classe: [ids] }, advance?: { advance|arcana|divina: [classe] } (prestígio que soma níveis de magia numa classe de antes),
 *          choices?: { talento: escolha } (talento que a classe dá sem dizer a arma, perícia…) }; no 1º ainda raceSkills e raceFeats. class null = nível em branco (regra da casa "ND +1"):
 *          conta no nível de personagem, mas não dá PV, PM, BBA nem habilidade.
 * Ficha feita à mão (module/converter.js): `adopted` = quantos níveis já estavam prontos; eles não pedem escolha. Nível com
 *          `other` = classe que os livros não têm.
 * Biblioteca: { races, classes, feats, deities } (arquivos de data/livros e da casa, no mesmo formato).
 */
import { SKILL_NAMES, availableOptions, canRepeatFeat, classBab, classFeatures, classGains, expandClass, formulaValue, maxCircle, raceAbilities, raceTraits, requirementList, unmetRequirements } from "./livros.js";

export const MAX_LEVEL = 20;
const PT = { str: "for", dex: "des", con: "con", int: "int", wis: "sab", cha: "car" };
const modOf = (v) => Math.floor((v - 10) / 2);
const slug = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const asFeat = (f) => (typeof f === "string" ? { id: f } : f);

export function newPlan({ race, abilities, alignment = "tn", deity = "" }) {
	return { v: 1, race: { picks: [], choices: {}, ...race }, abilities: { ...abilities }, alignment, deity, levels: [] };
}
export function withLevel(plan, level) {
	if (plan.levels.length >= MAX_LEVEL) throw new Error(`O personagem já está no ${MAX_LEVEL}º nível.`);
	return { ...plan, levels: [...plan.levels, level] };
}
export function withoutLastLevel(plan) {
	if (!plan.levels.length) throw new Error("Não há nenhum nível para desfazer.");
	if (plan.levels.length <= (plan.adopted ?? 0)) throw new Error(plan.ally ? "O animal já vem do livro neste nível." : "Este nível foi feito à mão: o assistente só desfaz os que ele criou.");
	return { ...plan, levels: plan.levels.slice(0, -1) };
}
const withLast = (plan, patch) => ({ ...plan, levels: [...plan.levels.slice(0, -1), { ...plan.levels.at(-1), ...patch }] });

const find = (list, id, what) => list.find((x) => x.id === id) ?? (() => { throw new Error(`${what} não encontrada nos livros ligados: ${id}`); })();

/** Escolhas de uma classe, na ordem dos níveis, até o nível de personagem `upTo`. */
function classChoices(plan, classId, upTo) {
	const out = {};
	for (const l of plan.levels.slice(0, upTo)) if (l.class === classId) for (const [k, v] of Object.entries(l.picks ?? {})) (out[k] ??= []).push(...v);
	return out;
}
const pickIds = (choices) => Object.fromEntries(Object.entries(choices).map(([k, v]) => [k, v.map((x) => x?.id ?? x)]));

/**
 * Escolhas que um talento pede no nível: ao ser recebido (`fresh`) ou num degrau dele. Pego tarde, traz também os degraus
 * que já passaram (p. 108), cada um com a sua chave: "talento@6".
 * @returns {{key:string, at?:number, pick:object}[]}
 */
function featPickRules(feat, at, fresh) {
	const steps = (feat?.steps ?? []).filter((s) => s.pick && (s.at === at || (fresh && s.at < at)));
	return [...steps.map((s) => (s.at === at ? { key: feat.id, pick: s.pick } : { key: `${feat.id}@${s.at}`, at: s.at, pick: s.pick })), ...(fresh && feat?.pick ? [{ key: feat.id, pick: feat.pick }] : [])];
}

/** Magia da classe com as opções escolhidas até o nível `upTo` (pode vir de uma opção, como no ranger). */
export const magicOf = (plan, lib, classId, upTo) => expandClass(find(lib.classes, classId, "Classe"), pickIds(classChoices(plan, classId, upTo))).magic;

/** Magias que o nível deu a esta classe, também as que vieram por uma classe de prestígio. */
export const spellsOf = (l, classId) => [...(l.class === classId ? [...(l.spells ?? []), ...(l.cantrips ?? [])] : []), ...(l.moreSpells?.[classId] ?? [])];
const allSpells = (l) => [...(l.spells ?? []), ...(l.cantrips ?? []), ...Object.values(l.moreSpells ?? {}).flat()];

/**
 * Nível de magia de cada classe conjuradora: os níveis dela mais os que as classes de prestígio somam.
 * @returns {{levels: Object<string,number>, steps: {grown: string[], choose: {key: string, options: string[]}[]}[]}}
 *   steps, por nível de personagem: classes em que o prestígio somou e o que falta (ou deu para) escolher
 */
function castHistory(plan, lib, upTo = plan.levels.length) {
	const cast = {}, count = {}, steps = [];
	const settled = {}; // "numa classe conjuradora": escolhida uma vez, vale para todos os níveis da classe de prestígio
	plan.levels.slice(0, upTo).forEach((l, i) => {
		const step = { grown: [], choose: [] };
		steps.push(step);
		if (!l.class) return;
		const cls = find(lib.classes, l.class, "Classe");
		const n = (count[l.class] = (count[l.class] ?? 0) + 1);
		if (!cls.prestige) { cast[l.class] = (cast[l.class] ?? 0) + 1; return; }
		const { magic, at = "all" } = cls.advances ?? {};
		if (!magic || !(at === "all" || (at === "odd" ? n % 2 : at === "even" ? n % 2 === 0 : [at].flat().includes(n)))) return;
		const kinds = [magic].flat();
		const fits = (kind, id) => { const m = magicOf(plan, lib, id, i + 1); return m && maxCircle(m, cast[id]) >= 0 && (kind === "qualquer" || m.lists.includes(kind)); };
		/** Quantas listas ainda dá para atender sem repetir classe (o bardo serve às duas, mas é uma só). */
		const best = (left, taken) => (left.length ? Math.max(best(left.slice(1), taken), ...Object.keys(cast).filter((id) => !taken.includes(id) && fits(left[0], id)).map((id) => 1 + best(left.slice(1), [...taken, id]))) : 0);
		for (const [at, kind] of kinds.entries()) {
			const rest = kinds.slice(at + 1);
			const able = Object.keys(cast).filter((id) => !step.grown.includes(id) && fits(kind, id));
			const most = Math.max(...able.map((id) => best(rest, [...step.grown, id])));
			const options = able.filter((id) => best(rest, [...step.grown, id]) === most);
			const key = Array.isArray(magic) ? kind : "advance";
			const slot = `${l.class}/${key}`;
			if (options.length > 1 && !(slot in settled)) {
				step.choose.push({ key, kind, options });
				settled[slot] = options.find((o) => o === l.advance?.[key]?.[0]) ?? null;
			}
			const id = slot in settled ? options.find((o) => o === settled[slot]) : options[0];
			if (options.length === 1) settled[slot] ??= options[0];
			if (id) { cast[id] += 1; step.grown.push(id); }
		}
	});
	return { levels: Object.fromEntries(Object.entries(cast).filter(([id]) => magicOf(plan, lib, id, upTo))), steps };
}
/** Nível de magia de cada classe conjuradora, contando o que o prestígio soma: { mago: 8 }. */
export const castLevels = (plan, lib, upTo) => castHistory(plan, lib, upTo).levels;

/** PM que uma opção de classe dá a quem não é conjurador (Truque mágico do ladino): { classe: { lists, key, total } }. */
function optionPools(plan, lib, classes, mods, upTo) {
	const out = {};
	for (const id of Object.keys(classes)) {
		const cls = find(lib.classes, id, "Classe");
		const choices = pickIds(classChoices(plan, id, upTo));
		for (const f of expandClass(cls, choices).features) for (const o of f.choice?.options ?? []) {
			const times = o.mp ? (choices[f.id] ?? []).filter((x) => x === o.id).length : 0;
			if (times) out[id] = { lists: o.pick?.lists ?? ["arcana"], circle: o.pick?.circle ?? 1, key: o.mp.ability, total: Math.max(0, o.mp.base + mods[o.mp.ability]) + times - 1 };
		}
	}
	return out;
}

/** Maior nível de magia que o personagem lança em cada lista, e a classe que lança: { arcana: { max, classId } }. */
export function castableCircles(plan, lib, upTo) {
	const s = planState(plan, lib, upTo);
	const out = {};
	const add = (lists, max, classId) => { for (const k of lists) if (max >= 0 && max > (out[k]?.max ?? -1)) out[k] = { max, classId }; };
	for (const [id, n] of Object.entries(castLevels(plan, lib, upTo))) {
		const { magic } = expandClass(find(lib.classes, id, "Classe"), pickIds(classChoices(plan, id, upTo)));
		add(magic.lists, maxCircle(magic, n), id);
	}
	for (const [id, p] of Object.entries(s.pools)) add(p.lists, p.circle, id);
	return out;
}

/** Deus escolhido na habilidade "Devoto" da classe: a escolha mais nova vale; sem nenhuma, o da criação. */
const chosenDeity = (levels) => levels.map((l) => l.picks?.devoto?.[0]).findLast(Boolean) ?? "";

/**
 * Raça do plano, com os modelos que transformam a criatura (meio-dragão, criatura da Tormenta…): plan.models = [ids].
 * @returns {object|null}
 */
/** Modelo que não lança magias (Criatura da Tormenta). */
export const noSpells = (plan, lib) => (plan.models ?? []).some((id) => lib.models?.find((m) => m.id === id)?.noSpells);
export function raceOf(plan, lib) {
	const race = plan.race.id ? find(lib.races, plan.race.id, "Raça") : null;
	const models = (plan.models ?? []).map((id) => lib.models?.find((m) => m.id === id)).filter(Boolean);
	if (!race || !models.length) return race;
	const out = { ...race, abilities: { ...race.abilities }, senses: { ...race.senses }, traits: [...race.traits] };
	for (const m of models) {
		for (const [k, v] of Object.entries(m.abilities ?? {})) out.abilities[k] = (out.abilities[k] ?? 0) + v;
		out.senses.darkvision = Math.max(out.senses.darkvision ?? 0, m.senses?.darkvision ?? 0);
		out.senses.lowLight ||= !!m.senses?.lowLight;
		if (m.type) out.type = m.type;
		const from = { page: m.page, bookName: m.source, model: m.name };
		// Garras e presas iguais às que o animal já tem não se repetem
		const has = (name) => out.traits.some((t) => t.weapon?.name === name);
		out.traits.push(...m.traits.map((t) => ({ ...t, ...from, ...(t.flyTimes ? { fx: [{ target: "speed.fly", value: race.speed * t.flyTimes }] } : {}), ...(t.attacks ? { attacks: t.attacks.filter((a) => !has(a.name)) } : {}) })));
	}
	return out;
}

/** Ficha calculada até o nível de personagem `upTo`. */
export function planState(plan, lib, upTo = plan.levels.length) {
	const levels = plan.levels.slice(0, upTo);
	const race = raceOf(plan, lib);
	const traits = race ? raceTraits(race, plan.race.choices) : [];
	const level = levels.length;

	const abilities = { ...plan.abilities };
	// Enquanto faltar escolher onde vai o bônus da raça, conta só o que já foi marcado
	const racial = !race ? {} : race.abilityChoice && plan.race.picks.length !== race.abilityChoice.count ? raceAbilities({ ...race, abilityChoice: { ...race.abilityChoice, count: plan.race.picks.length } }, plan.race.picks) : raceAbilities(race, plan.race.picks);
	for (const [k, v] of Object.entries(racial)) abilities[k] += v;
	for (const l of levels) if (l.ability) abilities[l.ability] += 1;
	// Escolhas de dentro dos talentos (magias, idiomas, perícia ou habilidade de Ao Sabor do Destino)
	const featPicks = levels.flatMap((l, i) => Object.entries(l.featPicks ?? {}).flatMap(([key, ids]) => {
		const [feat] = key.split("@");
		const rule = featPickRules(lib.feats.find((f) => f.id === feat), i + 1, true).find((r) => r.key === key)?.pick;
		return rule ? ids.map((id) => ({ feat, id, kind: rule.kind, value: rule.value, at: i + 1 })) : [];
	}));
	for (const p of featPicks) if (p.kind === "ability") abilities[p.id] += p.value;

	const classes = {};
	for (const l of levels) if (l.class) classes[l.class] = (classes[l.class] ?? 0) + 1;
	const firstClass = levels.find((l) => l.class)?.class ?? null;

	// Talentos, com a origem
	const known = (id) => lib.feats.find((f) => f.id === id);
	const feats = [];
	const give = (list, origin, at, extra = {}) => { for (const f of list ?? []) feats.push({ ...asFeat(f), origin, at, ...extra }); };
	const named = (list, origin, at) => give((list ?? []).map((t) => ({ id: slug(t.name ?? t), ...(t.choice ? { choice: t.choice } : {}), ...(t.or ? { or: slug(t.or) } : {}) })).map((f) => {
		const choice = f.choice ?? (known(f.id)?.choice ? levels[at - 1]?.choices?.[f.id] : undefined);
		return { ...f, ...(choice ? { choice } : {}), ...(known(f.id)?.choice && !f.choice && origin !== race?.name ? { asks: true } : {}) };
	}), origin, at);
	if (race && level) for (const t of race.traits) named(t.options?.find((o) => o.id === plan.race.choices?.[t.id])?.feats, race.name, 1); // opção de raça que é um talento
	if (race && level) for (const t of traits) named(t.feats?.map((name) => ({ name, choice: t.feature ? plan.race.choices[t.id] : undefined })), race.name, 1);
	const features = [];
	const seen = {};
	levels.forEach((l, i) => {
		const at = i + 1;
		// Os de um traço próprio (talentos da Tormenta do lefou) não cobram o custo; os extras do humano cobram
		if (i === 0) for (const [k, list] of Object.entries(l.raceFeats ?? {})) give(list, k.endsWith(":desvantagem") ? "Desvantagem" : race?.name ?? "Raça", at, k === "race-feats" || k.endsWith(":troca") ? {} : { free: true });
		give(l.feats, `${at}º nível`, at);
		if (!l.class) return;
		const cls = find(lib.classes, l.class, "Classe");
		const n = (seen[l.class] = (seen[l.class] ?? 0) + 1);
		if (n === 1 && l.class === firstClass) named(cls.feats, cls.name, at);
		if (l.multiclass?.feat) give([l.multiclass.feat], cls.name, at);
		const choices = classChoices(plan, l.class, at);
		named(classGains(cls, n, pickIds(choices)).grants, cls.name, at);
		for (const p of expandClass(cls, pickIds(choices)).picks) if (p.kind === "feat") give(l.picks?.[p.feature], cls.name, at);
	});
	// Opção de talento que traz outro talento (o bicho do Familiar)
	for (const f of [...feats]) { const o = f.choice && known(f.id)?.options?.find((x) => x.id === f.choice); if (o?.feats) named(o.feats, known(f.id).name, f.at); }
	for (const [id, n] of Object.entries(classes)) for (const f of classFeatures(find(lib.classes, id, "Classe"), n, pickIds(classChoices(plan, id, upTo)))) features.push({ ...f, classId: id });
	// O que a raça e as classes mudam de vez na ficha: habilidade, PV e PM (o dos talentos vem adiante)
	const lasting = [...(level ? traits : []), ...features.flatMap((f) => [f, ...(f.chosen ?? [])])];
	for (const x of lasting) for (const [k, v] of Object.entries(x.gain ?? {})) abilities[k] += v;

	const skills = [...new Set(levels.flatMap((l) => [...(l.skills ?? []), ...(l.raceSkills ?? []), ...(l.multiclass?.skill ? [l.multiclass.skill] : [])]))];
	// "Treino ou Foco": quem já é treinado na perícia recebe o Foco
	for (const f of feats) if (f.or) { if (skills.includes(f.choice)) f.id = f.or; delete f.or; }
	for (const f of feats) if (f.id === "treino-em-pericia" && f.choice && !skills.includes(f.choice)) skills.push(f.choice);

	// Talentos da Tormenta custam Carisma, menos os que vêm de um traço da raça (lefou)
	for (const f of feats) for (const [k, v] of Object.entries(f.free ? {} : known(f.id)?.cost ?? {})) abilities[k] -= v;
	const mods = Object.fromEntries(Object.entries(abilities).map(([k, v]) => [k, modOf(v)]));
	const vars = { nivel: level, ...Object.fromEntries(Object.entries(PT).map(([en, pt]) => [pt, mods[en]])) };
	const times = {};
	const classVars = (x) => ({ ...vars, classe: classes[x.classId] ?? 0 });
	const fixed = (target) => features.flatMap((f) => [f, ...(f.chosen ?? [])].map((x) => ({ x, vars: classVars(f) }))).concat(level ? traits.map((x) => ({ x, vars })) : [])
		.filter(({ x }) => !x.active).reduce((s, { x, vars: v }) => s + (x.fx ?? []).filter((e) => e.target === target && !e.when).reduce((t, e) => t + formulaValue(e.value, v), 0), 0);
	const bonus = (target) => { const n = {}; return fixed(target) + feats.reduce((s, f) => { const vez = (n[f.id] = (n[f.id] ?? 0) + 1); return s + (known(f.id)?.fx ?? []).filter((e) => e.target === target && !e.when).reduce((t, e) => t + formulaValue(e.value, { ...vars, vez }), 0); }, 0); };

	// PV: o valor cheio só na primeira classe; cada nível de classe dá pelo menos 1
	let hp = 0;
	levels.forEach((l) => {
		if (!l.class) return;
		const cls = find(lib.classes, l.class, "Classe");
		const first = l.class === firstClass && !times[firstClass];
		times[l.class] = (times[l.class] ?? 0) + 1;
		hp += Math.max(1, cls.hp[first ? 0 : 1] + (cls.hpFlat ? 0 : mods.con)); // hpFlat: Renascido não tem Constituição
	});
	if (hp) hp += bonus("hp") + bonus("hp.level") * levels.filter((l) => l.class).length; // nível em branco não dá PV

	// PM: um total por classe (p. 45: não se acumulam)
	const mp = {};
	const since = {}; // nível em que cada classe passou a ter PM: a primeira é a reserva principal da ficha
	const count = {};
	levels.forEach((l, i) => {
		if (!l.class) return;
		const n = (count[l.class] = (count[l.class] ?? 0) + 1);
		const { magic } = expandClass(find(lib.classes, l.class, "Classe"), pickIds(classChoices(plan, l.class, upTo)));
		if (maxCircle(magic, n) >= 0) since[l.class] ??= i;
	});
	for (const [id, n] of Object.entries(castLevels(plan, lib, upTo)).sort(([a], [b]) => (since[a] ?? 99) - (since[b] ?? 99))) {
		const { magic } = expandClass(find(lib.classes, id, "Classe"), pickIds(classChoices(plan, id, upTo)));
		if (maxCircle(magic, n) >= 0) mp[id] = Math.max(0, magic.mp[0] + mods[magic.key] + (n - (magic.from ?? 1)) * magic.mp[1]);
	}
	const pools = optionPools(plan, lib, classes, mods, upTo);
	for (const [id, p] of Object.entries(pools)) mp[id] ??= p.total;
	if (noSpells(plan, lib)) for (const id of Object.keys(mp)) delete mp[id];
	const caster = Object.keys(mp)[0];
	if (caster) mp[caster] += bonus("mp");
	else {
		// Quem não conjura, mas ganha PM da classe (Renegado Tribal, Mestre do Iaijutsu): reserva no nome dela
		const from = features.find((f) => (f.fx ?? []).some((e) => e.target === "mp" && !e.when));
		if (from && fixed("mp") > 0) mp[from.classId] = bonus("mp");
	}

	const bab = Object.entries(classes).reduce((s, [id, n]) => s + classBab(find(lib.classes, id, "Classe"), n), 0);
	return { level, abilities, mods, classes, firstClass, bab, hp, mp, pools, skills, feats, features, traits, featPicks, spells: levels.flatMap(allSpells), race: race?.id ?? null, size: race?.size ?? "med", alignment: plan.alignment, deity: chosenDeity(levels) || plan.deity };
}

/** Dados do personagem no formato que os pré-requisitos pedem. */
export function heroFor(plan, lib, upTo) {
	const s = planState(plan, lib, upTo);
	const casts = [...new Set(Object.keys(s.mp).flatMap((id) => s.pools[id]?.lists ?? expandClass(find(lib.classes, id, "Classe"), pickIds(classChoices(plan, id, upTo))).magic?.lists ?? []))];
	// Variante vale como a classe de origem
	const classes = { ...s.classes };
	for (const [id, n] of Object.entries(s.classes)) for (let o = find(lib.classes, id, "Classe").variantOf; o; o = lib.classes.find((c) => c.id === o)?.variantOf) classes[o] = (classes[o] ?? 0) + n;
	return { ...s, classes, features: s.features.map((f) => f.id), casts, circles: Object.fromEntries(Object.entries(castableCircles(plan, lib, upTo)).map(([k, { max }]) => [k, max])) };
}

/**
 * Classes de prestígio no nível `index`, contando a ficha de antes dele: { cls, had, rules, warnings, open }.
 * `open` = pode entrar (o que só o mestre confere não fecha a porta). Só avisa; a mesa decide.
 */
export function prestigeOptions(plan, lib, index, only = null) {
	const list = lib.classes.filter((c) => (only ? c.id === only : c.prestige && ((!c.hidden && !lib.off?.has(c.book)) || plan.levels.some((l) => l.class === c.id))));
	if (!list.length) return [];
	const hero = list.some((c) => c.requires?.length) ? heroFor(plan, lib, index) : null;
	return list.map((cls) => {
		const had = plan.levels.slice(0, index).filter((l) => l.class === cls.id).length;
		const rules = cls.requires?.length ? requirementList(cls, hero, { feats: lib.feats, deities: lib.deities, races: lib.races, classes: lib.classes }) : [];
		const missing = had ? [] : rules.filter((r) => !r.ok); // quem já entrou não precisa provar de novo
		const max = cls.prestige ? Number(cls.max) || 10 : Number(cls.max) || 0;
		const full = max > 0 && had >= max;
		return { cls, had, rules, warnings: [...missing.map((r) => r.text), ...(full ? [`${cls.name} só vai até o ${max}º nível`] : [])], open: !full && missing.every((r) => r.requirement.story) };
	});
}
/** O que falta para o nível `index` ser desta classe (só avisa). */
export const classWarnings = (plan, lib, index, classId) => prestigeOptions(plan, lib, index, classId)[0]?.warnings ?? [];

/** Pré-requisitos que faltam para um talento no nível `index` (só avisa). Os já escolhidos no mesmo nível contam. */
export function featWarnings(plan, lib, index, feat) {
	return unmetRequirements(find(lib.feats, feat.id, "Talento"), heroFor(plan, lib, index + 1), { feats: lib.feats, deities: lib.deities, choice: feat.choice }).map((r) => r.text);
}

/** Opções de um traço da raça que o jogador escolhe: [{id, name}], ou null. */
export function raceChoice(t) {
	if (t.options) return t.options.map(({ id, name }) => ({ id, name }));
	if (t.pick?.kind === "oficio") return Object.entries(SKILL_NAMES).filter(([id]) => /^ofi\w/.test(id)).map(([id, name]) => ({ id, name }));
	if (t.feature) return t.feature.split(/, | ou /).map((name) => ({ id: name, name }));
	return null;
}

/** O que o nível `index` (0 = 1º) pede: [{ key, kind, count, missing, … }]. */
export function levelNeeds(plan, lib, index) {
	const ready = index < (plan.adopted ?? 0);
	// Aliado que já vem pronto do livro: só falta o que um modelo pede (energia do sopro do meio-dragão)
	if (ready) return !plan.ally || index ? [] : raceOf(plan, lib).traits.filter(raceChoice).map((t) => ({ key: `race:${t.id}`, kind: "race-option", count: 1, missing: plan.race.choices[t.id] ? 0 : 1, source: t, options: raceChoice(t) }));
	const l = plan.levels[index];
	const at = index + 1;
	const race = raceOf(plan, lib);
	const state = planState(plan, lib, at);
	const out = [];
	/** Talento que pede arma, perícia… só conta depois da escolha. */
	const done = (list) => (list ?? []).filter((f) => f.choice || !lib.feats.find((x) => x.id === (f.id ?? f))?.choice).length;
	const need = (key, kind, count, have, extra = {}) => { if (count > 0) out.push({ key, kind, count, missing: Math.max(0, count - have), ...extra }); };
	if (at % 2 === 0) need("ability", "ability", 1, l.ability ? 1 : 0);
	if (at % 2 === 1) need("feats", "feat", 1, done(l.feats));
	if (index === 0 && race) {
		need("race-feats", "feat", race.extraFeats ?? 0, done(l.raceFeats?.["race-feats"]));
		need("race-skills", "skill", race.extraSkills ?? 0, l.raceSkills?.length ?? 0);
		for (const t of race.traits) {
			if (t.extraFeats) need(`race-feats:${t.id}`, "feat", t.extraFeats.count, done(l.raceFeats?.[`race-feats:${t.id}`]), { types: [t.extraFeats.category] });
			if (raceChoice(t)) need(`race:${t.id}`, "race-option", 1, plan.race.choices[t.id] ? 1 : 0, { source: t, options: raceChoice(t) });
		}
	}
	// Desvantagens (opção do mestre): até lib.drawbacks no 1º nível, e cada uma dá um talento a mais. Não obriga ninguém
	const flaws = done(l.raceFeats?.["race-feats:desvantagem"]);
	if (index === 0 && !plan.ally && (lib.drawbacks || flaws)) {
		need("race-feats:desvantagem", "feat", Math.max(lib.drawbacks ?? 0, flaws), Infinity, { types: ["desvantagem"], optional: true });
		need("race-feats:troca", "feat", flaws, done(l.raceFeats?.["race-feats:troca"]));
	}
	for (const id of new Set(state.feats.map((f) => f.id))) {
		const taken = state.feats.filter((f) => f.id === id && f.at === at).length;
		const f = lib.feats.find((x) => x.id === id);
		for (const { key, at: step, pick: p } of featPickRules(f, at, taken > 0)) {
			// "Magias que possa lançar": quem não lança nenhuma não tem o que escolher
			const caps = p.kind === "spell" && p.circle === undefined ? castableCircles(plan, lib, at) : null;
			const count = caps && !Object.keys(caps).length ? 0 : (typeof p.count === "object" ? Math.max(1, p.count.base + state.mods[p.count.ability]) : p.count ?? 1) * Math.max(1, taken);
			need(`feat:${key}`, p.kind, count, l.featPicks?.[key]?.length ?? 0, { source: f, lists: p.lists, circle: p.circle, ...(caps ? { caps } : {}), ...(step ? { at: step } : {}) });
		}
	}
	for (const f of state.feats) if (f.asks && f.at === at) need(`choice:${f.id}`, "feat-choice", 1, f.choice ? 1 : 0, { source: lib.feats.find((x) => x.id === f.id) });
	if (!l.class) return out;
	const cls = find(lib.classes, l.class, "Classe");
	const n = state.classes[l.class];
	const classSkills = [...new Set([...(cls.skills?.list ?? []), ...state.feats.flatMap((f) => lib.feats.find((x) => x.id === f.id)?.classSkills ?? [])])]; // Domínio da Enganação e dos Animais
	if (cls.prestige) { /* não dá perícia nem talento */ } else if (l.class === state.firstClass && n === 1) need("skills", "skill", Math.max(1, cls.skills.count + state.mods.int), l.skills?.length ?? 0, { list: classSkills });
	else if (n === 1) need("multiclass", "skill-or-feat", 1, l.multiclass ? 1 : 0, { list: classSkills, feats: cls.feats });
	const { levels: cast, steps } = castHistory(plan, lib, at);
	/** Magias novas de uma classe no nível de magia em que ela está agora. */
	const magicAt = (id) => { const m = cast[id] ? classGains(find(lib.classes, id, "Classe"), cast[id], pickIds(classChoices(plan, id, at))).magic : null; return m && { ...m, count: m.known + (m.knownAbility ? state.mods[m.knownAbility] : 0) }; };
	if (cls.prestige) {
		for (const c of steps[index].choose) need(c.key === "advance" ? "advance" : `advance:${c.key}`, "advance", 1, l.advance?.[c.key]?.length ?? 0, { options: c.options, magic: c.kind });
		for (const id of steps[index].grown) { const m = magicAt(id); if (m) need(`more-spells:${id}`, "spell", m.count, l.moreSpells?.[id]?.length ?? 0, { circle: m.circle, classId: id }); }
	}
	const gains = { ...classGains(cls, n, pickIds(classChoices(plan, l.class, at)), { mods: state.mods }), magic: cls.prestige ? null : magicAt(l.class) };
	for (const p of gains.picks) need(`class:${p.feature}`, p.kind, p.count, p.kind === "feat" ? done(l.picks?.[p.feature]) : l.picks?.[p.feature]?.length ?? 0, { types: p.types, among: p.among, lists: p.lists, circle: p.circle, source: p.source, feature: p.feature });
	if (gains.magic) {
		need("cantrips", "spell", gains.magic.cantrips, l.cantrips?.length ?? 0, { circle: 0 });
		need("spells", "spell", gains.magic.count, l.spells?.length ?? 0, { circle: gains.magic.circle });
	}
	return out;
}

export const LANGUAGES = ["common", "abyssal", "dwarvish", "aquan", "auran", "celestial", "draconic", "elvish", "giant", "goblin", "gnoll", "halfling", "ignan", "infernal", "orc", "primordial", "sylvan", "taurico", "terran"];
/** O que dá para escolher num talento que pede escolha (arma, armadura, perícia, magia, deus…): [{id, name}]. */
export function featChoices(feat, lib, state) {
	const names = (list) => (list ?? []).map((x) => ({ id: x.name, name: x.name }));
	const spell = (id) => lib.spells?.find((s) => s.id === id);
	const skills = (keep) => SKILLS_ALL.filter(keep).map((id) => ({ id, name: SKILL_NAMES[id] }));
	switch (feat.choice) {
		case "weapon": return lib.weapons ? names([...lib.weapons, { name: "Ataque desarmado" }]) : names([{ name: "Espada Longa" }]);
		case "exotic": return lib.weapons ? names(lib.weapons.filter((w) => w.category !== "simples" && w.category !== "marcial")) : names([{ name: "Katana" }]);
		case "armor": return names(["Leve", "Média", "Pesada"].map((name) => ({ name }))); // o tipo, não a peça (p. 99)
		case "skill": return skills((id) => state.skills.includes(id));
		case "untrained": return skills((id) => !state.skills.includes(id));
		case "deity": return lib.deities.map(({ id, name }) => ({ id, name }));
		case "terrain": return (lib.classes.flatMap((c) => c.features).find((f) => f.id === "terreno-predileto")?.choice.options ?? []).map(({ name }) => ({ id: name, name }));
		case "spell": {
			if (feat.learns) return (lib.spells ?? []).filter((s) => feat.learns.lists.some((k) => s.lists?.[k] === feat.learns.circle)).map(({ id, name }) => ({ id, name }));
			const mine = (state.spells ?? []).map(spell).filter(Boolean);
			return (mine.length ? mine : lib.spells ?? []).map(({ id, name }) => ({ id, name }));
		}
		default: return (feat.options ?? []).map(({ id, name }) => ({ id, name }));
	}
}

const SKILLS_ALL = Object.keys(SKILL_NAMES).filter((id) => !id.endsWith("*"));
const SKILLS = ["acr", "ani", "ath", "atu", "cav", "conArc", "conHis", "conNat", "conRel", "cur", "dip", "eng", "fur", "ide", "init", "inti", "intu", "lad", "obinf", "ofiAlq", "ofiArme", "prc", "sur", "conGeo", "conNob", "conEng", "conTor", "ofiMet", "ofiCar"];
const inList = (list, id) => !list || list.some((r) => (r.endsWith("*") ? id.startsWith(r.slice(0, -1)) : r === id));

/** O que "Sugerir" tenta primeiro em cada classe; fora daqui (classe da casa) vale a ordem do livro. */
const MARTIAL = ["ataque-poderoso", "vitalidade", "trespassar", "esquiva", "vontade-de-ferro", "reflexos-rapidos", "fortitude-maior", "iniciativa-aprimorada", "duro-de-matar"];
const NIMBLE = ["acuidade-com-arma", "esquiva", "iniciativa-aprimorada", "mobilidade", "vitalidade", "vontade-de-ferro", "fortitude-maior", "ataque-preciso"];
const CASTER = ["poder-magico", "vitalidade", "iniciativa-aprimorada", "esquiva", "conhecimento-magico", "fortitude-maior", "reflexos-rapidos", "vontade-de-ferro"];
const SUGGEST = {
	barbaro: { ability: "str", feats: MARTIAL, skills: ["ath", "prc", "sur", "inti"] },
	bardo: { ability: "cha", feats: CASTER, skills: ["atu", "dip", "eng", "prc", "obinf", "intu"] },
	clerigo: { ability: "wis", feats: CASTER, skills: ["conRel", "cur", "intu", "dip"] },
	druida: { ability: "wis", feats: CASTER, skills: ["conNat", "sur", "prc", "ani"] },
	feiticeiro: { ability: "cha", feats: CASTER, skills: ["ide", "conArc", "eng", "prc"] },
	guerreiro: { ability: "str", feats: MARTIAL, skills: ["ath", "init", "inti", "cav"] },
	ladino: { ability: "dex", feats: NIMBLE, skills: ["fur", "lad", "prc", "acr", "eng", "init", "obinf", "intu"] },
	mago: { ability: "int", feats: CASTER, skills: ["conArc", "ide", "conHis", "prc"] },
	monge: { ability: "wis", feats: NIMBLE, skills: ["acr", "ath", "prc", "fur"] },
	paladino: { ability: "str", feats: MARTIAL, skills: ["conRel", "dip", "cav", "intu"] },
	ranger: { ability: "dex", feats: ["tiro-certeiro", "tiro-preciso", ...NIMBLE], skills: ["sur", "prc", "fur", "conNat", "ath"] },
	samurai: { ability: "str", feats: MARTIAL, skills: ["init", "conNob", "intu", "inti", "ath"] },
	swashbuckler: { ability: "dex", feats: NIMBLE, skills: ["acr", "atu", "eng", "init", "ath"] },
};
/** A lista com os preferidos na frente. */
const preferred = (list, first = [], id = (x) => x) => [...first.map((f) => list.find((x) => id(x) === f)).filter(Boolean), ...list.filter((x) => !first.includes(id(x)))];

/** Talentos já escolhidos que ainda não disseram a arma, a perícia…: usa a primeira opção. */
function completeChoices(plan, lib, index) {
	const fix = (list) => list?.map((f) => {
		const feat = lib.feats.find((x) => x.id === f?.id);
		return feat?.choice && !f.choice ? { ...f, choice: featChoices(feat, lib, planState(plan, lib))[0]?.id ?? "à escolha" } : f;
	});
	const l = plan.levels[index];
	const each = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fix(v)]));
	const next = { ...l, ...(l.feats ? { feats: fix(l.feats) } : {}), ...(l.raceFeats ? { raceFeats: each(l.raceFeats) } : {}), ...(l.picks ? { picks: each(l.picks) } : {}) };
	return { ...plan, levels: plan.levels.map((x, i) => (i === index ? next : x)) };
}

/** Preferências de uma classe (a variante segue a de origem): { ability, feats, skills }. */
export const suggestFor = (id, lib) => SUGGEST[id] ?? SUGGEST[lib.classes.find((c) => c.id === id)?.variantOf];

/** Preenche o que falta no último nível com a primeira opção válida (botão "Sugerir" e testes). */
export function fillLevel(plan, lib) {
	const index = plan.levels.length - 1;
	const likeOf = (id) => suggestFor(id, lib);
	const like = plan.levels.map((l) => likeOf(l.class)).findLast(Boolean) ?? {}; // prestígio segue a classe de antes
	const mainAbility = like.ability ?? "con";
	const feats = preferred(lib.feats, like.feats, (f) => f.id);
	const skillOrder = preferred(SKILLS, like.skills);
	const spells = lib.spells && preferred(lib.spells, []).sort((a, b) => (b.book === "Módulo Básico") - (a.book === "Módulo Básico"));
	const addTo = (key, value) => { const l = plan.levels[index]; plan = withLast(plan, { [key]: [...(l[key] ?? []), value] }); };
	const pickFeat = (types) => {
		const hero = heroFor(plan, lib, index + 1);
		const fits = (x) => !x.book && !x.hidden && (!x.firstLevel || index === 0) && (!types || types.includes(x.type)) && !x.choice && canRepeatFeat(x, hero.feats) && !unmetRequirements(x, hero, { feats: lib.feats, deities: lib.deities }).length;
		const has = new Set(hero.feats.map((x) => x.id));
		const f = feats.find((x) => !has.has(x.id) && fits(x)) ?? feats.find(fits); // repete talento só quando não sobra outro
		return { id: (f ?? lib.feats.find((x) => x.repeat === "stack")).id };
	};
	const pickSkill = (list) => { const has = planState(plan, lib).skills; return skillOrder.find((s) => inList(list, s) && !has.includes(s)) ?? skillOrder.find((s) => !has.includes(s)); };
	const pickSpell = (classId, circle, known) => {
		const { magic } = expandClass(find(lib.classes, classId, "Classe"), pickIds(classChoices(plan, classId, index + 1)));
		for (let c = circle; c >= (circle ? 1 : 0); c--) { const s = spells?.find((x) => magic.lists.some((k) => x.lists?.[k] === c) && !known(x.id)); if (s) return s.id; }
		return undefined;
	};
	for (let guard = 0; guard < 200; guard++) {
		plan = completeChoices(plan, lib, index);
		const n = levelNeeds(plan, lib, index).find((x) => x.missing > 0);
		if (!n) return plan;
		const l = plan.levels[index];
		if (n.key === "ability") plan = withLast(plan, { ability: mainAbility });
		else if (n.kind === "feat-choice") plan = withLast(plan, { choices: { ...l.choices, [n.source.id]: featChoices(n.source, lib, planState(plan, lib))[0]?.id ?? "à escolha" } });
		else if (n.key.startsWith("feat:")) {
			const id = n.key.slice(5);
			const have = l.featPicks?.[id] ?? [];
			const value = {
				ability: () => mainAbility,
				skill: () => { const s = planState(plan, lib); const taken = s.featPicks.filter((p) => p.feat === n.source.id).map((p) => p.id); return [...s.skills, ...SKILLS].find((x) => !taken.includes(x)); },
				language: () => LANGUAGES.find((x) => !have.includes(x)),
				spell: () => {
					const known = [...have, ...plan.levels.flatMap(allSpells)];
					const level = (s) => Math.max(...(n.caps ? Object.entries(n.caps).map(([k, { max }]) => (s.lists?.[k] <= max ? s.lists[k] : -1)) : (n.lists ?? ["arcana", "divina"]).map((k) => (s.lists?.[k] === (n.circle ?? 1) ? 1 : -1))));
					const best = spells?.filter((s) => !known.includes(s.id) && level(s) >= 0).sort((x, y) => level(y) - level(x))[0];
					return best?.id ?? `magia-${index}-${have.length}`;
				},
			}[n.kind]();
			plan = withLast(plan, { featPicks: { ...l.featPicks, [id]: [...have, value] } });
		} else if (n.key === "feats") addTo("feats", pickFeat());
		else if (n.key.startsWith("race-feats")) plan = withLast(plan, { raceFeats: { ...l.raceFeats, [n.key]: [...(l.raceFeats?.[n.key] ?? []), pickFeat(n.types)] } });
		else if (n.kind === "race-option") plan = { ...plan, race: { ...plan.race, choices: { ...plan.race.choices, [n.source.id]: n.options[0].id } } };
		else if (n.key === "race-skills") addTo("raceSkills", pickSkill());
		else if (n.key === "skills") addTo("skills", pickSkill(n.list));
		else if (n.key === "multiclass") plan = withLast(plan, { multiclass: { skill: pickSkill(n.list) } });
		else if (n.kind === "advance") plan = withLast(plan, { advance: { ...l.advance, [n.key.replace("advance:", "")]: [n.options.toSorted((a, b) => planState(plan, lib).classes[b] - planState(plan, lib).classes[a])[0]] } });
		else if (n.classId) {
			const have = l.moreSpells?.[n.classId] ?? [];
			plan = withLast(plan, { moreSpells: { ...l.moreSpells, [n.classId]: [...have, pickSpell(n.classId, n.circle, (s) => plan.levels.some((x) => spellsOf(x, n.classId).includes(s))) ?? `more-${index}-${have.length}`] } });
		} else if (n.key === "spells" || n.key === "cantrips") addTo(n.key, pickSpell(l.class, n.circle, (s) => plan.levels.some((x) => spellsOf(x, l.class).includes(s))) ?? `${n.key}-${index}-${l[n.key]?.length ?? 0}`);
		else {
			const chosen = classChoices(plan, l.class, index + 1);
			const have = pickIds(chosen)[n.feature] ?? [];
			const value = {
				option: () => availableOptions(n.source, planState(plan, lib).classes[l.class], have)[0]?.id,
				boost: () => pickIds(chosen)[n.feature.slice(0, -1)]?.[0],
				feat: () => pickFeat(n.types),
				deity: () => (n.among ? lib.deities.find((d) => d.name === n.among[0]) : lib.deities[0]).id,
				skill: () => SKILLS.filter((s) => !have.includes(s))[0],
				spell: () => spells?.find((s) => !have.includes(s.id) && (n.lists ?? ["arcana", "divina"]).some((k) => s.lists?.[k] === (n.circle ?? 1)))?.id ?? `magia-${index}-${have.length}`,
			}[n.kind]();
			if (value === undefined) throw new Error(`Sem opção para ${n.key}.`);
			plan = withLast(plan, { picks: { ...l.picks, [n.feature]: [...(l.picks?.[n.feature] ?? []), value] } });
		}
	}
	throw new Error("Não consegui completar o nível.");
}

/** O que muda de uma ficha para outra (resumo antes de confirmar e ao desfazer). */
export function diffStates(a, b) {
	const abilities = Object.fromEntries(Object.keys(b.abilities).map((k) => [k, b.abilities[k] - a.abilities[k]]).filter(([, v]) => v));
	const id = (f) => `${f.classId}/${f.id}`;
	const old = new Map(a.features.map((f) => [id(f), f]));
	const now = new Map(b.features.map((f) => [id(f), f]));
	const key = (f) => `${f.id}|${f.choice ?? ""}|${f.at}`;
	const minus = (x, y) => { const s = new Set(y.map(key)); return x.filter((f) => !s.has(key(f))); };
	return {
		level: b.level - a.level,
		hp: b.hp - a.hp,
		bab: b.bab - a.bab,
		mp: Object.fromEntries([...new Set([...Object.keys(a.mp), ...Object.keys(b.mp)])].map((k) => [k, (b.mp[k] ?? 0) - (a.mp[k] ?? 0)]).filter(([, v]) => v)),
		abilities,
		gained: b.features.filter((f) => !old.has(id(f))),
		lost: a.features.filter((f) => !now.has(id(f))),
		improved: b.features.filter((f) => old.has(id(f)) && JSON.stringify(old.get(id(f))) !== JSON.stringify(f)),
		feats: minus(b.feats, a.feats),
		featsLost: minus(a.feats, b.feats),
		skills: b.skills.filter((s) => !a.skills.includes(s)),
		skillsLost: a.skills.filter((s) => !b.skills.includes(s)),
	};
}
