/**
 * Regras de Tormenta RPG (Módulo Básico, Jambô 2013) em funções puras, sem dependência do Foundry.
 * Testadas em trpg-preview/test/rules.test.mjs. Páginas citadas = numeração impressa do livro.
 */

/* -------------------------------------------- */
/*  Tamanho (p. 230) e manobras (p. 226)        */
/* -------------------------------------------- */

/** Chaves de tamanho do sistema (herdadas do dnd5e) → categorias de Tormenta. */
export const SIZE_ORDER = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"];

/** Chaves usadas em CONFIG.TRPG.actorSizes deste sistema (infimo/diminuto/colossal) → chaves canônicas. */
const SIZE_ALIASES = { infimo: "fine", diminuto: "dim", colossal: "col", minimo: "tiny", pequeno: "sm", medio: "med", grande: "lg", enorme: "huge", descomunal: "grg" };

const SIZE_ATTACK_AC = { fine: 8, dim: 4, tiny: 2, sm: 1, med: 0, lg: -1, huge: -2, grg: -4, col: -8 };

/**
 * Modificadores por tamanho.
 * - attack/ac: tabela da p. 230 (o mesmo valor soma no ataque e na CA).
 * - stealth: ±4 por categoria a partir de Médio (Pequeno +4 … Colossal −16).
 * - maneuver: +4 por categoria acima de Médio, −4 por categoria abaixo (p. 226).
 * @param {string} size
 */
export function sizeModifiers(size) {
	size = SIZE_ALIASES[size] ?? size;
	const idx = SIZE_ORDER.indexOf(size);
	const steps = idx < 0 ? 0 : idx - SIZE_ORDER.indexOf("med"); // >0 maior que Médio
	return {
		attack: SIZE_ATTACK_AC[size] ?? 0,
		ac: SIZE_ATTACK_AC[size] ?? 0,
		stealth: steps === 0 ? 0 : -4 * steps,
		maneuver: steps === 0 ? 0 : 4 * steps,
	};
}

/** Posição do tamanho na tabela (Ínfimo = 0). */
export const sizeIndex = (size) => SIZE_ORDER.indexOf(SIZE_ALIASES[size] ?? size);

/** Tamanho depois de crescer ou encolher algumas categorias. */
export function stepSize(size, steps = 0) {
	const at = SIZE_ORDER.indexOf(SIZE_ALIASES[size] ?? size);
	return at < 0 || !steps ? size : SIZE_ORDER[Math.max(0, Math.min(SIZE_ORDER.length - 1, at + steps))];
}

const DICE_UP = { "1": "1d2", "1d2": "1d3", "1d3": "1d4", "1d4": "1d6", "1d6": "1d8", "1d8": "2d6", "1d10": "2d8", "2d4": "2d6", "1d12": "3d6", "2d6": "3d6", "2d8": "3d8", "3d6": "4d6", "3d8": "4d8", "4d6": "6d6", "4d8": "6d8", "6d6": "8d6" };
const DICE_DOWN = { "1d2": "1", "1d3": "1d2", "1d4": "1d3", "1d6": "1d4", "1d8": "1d6", "1d10": "1d8", "2d4": "1d6", "1d12": "1d10", "2d6": "1d8", "2d8": "1d10", "3d6": "2d6", "3d8": "2d8", "4d6": "3d6", "4d8": "3d8", "6d6": "4d6", "6d8": "4d8", "8d6": "6d6" };
/** Dano da arma algumas categorias de tamanho acima ou abaixo (p. 130): só o primeiro dado muda. */
export function stepDamage(formula, steps = 0) {
	return String(formula ?? "").replace(/\d*d\d+/i, (d) => {
		let out = d.toLowerCase().replace(/^d/, "1d");
		for (let i = 0; i < Math.abs(steps); i++) out = (steps > 0 ? DICE_UP : DICE_DOWN)[out] ?? out;
		return out;
	});
}

/** O tamanho está na faixa [menor, maior]? */
export function sizeInRange(size, [min, max]) {
	const at = (s) => SIZE_ORDER.indexOf(SIZE_ALIASES[s] ?? s);
	return at(size) >= at(min) && at(size) <= at(max);
}

