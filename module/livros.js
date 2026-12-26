/**
 * Conteúdo dos livros (raças, classes, talentos…) e do material da casa: formato comum e regras puras, sem Foundry.
 * Testado em trpg-preview/test/livros-*.test.mjs.
 *
 * Efeito ("fx"): { target, value, when? }
 *   target: mesmos alvos dos condicionais da ficha, mais os fixos (ac, hp, speed, rd, re.<tipo>…)
 *   when:   situação em que vale; sem ela, vale sempre e entra sozinho na ficha
 *   vs:     { size: [menor, maior], type: [tipos], align: "Malignos", open: true (desprevenido) } junto de `when`: contra alvo (ou, na CA, atacante) deste tamanho; já vem marcado
 *   manobras: "maneuver" vale para fazer e resistir; "maneuver.<id>" só para fazer; "maneuver.resist[.<id>]" só para
 *           resistir; "maneuver.size" categorias a mais; "maneuver.noPenalty" sem penalidade por ser pequeno;
 *           "maneuver.negate" inimigos sem bônus de tamanho ("maneuver.negate.resist": só no que fazem contra ele)
 * Traço: { id, name, summary, fx?, sets?, options? }
 *   sets:    troca de atributo de perícia, ex.: { "skill.ath": "dex" }
 *   options: escolha única do jogador; cada opção tem { id, name, summary, fx? }
 *
 * Classe: { id, name, page, hp: [1º nível, por nível], bab: low|med|high, skills: { count, list }, feats, magic?, features }
 *   skills.list: ids das perícias; "con*" e "ofi*" valem para todos os Conhecimentos e Ofícios
 *   magic:  { lists, key, mode, from, every, first, max, cantrips, known: [1º, por nível], mp: [1º, por nível] }
 * Classe de prestígio: mais { prestige: true, max: níveis, requires, advances? } e sem perícias nem talentos
 *   advances: { magic, at? }: soma níveis de magia numa classe conjuradora que o personagem já tinha
 *     magic: "arcana" | "divina" | "qualquer" (uma classe) ou lista (uma para cada); at: "all" (padrão) | "odd" | "even" | [níveis]
 * Variante: { id, variantOf, name, page, remove?: [ids], change?: { id: campos }, add?: [habilidades], feats?/skills?: { add, drop } }
 *   o que não estiver escrito vem da classe de origem, e ela conta como a de origem nos pré-requisitos (resolveVariants)
 * Habilidade de classe: { id, name, summary, at, label?, fx?, uses?, active?, req?, steps?, choice?, pick?, boost?, feats?, companion? }
 *   at:     nível em que chega; lista = níveis em que o nome se repete na tabela
 *   steps:  melhorias; cada uma { at, name?, label?, fx?, … } troca o que vier escrito nela
 *   active: os efeitos só valem enquanto a habilidade está ligada (ex.: fúria)
 *   req:    "sem-armadura" | "leve" | "leve-sem-escudo": só funciona com esse equipamento
 *   choice: { at, options }: opções próprias da classe; a opção pode trazer features, magic, feats, pick, companion
 *   pick:   { kind: feat|deity|skill, at, types? }: escolha feita em outra lista
 *   boost:  { at, value }: aumenta os efeitos de uma opção já escolhida
 *   companion: "animal" | "montaria" | "familiar": dá um aliado com ficha própria (module/aliados.js); `at` em lista = um a cada vez
 *     companionLevel: número a somar ao nível da classe, ou "character" (vale o nível de personagem); companionAdds: true = soma
 *     com o aliado do mesmo tipo que outra classe já deu; species: ids de raça aceitos (cão companheiro: só cão de guarda)
 *   ally:   { kinds?, rise?, models?, species? }: muda os aliados que o personagem já tem (Companheiro Aprimorado, Dracônico…)
 * Opção: once = mesmo poder em versões diferentes (não se repete); slot = só a última escolhida vale
 *   gain:   { con: 2 }: aumento permanente de habilidade (os das melhorias somam)
 * Escolhas do jogador: { idDaHabilidade: [ids na ordem em que escolheu] }; as de dentro de uma opção usam "habilidade:opção"
 * e as de aumento usam "habilidade+".
 */

export const ABILITY_NAMES = { str: "Força", dex: "Destreza", con: "Constituição", int: "Inteligência", wis: "Sabedoria", cha: "Carisma" };

const TARGET = new RegExp(`^(${[
	"all", "attack(\\.(melee|ranged))?", "damage(\\.(melee|ranged|spell))?", "save(\\.(fortitude|reflex|will))?",
	"skill(\\.\\w+)?", "ability", "maneuver(\\.\\w+){0,2}", "dc(\\.(ability|spell|feat\\.[\\w-]+|list\\.(arcana|divina)|school\\.[\\w|]+))?",
	"ac", "hp", "hp\\.level", "mp", "speed(\\.(walk|climb|swim|fly|burrow))?", "rd", "re\\.\\w+",
	"str", "dex", "con", "int", "wis", "cha", "size", "conceal", "rm", "fastHeal", "armorPenalty", "heal\\.spell", "spell\\.cost", "critIgnore", "weapon\\.(magic|threat|size)", "imm\\.\\w+", "actionPoint", "sense\\.\\w+", "reach", "magicLimit",
].join("|")})$`);

/** O alvo existe no sistema? */
export function isKnownTarget(target) {
	return TARGET.test(String(target ?? ""));
}

/** Separa o que entra sozinho (sempre) do que vira condicional (só na situação descrita). */
export function splitFx(fx = []) {
	return { always: fx.filter((e) => !e.when), when: fx.filter((e) => e.when) };
}

/** Traços da raça com as escolhas do jogador resolvidas ({ idDoTraço: idDaOpção }). */
export function raceTraits(race, choices = {}) {
	return race.traits.map((t) => {
		const opt = t.options?.find((o) => o.id === choices[t.id]);
		return opt ? { ...t, name: `${t.name}: ${opt.name}`, summary: opt.summary, fx: [...(t.fx ?? []), ...(opt.fx ?? [])], ...(opt.damageType ? { damageType: opt.damageType } : {}), choice: opt.id } : t;
	});
}

/**
 * Ajustes de habilidade da raça, somando as escolhas do jogador.
 * @param {object} race
 * @param {string[]} picks  habilidades escolhidas, quando a raça deixa escolher
 */
export function raceAbilities(race, picks = []) {
	const out = { ...race.abilities };
	const rule = race.abilityChoice;
	if (!rule) return out;
	if (picks.length !== rule.count) throw new Error(`${race.name}: escolha ${rule.count} ${rule.count === 1 ? "habilidade" : "habilidades"}.`);
	if (new Set(picks).size !== picks.length) throw new Error(`${race.name}: escolha habilidades diferentes.`);
	for (const id of picks) {
		if (rule.except?.includes(id)) throw new Error(`${race.name}: ${ABILITY_NAMES[id]} não pode ser escolhida.`);
		out[id] = (out[id] ?? 0) + rule.value;
	}
	return out;
}

/* -------------------------------------------- */
/*  Classes                                     */
/* -------------------------------------------- */

const BAB = { low: 0.5, med: 0.75, high: 1 };
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
/** Níveis das escolhas, um por escolha: { at: [1, 2], counts: { 1: 2 } } vira [1, 1, 2]. */
const slots = (c) => list(c.at).flatMap((n) => Array(c.counts?.[n] ?? 1).fill(n));

/** Bônus base de ataque só desta classe. */
export function classBab(cls, level) {
	return Math.floor(level * BAB[cls.bab]);
}

/** Maior círculo de magia no nível (−1 = ainda não lança magias). */
export function maxCircle(magic, level) {
	const from = magic?.from ?? 1;
	if (!magic || level < from) return -1;
	return Math.min(magic.max, 1 + Math.floor((level - from) / magic.every));
}

/** Variantes completas: a classe de origem com as trocas escritas na variante. */
export function resolveVariants(classes) {
	const done = new Map();
	const nameOf = (f) => f.name ?? f;
	const solve = (cls) => {
		if (!cls.variantOf) return cls;
		if (done.has(cls.id)) return done.get(cls.id);
		const origin = classes.find((c) => c.id === cls.variantOf);
		if (!origin) throw new Error(`${cls.name}: classe de origem não encontrada (${cls.variantOf})`);
		const base = solve(origin);
		const { remove = [], change = {}, add = [], feats = {}, skills = {}, ...own } = cls;
		const out = {
			...base, ...own,
			features: [...base.features.filter((f) => !remove.includes(f.id)).map((f) => (change[f.id] ? { ...f, ...change[f.id] } : f)), ...add],
			feats: [...base.feats.filter((f) => !feats.drop?.includes(nameOf(f))), ...(feats.add ?? [])],
			skills: { count: skills.count ?? base.skills.count, list: [...base.skills.list.filter((s) => !skills.drop?.includes(s)), ...(skills.add ?? [])] },
		};
		done.set(cls.id, out);
		return out;
	};
	return classes.map(solve);
}