/** Manobras de combate (p. 226–227). Fintar é teste de Enganação (p. 227), tratado à parte. */
export const MANEUVERS = ["agarrar", "atropelar", "derrubar", "desarmar", "empurrar", "separar"];

/* -------------------------------------------- */
/*  Condições (p. 230 e p. 239)                 */
/* -------------------------------------------- */

/**
 * Efeitos numéricos de cada condição. Campos:
 *  attack (todas as jogadas de ataque), melee, ranged, ac, acMelee/acRanged (CA contra ataques corpo a corpo/à distância),
 *  save, reflex, skill, ability (testes de habilidade), str/dex (no valor da habilidade), initiative, perception,
 *  strDexSkills (perícias de For/Des), halfSpeed, flatFooted (desprevenido → CA −4), notes (texto).
 * Tabela conferida com a p. 239; o mestre pode ajustar aqui.
 */
export const CONDITIONS = {
	abalado: { label: "Abalado", attack: -2, save: -2, skill: -2, ability: -2, notes: "Abalado de novo → apavorado." },
	agarrado: { label: "Agarrado", attack: -2, flatFooted: true, notes: "Só ataca com armas leves e não pode se mover." },
	apavorado: { label: "Apavorado", attack: -2, save: -2, skill: -2, ability: -2, notes: "Foge da fonte do medo; se lutar, penalidades de abalado." },
	atordoado: { label: "Atordoado", flatFooted: true, notes: "Incapaz de agir." },
	caido: { label: "Caído", melee: -4, acMelee: -4, acRanged: 4, halfSpeed: true, notes: "Inimigos +4 corpo a corpo e −4 à distância contra você." },
	cego: { label: "Cego", flatFooted: true, ac: -4, strDexSkills: -4, halfSpeed: true, notes: "50% de chance de errar qualquer ataque. CA total −8 (desprevenido + cego)." },
	confuso: { label: "Confuso", notes: "Veja a magia confusão." },
	desprevenido: { label: "Desprevenido", flatFooted: true },
	enjoado: { label: "Enjoado", notes: "Só uma ação padrão ou de movimento por rodada." },
	enredado: { label: "Enredado", attack: -2, dex: -4, halfSpeed: true, notes: "Não pode correr nem fazer investidas." },
	exausto: { label: "Exausto", str: -6, dex: -6, halfSpeed: true, notes: "Não pode correr nem fazer investidas. Fatigado/exausto de novo → inconsciente." },
	fascinado: { label: "Fascinado", perception: -4, notes: "Fica parado observando; qualquer ameaça óbvia anula." },
	fatigado: { label: "Fatigado", str: -2, dex: -2, notes: "Não pode correr nem fazer investidas. Fatigado de novo → exausto." },
	inconsciente: { label: "Inconsciente", helpless: true, notes: "Indefeso e incapaz de agir." },
	incorporeo: { label: "Incorpóreo", notes: "Só magia, arma mágica ou outro incorpóreo atinge, com 50% de falhar (essência não falha). Seus ataques são de toque." },
	indefeso: { label: "Indefeso", helpless: true, notes: "CA 5 + modificador de tamanho; sofre golpes de misericórdia." },
	invisivel: { label: "Invisível", notes: "Camuflagem total; inimigos ficam desprevenidos contra seus ataques." },
	investida: { label: "Em investida", ac: -2, notes: "Guarda aberta até o início do próximo turno." },
	lento: { label: "Lento", attack: -1, ac: -1, reflex: -1, halfSpeed: true, notes: "Só uma ação padrão ou de movimento por rodada." },
	montado: { label: "Montado", notes: "Usa o deslocamento da montaria. Atirar com ela andando: −4. Se você ou ela sofrer dano: Cavalgar CD = dano. Magia: Vontade CD 15 + nível." },
	ofuscado: { label: "Ofuscado", attack: -1 },
	paralisado: { label: "Paralisado", helpless: true, zeroStrDex: true, notes: "For e Des efetivas 0; CA 5 + tamanho; pode realizar ações mentais." },
	pasmo: { label: "Pasmo", notes: "Incapaz de agir, mas defende-se normalmente." },
	sangrando: { label: "Sangrando", notes: "Início do turno: Constituição CD 15; falha = 1d4 de dano." },
	surdo: { label: "Surdo", initiative: -4, perception: -4, notes: "Vontade (CD 10 + nível da magia) para lançar magias." },
	surpreendido: { label: "Surpreendido", flatFooted: true, notes: "Não age na primeira rodada." },
};