/** Classe com o conteúdo das opções escolhidas já embutido (habilidades, magia, talentos e novas escolhas). */
export function expandClass(cls, choices = {}) {
	const features = [];
	const picks = [];
	let magic = cls.magic;
	const visit = (f) => {
		features.push(f);
		const first = list(f.at)[0];
		if (f.pick) picks.push({ ...f.pick, feature: f.id, source: f, at: slots({ at: f.pick.at ?? f.at }) });
		if (f.boost) picks.push({ kind: "boost", feature: `${f.id}+`, source: f, at: slots(f.boost) });
		if (!f.choice) return;
		const at = slots({ ...f.choice, at: f.choice.at ?? first });
		picks.push({ kind: "option", feature: f.id, source: f, at });
		const chosen = list(choices[f.id]);
		for (const opt of f.choice.options) {
			const when = chosen.flatMap((id, i) => (id === opt.id ? [at[i]] : []));
			if (!when.length) continue;
			if (opt.magic) magic = opt.magic;
			if (opt.pick) picks.push({ ...opt.pick, feature: `${f.id}:${opt.id}`, source: opt, at: opt.pick.at ? slots(opt.pick) : when });
			for (const x of opt.features ?? []) visit(x);
		}
	};
	cls.features.forEach(visit);
	return { ...cls, magic, features, picks };
}

/** Outra versão da mesma opção que já foi escolhida: Agilidade e Agilidade aprimorada têm o mesmo `once`. */
export const sameAs = (feature, o, have) => (o.once ? feature.choice.options.find((x) => x.id !== o.id && x.once === o.once && have.includes(x.id)) : undefined);

/** Opções que o personagem pode escolher agora numa habilidade. */
export function availableOptions(feature, level, have = []) {
	return feature.choice.options.filter((o) => {
		if (!o.repeat && have.includes(o.id)) return false;
		if (sameAs(feature, o, have)) return false;
		return level >= (o.requires?.level ?? 1) && list(o.requires?.options).every((id) => have.includes(id));
	});
}

const chosenOptions = (f, level, choices) => {
	const at = slots({ ...f.choice, at: f.choice.at ?? list(f.at)[0] });
	const boosts = f.boost ? slots(f.boost).flatMap((n, i) => (n <= level ? list(choices[`${f.id}+`])[i] ?? [] : [])) : [];
	const ids = list(choices[f.id]).filter((_, i) => at[i] <= level);
	const find = (id) => f.choice.options.find((o) => o.id === id);
	return ids.flatMap((id, i) => {
		const opt = find(id);
		// `slot`: só a última vale (Tamanho Enorme ocupa o lugar do Grande)
		if (!opt || (opt.slot && ids.slice(i + 1).some((x) => find(x)?.slot === opt.slot))) return [];
		const extra = boosts.filter((b) => b === id).length * (f.boost?.value ?? 0);
		const up = (fx) => fx?.map((e) => ({ ...e, value: e.value + extra }));
		return [extra ? { ...opt, ...(opt.fx ? { fx: up(opt.fx) } : {}), ...(opt.toggle ? { toggle: { ...opt.toggle, fx: up(opt.toggle.fx) } } : {}) } : opt];
	});
};

/** Habilidades que o personagem tem no nível, com a última melhoria aplicada e as opções escolhidas. */
export function classFeatures(cls, level, choices = {}) {
	return expandClass(cls, choices).features.filter((f) => list(f.at)[0] <= level).map((f) => {
		const out = { ...f };
		const gain = { ...f.gain };
		for (const { at, name, ...better } of f.steps ?? []) if (at <= level) {
			Object.assign(out, better);
			for (const [k, v] of Object.entries(better.gain ?? {})) gain[k] = (gain[k] ?? 0) + v;
		}
		if (Object.keys(gain).length) out.gain = gain;
		if (f.choice) {
			out.chosen = chosenOptions(f, level, choices);
			const from = out.chosen.find((o) => o.companion);
			if (from) { out.companion = from.companion; if (from.companionLevel !== undefined) out.companionLevel = from.companionLevel; }
		}
		return out;
	});
}

/** Linhas da coluna "Habilidades de classe" da tabela, no nível. */
export function classTable(cls, level) {
	const text = (name, label) => (label ? `${name} ${label}` : name);
	return cls.features.flatMap((f) => [
		...(list(f.at).includes(level) && !f.hidden ? [text(f.tableName ?? f.name, f.label)] : []),
		...(f.steps ?? []).filter((s) => s.at === level && (s.name || s.label)).map((s) => text(s.name ?? f.name, s.label)),
	]);
}

/** Quantidade de uma escolha que depende de atributo, ex.: { base: 1, ability: "int" }. */
const pickSize = (p, mods) => (typeof p.count === "object" ? Math.max(1, p.count.base + (mods?.[p.count.ability] ?? 0)) : p.count ?? 1);

const pickState = (p, level, choices, mods) => {
	const size = pickSize(p, mods);
	const count = p.at.filter((n) => n === level).length * size;
	const due = p.at.filter((n) => n <= level).length * size;
	return { kind: p.kind, types: p.types, among: p.among, lists: p.lists, circle: p.circle, feature: p.feature, source: p.source, count, missing: Math.max(0, due - list(choices[p.feature]).length) };
};

/** Escolhas que ainda faltam até este nível. */
export function pendingPicks(cls, level, choices = {}, { mods } = {}) {
	return expandClass(cls, choices).picks.map((p) => pickState(p, level, choices, mods)).filter((p) => p.missing > 0);
}

/**
 * Tudo que o personagem ganha ao chegar a este nível da classe.
 * PV e PM vêm sem o atributo (`mpAbility`/`knownAbility` dizem qual somar); PV inicial cheio só vale na primeira classe.
 */
export function classGains(cls, level, choices = {}, { mods } = {}) {
	const full = expandClass(cls, choices);
	const now = classFeatures(cls, level, choices);
	const start = full.magic?.from ?? 1;
	const circle = maxCircle(full.magic, level);
	const first = level === start;
	const feats = [...full.features, ...now.flatMap((f) => f.chosen ?? [])].flatMap((x) => (x.feats ?? []).filter((t) => t.at === level));
	return {
		hp: cls.hp[level === 1 ? 0 : 1],
		bab: classBab(cls, level) - classBab(cls, level - 1),
		gained: now.filter((f) => list(f.at)[0] === level),
		improved: now.filter((f) => list(f.at)[0] < level && (f.steps ?? []).some((s) => s.at === level)),
		picks: full.picks.map((p) => pickState(p, level, choices, mods)).filter((p) => p.count > 0),
		feats: feats.map((t) => t.name),
		grants: feats, // os mesmos, com a escolha que já vem definida
		magic: circle < 0 ? null : {
			circle,
			newCircle: circle > maxCircle(full.magic, level - 1),
			cantrips: first ? full.magic.cantrips ?? 0 : 0,
			known: full.magic.known[first ? 0 : 1],
			knownAbility: first ? full.magic.key : undefined,
			mp: full.magic.mp[first ? 0 : 1],
			mpAbility: first ? full.magic.key : undefined,
		},
	};
}

/* -------------------------------------------- */
/*  Fórmulas                                    */
/* -------------------------------------------- */

const FUNCS = { floor: Math.floor, ceil: Math.ceil, max: Math.max, min: Math.min, abs: Math.abs };