/** Soma os efeitos das condições ativas. Condições repetidas não acumulam (cada uma conta uma vez). */
export function conditionModifiers(active = []) {
	const total = { attack: 0, melee: 0, ranged: 0, ac: 0, acMelee: 0, acRanged: 0, save: 0, reflex: 0, skill: 0, ability: 0, str: 0, dex: 0, initiative: 0, perception: 0, strDexSkills: 0, halfSpeed: false, flatFooted: false, helpless: false, zeroStrDex: false };
	const seen = new Set();
	for (const id of active) {
		const c = CONDITIONS[id];
		if (!c || seen.has(id)) continue;
		seen.add(id);
		for (const k of Object.keys(total)) {
			if (typeof total[k] === "boolean") total[k] = total[k] || Boolean(c[k]);
			else total[k] += Number(c[k] ?? 0);
		}
	}
	// Abalado + apavorado não somam (apavorado já inclui as penalidades de abalado): fica a mais severa.
	if (seen.has("abalado") && seen.has("apavorado")) {
		for (const k of ["attack", "save", "skill", "ability"]) total[k] -= CONDITIONS.abalado[k];
	}
	if (total.flatFooted) total.ac -= 4; // Desprevenido: CA −4 (p. 239)
	return total;
}

/* -------------------------------------------- */
/*  Magia (Cap. 8)                              */
/* -------------------------------------------- */

/**
 * Custo em PM: 1 por nível da magia (nível 0 = grátis) + metamagia (p. 145; Talentos de Magia).
 * @param {number} level          nível/círculo da magia
 * @param {number} metamagicPM    PM extra da metamagia
 * @param {number[]} [idjTable]   tabela de custo do Império de Jade (índice = círculo), se usada
 */
export function spellCost(level, metamagicPM = 0, idjTable = null) {
	const lvl = Math.max(0, Number(level) || 0);
	const base = idjTable ? Number(idjTable[lvl] ?? lvl) : lvl;
	return Math.max(0, base + (Number(metamagicPM) || 0));
}

/** CD da magia = 10 + nível da magia + mod da habilidade-chave (+ bônus) (p. 149). */
export function spellDC(level, abilityMod, bonus = 0) {
	return 10 + (Number(level) || 0) + (Number(abilityMod) || 0) + (Number(bonus) || 0);
}

/** CD de habilidade de classe/talento = 10 + ½ nível + mod (+ bônus). */
export function abilityDC(characterLevel, abilityMod, bonus = 0) {
	return 10 + Math.floor((Number(characterLevel) || 0) / 2) + (Number(abilityMod) || 0) + (Number(bonus) || 0);
}

/** A fórmula tem dados rolados (ex.: "2d6+1")? Dano fixo não ganha ½ nível (p. 148). */
export function hasDice(formula) {
	return /\d*d\d+/i.test(String(formula ?? ""));
}

/**
 * Atributo do ataque de magia (p. 147–148): raio = ataque de toque à distância (Des);
 * toque = ataque de toque desarmado (For).
 * @param {"msak"|"rsak"} actionType
 */
export function spellAttackAbility(actionType) {
	return actionType === "rsak" ? "dex" : "str";
}

/**
 * Quem paga PM quando (p. 145–146).
 * @param {"prepared"|"spontaneous"} mode
 * @returns {{payOnPrepare: boolean, payOnCast: boolean}}
 */
export function castingPayment(mode) {
	return mode === "spontaneous" ? { payOnPrepare: false, payOnCast: true } : { payOnPrepare: true, payOnCast: false };
}