/** Calcula uma fórmula sem dados ("1 + floor(@tormenta / 2)") com as variáveis dadas; variável desconhecida vale 0. */
export function formulaValue(expr, vars = {}) {
	if (typeof expr === "number") return expr;
	const tokens = String(expr).match(/@[\w.]+|\d+(?:\.\d+)?|[a-z]+|[-+*/(),]/gi) ?? [];
	let i = 0;
	const fail = () => { throw new Error(`Fórmula inválida: ${expr}`); };
	const expect = (t) => (tokens[i] === t ? i++ : fail());
	const atom = () => {
		const t = tokens[i++] ?? fail();
		if (t === "-") return -atom();
		if (t === "(") { const v = sum(); expect(")"); return v; }
		if (t[0] === "@") return Number(vars[t.slice(1)]) || 0;
		if (/^\d/.test(t)) return Number(t);
		const fn = Object.hasOwn(FUNCS, t) ? FUNCS[t] : fail();
		expect("(");
		const args = [sum()];
		while (tokens[i] === ",") { i++; args.push(sum()); }
		expect(")");
		return fn(...args);
	};
	const product = () => { let v = atom(); while (tokens[i] === "*" || tokens[i] === "/") v = tokens[i++] === "*" ? v * atom() : v / atom(); return v; };
	const sum = () => { let v = product(); while (tokens[i] === "+" || tokens[i] === "-") v = tokens[i++] === "+" ? v + product() : v - product(); return v; };
	const value = sum();
	if (i !== tokens.length) fail();
	return value;
}

/* -------------------------------------------- */
/*  Talentos                                    */
/* -------------------------------------------- */