/**
 * Repreparar no descanso: refaz as mesmas cópias da preparação anterior enquanto houver PM,
 * na ordem dada (p. 145–146: preparar custa o PM da magia por cópia).
 * @param {{id:string, planned:number, cost:number}[]} spells
 * @param {number} availablePM     PM disponíveis após o descanso
 * @returns {{counts:Object<string,number>, spent:number, remaining:number, short:string[]}}
 */
export function planReprepare(spells = [], availablePM = 0) {
	let pm = Math.max(0, Number(availablePM) || 0);
	const counts = {};
	const short = [];
	for (const s of spells) {
		const want = Math.max(0, Number(s.planned) || 0);
		const cost = Math.max(0, Number(s.cost) || 0);
		let n = 0;
		for (let i = 0; i < want; i++) {
			if (pm >= cost) {
				pm -= cost;
				n++;
			} else {
				short.push(s.id);
				break;
			}
		}
		counts[s.id] = n;
	}
	return { counts, spent: Math.max(0, Number(availablePM) || 0) - pm, remaining: pm, short };
}

/**
 * Pagar PM usando primeiro os PM temporários (como o dano consome primeiro PV temporários).
 * @returns {{temp:number, value:number}|null}  novos valores, ou null se não houver PM suficiente
 */
export function payMagicPoints({ value = 0, temp = 0 } = {}, cost = 0) {
	const c = Math.max(0, Number(cost) || 0);
	const t = Math.max(0, Number(temp) || 0);
	const v = Number(value) || 0;
	if (c === 0) return { temp: t, value: v }; // magia grátis (truque/prece) sai mesmo com PM zerado ou negativo
	if (t + v < c) return null;
	const fromTemp = Math.min(t, c);
	return { temp: t - fromTemp, value: v - (c - fromTemp) };
}

/* -------------------------------------------- */
/*  Dano de arma (p. 223)                       */
/* -------------------------------------------- */

/**
 * Extras de dano de arma: corpo a corpo/arremesso = ½ nível + For; disparo = ½ nível.
 * @param {object} p
 * @param {number} p.level        nível do personagem
 * @param {number} p.strMod
 * @param {boolean} p.addStr      soma a Força? (corpo a corpo, arremesso, arco composto)
 * @returns {{halfLevel:number, str:number}}
 */
export function weaponDamageExtras({ level = 0, strMod = 0, addStr = true } = {}) {
	return { halfLevel: Math.floor((Number(level) || 0) / 2), str: addStr ? Number(strMod) || 0 : 0 };
}

/**
 * A fórmula de dano já tem a Força ou o ½ nível digitados? (ex.: "1d8 + @mod", "1d6 + @abilities.str.mod",
 * "1d8 + @details.halfLevel"). Evita somar duas vezes com o dano automático.
 * @param {string[]|string} parts
 * @returns {{str:boolean, halfLevel:boolean}}
 */
export function formulaBonusesTyped(parts) {
	const f = (Array.isArray(parts) ? parts : [parts]).join(" ");
	const strRe = new RegExp(String.raw`@mod\b|@abilities\.str\.mod|@for\b`, "i");
	const halfRe = new RegExp(String.raw`@details\.halfLevel|@halfLevel|@meionivel|@(?:details\.level|nivel)\s*\/\s*2`, "i");
	return { str: strRe.test(f), halfLevel: halfRe.test(f) };
}

/* -------------------------------------------- */
/*  Listas guardadas em flags                   */
/* -------------------------------------------- */

/**
 * Condicionais, rolagens personalizadas e recursos extras ficam em flags como objeto por id
 * ({ id: {...} }) porque os campos do formulário do Foundry não atualizam listas corretamente.
 * Aceita também lista (formato antigo). Ordena por `sort`.
 * @returns {object[]} itens com `id`
 */
export function flagList(value) {
	// A chave do flag é o id que a ficha usa para editar/apagar: ela vence um "id" guardado dentro da entrada
	const arr = Array.isArray(value) ? value : Object.entries(value ?? {}).map(([id, v]) => ({ ...(v ?? {}), id }));
	return arr.filter((v) => v && typeof v === "object").sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0));
}