/** Melhorias já alcançadas de algo que cresce por nível. */
export function stepsUpTo(item, level) {
	return (item.steps ?? []).filter((s) => s.at <= level);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const orList = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} ou ${names.at(-1)}` : names.join(""));
/** Nomes das perícias pelo código ("con*" e "ofi*" = qualquer uma do grupo). */
export const SKILL_NAMES = {
	acr: "Acrobacia", ani: "Adestrar Animais", ath: "Atletismo", atu: "Atuação", cav: "Cavalgar",
	"con*": "Conhecimento", conArc: "Conhecimento (arcano)", conCie: "Conhecimento (ciência)", conEng: "Conhecimento (engenharia)", conEst: "Conhecimento (estratégia)", conGeo: "Conhecimento (geografia)", conHis: "Conhecimento (história)", conNat: "Conhecimento (natureza)", conNob: "Conhecimento (nobreza)", conPla: "Conhecimento (planos)", conRel: "Conhecimento (religião)", conTor: "Conhecimento (Tormenta)",
	cur: "Cura", dip: "Diplomacia", eng: "Enganação", fur: "Furtividade", ide: "Identificar Magia", init: "Iniciativa", inti: "Intimidação", intu: "Intuição", jog: "Jogatina", lad: "Ladinagem", mdt: "Meditação", obinf: "Obter Informação",
	"ofi*": "Ofício", ofiAdm: "Ofício (administração)", ofiAlq: "Ofício (alquimia)", ofiAlv: "Ofício (alvenaria)", ofiArma: "Ofício (armadilhas)", ofiArme: "Ofício (armeiro)", ofiBal: "Ofício (baloeiro)", ofiCar: "Ofício (carpintaria)", ofiCul: "Ofício (culinária)", ofiEng: "Ofício (engenhoqueiro)", ofiJoa: "Ofício (joalheria)", ofiMar: "Ofício (marinheiro)", ofiMet: "Ofício (metalurgia)", ofiPil: "Ofício (piloto)", ofiSol: "Ofício (soldado)",
	prc: "Percepção", sur: "Sobrevivência",
};
/** "ofi*" casa com qualquer Ofício. */
const skillMatches = (rule, id) => (rule.endsWith("*") ? String(id ?? "").startsWith(rule.slice(0, -1)) : sameChoice(rule, id));
/** Mesma arma, perícia…? Sem ligar para maiúsculas e acentos; "arco" vale para "Arco Longo". */
const sameChoice = (a, b) => {
	const [x, y] = [a, b].map((s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim());
	return x === y || (!!x && !!y && (x === "arco" || y === "arco") && (x.startsWith(`${y} `) || y.startsWith(`${x} `)));
};

const RACE_NAMES = { anao: "Anão", elfo: "Elfo", "meio-elfo": "Meio-elfo", "meio-orc": "Meio-orc" };
const SIZE_NAMES = { tiny: "Minúsculo", sm: "Pequeno", med: "Médio", lg: "Grande", huge: "Enorme", grg: "Colossal" };
const AXES = [{ l: "Leal", n: "Neutra", c: "Caótica", t: "Neutra" }, { g: "Bondosa", n: "Neutra", e: "Maligna" }];
const pretty = (id) => cap(String(id).replaceAll("-", " "));

/** Tendência no formato do pré-requisito: "l", "e", "le", "tn" ou "!l". */
function alignmentRule(code, mine = "") {
	const no = code.startsWith("!");
	const c = no ? code.slice(1) : code;
	if (c === "n") { const ok = /n/.test(mine); return { ok: no ? !ok : ok, label: no ? "Tendência que não seja Neutra" : "Tendência Neutra" }; } // em qualquer um dos eixos
	const parts = c === "tn" ? [["t", 0]] : [...c].map((x, i) => [x, c.length === 2 ? i : x === "g" || x === "e" ? 1 : 0]);
	const ok = parts.every(([x, i]) => (x === "t" ? mine === "tn" : x === "n" && !i ? "nt".includes(mine[0] ?? "-") : mine[i] === x));
	const names = [...new Set(parts.map(([x, i]) => AXES[i][x]))].join(" e ");
	return { ok: no ? !ok : ok, label: no ? `Tendência que não seja ${names}` : `Tendência ${names}` };
}

/**
 * Pré-requisitos, com o que o personagem já cumpre (só avisa; quem decide é a mesa). Tipos, um por objeto:
 *   ability + min|max, bab, class + level, level, skill (+ ranks), feat (+ choice|same), feature, casts (+ circle), type + count,
 *   alignment, race: [ids], size: [ids], deity: [ids]|"none", devotee, worshipper, proficient,
 *   any: [outros], not: outro, story: "texto que só o mestre confere". Tipo desconhecido vira aviso.
 * @param {object} feat  talento ou classe de prestígio
 * @param {object} hero  { abilities, bab, level, classes: {id: nível}, race, size, skills: [ids], feats: [{id, choice}], features: [ids], alignment: "lg", deity, deityExtra, casts, circles: {arcana: maior círculo} }
 * @param {{feats: object[], deities: object[], choice?: string, races?: object[], classes?: object[]}} book  choice = o que foi escolhido no talento novo (arma, perícia, deus…)
 * @returns {{ok: boolean, text: string, label: string, requirement: object}[]}  text traz o que o personagem tem hoje; label, só a regra
 */
export function requirementList(feat, hero, { feats, deities, choice, races, classes }) {
	const nameOf = (id) => feats.find((f) => f.id === id)?.name ?? id;
	const godOf = (id) => deities.find((d) => d.id === id)?.name ?? pretty(id);
	/** @returns {{ok: boolean, label: string, have?: string}} */
	const rule = (r) => {
		if (r.any) { const all = r.any.map(rule); return { ok: all.some((x) => x.ok), label: all.map((x) => x.label).join(" ou ") }; }
		if (r.not) { const x = rule(r.not); return { ok: !x.ok, label: `Não pode: ${x.label}` }; }
		if (r.story) return { ok: false, label: `Com o mestre: ${r.story}` };
		if (r.ability) {
			const v = hero.abilities[r.ability];
			return r.max !== undefined ? { ok: v <= r.max, label: `${ABILITY_NAMES[r.ability]} no máximo ${r.max}`, have: `você tem ${v}` } : { ok: v >= r.min, label: `${ABILITY_NAMES[r.ability]} ${r.min}`, have: `você tem ${v}` };
		}
		if (r.bab) return { ok: hero.bab >= r.bab, label: `Bônus base de ataque +${r.bab}`, have: `você tem +${hero.bab}` };
		if (r.class) { const n = hero.classes[r.class] ?? 0; return { ok: n >= r.level, label: `${classes?.find((c) => c.id === r.class)?.name ?? pretty(r.class)} de ${r.level}º nível`, have: `você tem ${n}` }; }
		if (r.level) return { ok: hero.level >= r.level, label: `Personagem de ${r.level}º nível`, have: `você tem ${hero.level}` };
		if (r.skill) {
			const id = r.skill === "choice" ? choice : r.skill;
			const trained = hero.skills.some((s) => skillMatches(id ?? "", s));
			if (r.ranks) { const n = trained ? hero.level + 3 : Math.floor(hero.level / 2); return { ok: n >= r.ranks, label: `${r.ranks} graduações em ${SKILL_NAMES[id] ?? id}`, have: `você tem ${n}` }; }
			return { ok: trained, label: `Treinado ${r.skill === "choice" ? "na perícia escolhida" : `em ${SKILL_NAMES[id] ?? id}`}` };
		}
		if (r.feat) {
			const wanted = r.same ? choice : r.choice;
			return { ok: hero.feats.some((f) => f.id === r.feat && (!wanted || (r.same ? sameChoice(f.choice, wanted) : skillMatches(wanted, f.choice)))), label: `${nameOf(r.feat)}${wanted ? ` (${SKILL_NAMES[wanted] ?? wanted})` : ""}` };
		}
		if (r.feature) return { ok: hero.features.includes(r.feature), label: `Habilidade ${r.name ?? r.feature.replaceAll("-", " ")}` };
		if (r.casts) {
			const kinds = r.casts === "qualquer" ? ["arcana", "divina"] : [r.casts];
			const best = Math.max(-1, ...kinds.map((k) => (hero.casts.includes(k) ? hero.circles?.[k] ?? 0 : -1)));
			return { ok: best >= (r.circle ?? 0), label: `Lançar magias${r.casts === "qualquer" ? "" : r.casts === "arcana" ? " arcanas" : " divinas"}${r.circle ? ` de ${r.circle}º nível` : ""}`, ...(best >= 0 ? { have: `você chega ao ${best}º` } : {}) };
		}
		if (r.type) return { ok: hero.feats.filter((f) => f.id !== feat.id && feats.find((x) => x.id === f.id)?.type === r.type).length >= r.count, label: r.count > 1 ? `Outros ${r.count} talentos da Tormenta` : "Outro talento da Tormenta" };
		if (r.alignment) return alignmentRule(r.alignment, hero.alignment);
		if (r.race) return { ok: list(r.race).includes(hero.race), label: `Raça: ${orList(list(r.race).map((id) => races?.find((x) => x.id === id)?.name ?? RACE_NAMES[id] ?? pretty(id)))}` };
		if (r.size) return { ok: list(r.size).includes(hero.size), label: `Tamanho ${orList(list(r.size).map((id) => SIZE_NAMES[id] ?? id))}` };
		if (r.deity) return r.deity === "none" ? { ok: !hero.deity, label: "Não ter divindade" } : { ok: list(r.deity).includes(hero.deity), label: `Devoto de ${orList(list(r.deity).map(godOf))}` };
		if (r.devotee) {
			const allowed = deities.filter((d) => d.powers.includes(feat.id));
			const isDevotee = hero.features.includes("devoto") || hero.feats.some((f) => f.id === "devoto");
			return { ok: isDevotee && (allowed.some((d) => d.id === hero.deity) || !!hero.deityExtra?.includes(feat.id)), label: `Devoto de ${orList(allowed.map((d) => d.name))}` };
		}
		if (r.worshipper) {
			const god = deities.find((d) => d.id === choice);
			if (!god) return { ok: false, label: "Escolher um deus" };
			const kin = [hero.race, ...Object.keys(hero.classes)];
			return { ok: hero.race === "humano" || "clerigo" in hero.classes || god.worshippers.some((w) => w === "*" || kin.includes(w)), label: `Ser adorador típico de ${god.name}` };
		}
		if (r.proficient) return { ok: true, label: "Usar a arma ou armadura escolhida" }; // a escolha já é feita entre as que o personagem usa
		return { ok: false, label: `Confira no livro${r.text ? `: ${r.text}` : ""}` };
	};
	return (feat.requires ?? []).map((requirement) => {
		const { ok, label, have } = rule(requirement);
		return { ok, text: !ok && have ? `${label} (${have})` : label, label, requirement };
	});
}
/** Só os que faltam. */
export const unmetRequirements = (feat, hero, book) => requirementList(feat, hero, book).filter((r) => !r.ok);

/**
 * O livro deixa ter este talento de novo?
 * "stack" soma sempre; "uses" dá outro uso por dia; "choice" exige escolha diferente; sem marcação, uma vez só.
 */
export function canRepeatFeat(feat, have = [], choice) {
	const same = have.filter((f) => f.id === feat.id);
	if (!same.length || feat.repeat === "stack" || feat.repeat === "uses") return true;
	return feat.repeat === "choice" && !!choice && !same.some((f) => sameChoice(f.choice, choice));
}