/* -------------------------------------------- */
/*  Moedas — base em Tibar de ouro (p. 128)     */
/* -------------------------------------------- */

/**
 * Junta moedas pequenas em maiores até o TO (TC→TP→TO). TL (platina) não é criada.
 * cp = Tibar de cobre, sp = prata, gp = ouro, pp = platina.
 */
export function convertCurrencyToGold(curr) {
	const c = { cp: 0, sp: 0, gp: 0, pp: 0, ...curr };
	const up = (from, to, each) => {
		const n = Math.floor((Number(c[from]) || 0) / each);
		if (n <= 0) return; // nada a juntar (ou valor negativo: não cria troco)
		c[from] = (Number(c[from]) || 0) - n * each;
		c[to] = (Number(c[to]) || 0) + n;
	};
	up("cp", "sp", 10);
	up("sp", "gp", 10);
	return c;
}

/* -------------------------------------------- */
/*  Metamagia (várias por magia)                */
/* -------------------------------------------- */

/**
 * Metamagias de uma magia, em ordem: flags.trpg.metamagics ({id: {name, pm, sort}}). Magia antiga com um campo só
 * (flags.trpg.metamagic + metamagicPM) vira uma linha "legado" até ser editada na ficha.
 * @param {object} tflags  flags.trpg da magia
 * @returns {{id:string, name:string, pm:number}[]}
 */
export function metamagicList(tflags = {}) {
	const list = flagList(tflags?.metamagics).map((m) => ({ id: m.id, name: String(m.name ?? ""), pm: Math.max(0, parseInt(m.pm) || 0) }));
	if (list.length) return list;
	const name = String(tflags?.metamagic ?? "").trim();
	const pm = Math.max(0, parseInt(tflags?.metamagicPM) || 0);
	return name || pm ? [{ id: "legado", name, pm }] : [];
}

/** PM extra de todas as metamagias da magia. */
export function metamagicTotal(list = []) {
	return list.reduce((s, m) => s + (Math.max(0, parseInt(m.pm) || 0)), 0);
}

/* -------------------------------------------- */
/*  PV negativos (regra da mesa)                */
/* -------------------------------------------- */

/**
 * Estado pelos PV: com PV 0 ou menos o personagem ainda pode ser curado; ao chegar a −metade dos PV máximos, morre
 * (máx. 30 e 45 de dano → −15 = morto).
 * @returns {{state:"ok"|"negativo"|"morto", deathAt:number}}  deathAt = PV em que morre (negativo, arredondado p/ baixo)
 */
export function hpState(value, max, frail = false) {
	const v = Number(value) || 0;
	if (!((Number(max) || 0) > 0)) return { state: "ok", deathAt: 0 }; // ficha sem PV máximos: não marca nada
	const deathAt = frail ? 0 : -Math.ceil((Math.max(0, Number(max) || 0)) / 2); // construto e morto-vivo: destruídos com 0 PV (p. 279 e 298)
	if (v <= deathAt && (frail || deathAt < 0)) return { state: "morto", deathAt };
	if (v <= 0) return { state: "negativo", deathAt };
	return { state: "ok", deathAt };
}

/* -------------------------------------------- */
/*  Cópias preparadas: PM pago por cópia        */
/* -------------------------------------------- */

/**
 * PM pago por cópia preparada (flags.trpg.preparedCosts). Cópias sem registro (magias antigas) valem o custo atual.
 * @returns {number[]} exatamente `count` valores
 */
export function preparedCopyCosts(costs, count, current) {
	const list = (Array.isArray(costs) ? costs : []).map((c) => Math.max(0, parseInt(c) || 0)).slice(0, Math.max(0, count));
	while (list.length < count) list.push(Math.max(0, parseInt(current) || 0));
	return list;
}

/**
 * Lançar uma cópia preparada: usa a de maior PM pago; se a magia ficou mais cara depois de preparar
 * (metamagia acrescentada, círculo mudou), cobra só a diferença.
 * @returns {{extra:number, remaining:number[]}}
 */
export function castPreparedCopy(costs, count, current) {
	const list = preparedCopyCosts(costs, count, current).sort((a, b) => b - a);
	const best = list.shift() ?? 0;
	return { extra: Math.max(0, (parseInt(current) || 0) - best), remaining: list };
}

/* -------------------------------------------- */
/*  Condicionais de CD (cadastrados pelo jogador) */
/* -------------------------------------------- */

/**
 * Soma os condicionais de CD que valem para um caso. Alvos: "dc" (tudo), "dc.ability" (habilidades/talentos),
 * "dc.spell" (todas as magias), "dc.list.<arcana|divina>" (lista da magia), "dc.school.<escola/elemento>".
 * Valores não numéricos são ignorados. CD não tem janela de rolagem: todos valem sempre.
 * @param {{target:string, value:string|number}[]} conds
 * @param {{kind?:"spell"|"ability", list?:string, school?:string}} ctx
 */
export function dcBonusFor(conds = [], { kind = null, list = "", school = "" } = {}) {
	let total = 0;
	for (const c of conds ?? []) {
		const t = String(c?.target ?? "");
		const v = String(c?.value ?? "").trim().replace(/^\+/, "");
		if (!/^-?\d+$/.test(v)) continue;
		const ok = t === "dc"
			|| (t === "dc.ability" && kind === "ability")
			|| (t === "dc.spell" && kind === "spell")
			|| (kind === "spell" && list && t === `dc.list.${list}`)
			|| (kind === "spell" && [].concat(school || []).some((sc) => sc && t.startsWith("dc.school.") && t.slice(10).split("|").includes(sc)));
		if (ok) total += Number(v);
	}
	return total;
}

/* -------------------------------------------- */
/*  Modo de conjuração da classe                */
/* -------------------------------------------- */

const NAME_MODE = [
	[/^(mago|clerigo|druida|paladino|ranger)\b/, "prepared"],
	[/^(bardo|feiticeiro)\b/, "spontaneous"],
];

/**
 * Modo de conjuração de uma classe: o campo "Conjuração" da classe; vazio = pelo nome das classes do livro
 * (Mago, Clérigo, Druida, Paladino, Ranger preparam; Bardo, Feiticeiro são espontâneos); senão "".
 * @returns {"prepared"|"spontaneous"|"mixed"|""}
 */
export function classCastingMode(cls) {
	if (!cls) return "";
	const flag = cls.flags?.trpg?.castingMode ?? (typeof cls.getFlag === "function" ? cls.getFlag("trpg", "castingMode") : undefined);
	if (["prepared", "spontaneous", "mixed"].includes(flag)) return flag;
	const name = String(cls.name ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
	return NAME_MODE.find(([re]) => re.test(name))?.[1] ?? "";
}

/**
 * Classe conjuradora "automática" de uma magia sem classe escolhida: a única classe do personagem que conjura
 * (modo definido, ou progressão de magia). Com duas ou mais, não escolhe (o jogador escolhe na magia).
 */
export function autoSpellClass(classes = []) {
	const casters = classes.filter((c) => classCastingMode(c) || (c.system?.spellcasting?.progression && c.system.spellcasting.progression !== "none"));
	return casters.length === 1 ? casters[0] : null;
}

/** Carga em quilos (Básico, p. 141): 3 × Força sem penalidade; 10 × Força é o máximo. */
export function carryLimits(str, sizeMod = 1) {
	const base = Math.max(0, Number(str) || 0) * sizeMod;
	return { light: Math.round(base * 30) / 10, max: base * 10 };
}

/** Nome das reservas de PM (cada classe conjuradora tem a sua, p. 45). Com uma só, sem nome. */
export function mpPoolLabels(classes, mainId, pools) {
	const name = (id) => classes.find((c) => c.flags?.trpg?.livro?.id === id)?.name ?? id;
	return { main: pools.length && mainId ? name(mainId) : "", extra: pools.map((p) => ({ name: name(p.classId), value: p.value, max: p.max, path: p.path })) };
}
