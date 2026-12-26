/**
 * Regras puras de alvo, acerto, resistência e redução de dano (sem Foundry: testáveis em node).
 * Livro, Cap. 9: 1 natural sempre erra / 20 natural sempre acerta; crítico = d20 na margem de ameaça E acerto
 * (sem rolagem de confirmação). Teste de resistência: 1 natural sempre falha, 20 natural sempre passa.
 * Redução de Dano: só ataques físicos (corte, esmagamento, perfuração); o que vem depois da barra fura a RD.
 * Resistência a Energia: ignora parte do dano de um tipo de energia, por ataque.
 */

const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export const PHYSICAL = new Set(["slashing", "piercing", "bludgeoning"]);
export const ENERGY = new Set(["acid", "lightning", "fire", "cold", "thunder", "necrotic"]);

/** Palavras (sem acento) → tipo de energia. */
const ENERGY_WORDS = {
	acido: "acid",
	eletricidade: "lightning",
	eletrico: "lightning",
	eletrica: "lightning",
	fogo: "fire",
	frio: "cold",
	sonico: "thunder",
	sonoro: "thunder",
	"energia negativa": "necrotic",
	negativa: "necrotic",
	necrotico: "necrotic",
};

/** Tipo de energia citado num texto ("vulnerabilidade a frio" → "cold"), ou undefined. */
export function energyIn(text) {
	const c = norm(text);
	return ENERGY_WORDS[Object.keys(ENERGY_WORDS).sort((a, b) => b.length - a.length).find((w) => c.includes(w))];
}

/** O que fura a RD, reconhecido automaticamente. O resto fica como "não verificado" (a RD é aplicada). */
const BYPASS_WORDS = {
	magica: "magic",
	magico: "magic",
	magia: "magic",
	adamante: "adamante",
	prata: "prata",
	"prata alquimica": "prata",
	corte: "slashing",
	cortante: "slashing",
	perfuracao: "piercing",
	perfurante: "piercing",
	esmagamento: "bludgeoning",
	contusao: "bludgeoning",
	impacto: "bludgeoning",
};

/**
 * "5 / Tormenta", "10/mágica", "3/cortante ou perfurante", "5", "RD 5/—; 2/adamante".
 * @returns {{value:number, bypass:string[], unknown:string[]}[]}
 */
export function parseRD(text) {
	const out = [];
	for (const chunk of String(text ?? "").split(/[;,\n]+/)) {
		const m = norm(chunk).match(/(\d+)\s*(?:\/\s*(.*))?$/);
		if (!m) continue;
		const value = parseInt(m[1]);
		const words = (m[2] ?? "").split(/\s+(?:ou|e)\s+|\s*\/\s*/).map((w) => w.trim()).filter((w) => w && !/^[-—–]+$/.test(w));
		const bypass = [];
		const unknown = [];
		for (const w of words) {
			if (BYPASS_WORDS[w]) bypass.push(BYPASS_WORDS[w]);
			else unknown.push(w);
		}
		if (value > 0) out.push({ value, bypass, unknown });
	}
	return out;
}

/**
 * "Fogo 10 / Frio 5", "fogo 10, frio 5", "Resistência a eletricidade 10".
 * @returns {Object<string, number>}  tipo de energia → valor
 */
export function parseRE(text) {
	const out = {};
	let waiting = []; // "fogo, frio e ácido 10": o valor vem no fim e vale para todas
	for (const chunk of String(text ?? "").split(/[;,/\n]+/).flatMap((c) => ((c.match(/\d+/g) ?? []).length > 1 ? c.trim().split(/^\d/.test(c.trim()) ? /\s+(?:e\s+)?(?=\d)/ : /(?<=\d)\s+(?:e\s+)?(?=\D)/) : [c]))) {
		const c = norm(chunk);
		const types = [...new Set(c.split(/\s+/).map((w) => energyIn(w)).concat(energyIn(c)).filter(Boolean))];
		const num = c.match(/(\d+)/);
		if (!num) { waiting.push(...types); continue; }
		for (const type of types.length ? [...waiting, ...types] : []) out[type] = Math.max(out[type] ?? 0, parseInt(num[1]));
		waiting = [];
	}
	return out;
}

/** Poder da arma → a tendência que ela representa na RD ("5/Bondosa"). */
const ALIGNED = { sagrada: /^(bondos|bem$|bom$)/, profana: /^(malign|mal$|mau$)/, axiomatica: /^(leal|leais|ordeir|ordem$)/, anarquica: /^(caotic|caos$)/ };
/** Ataque contra a CA do alvo. */
export function attackOutcome({ d20, total, ac, threshold = 20 }) {
	const nat = Number(d20) || 0;
	const auto = nat === 20 ? "20" : nat === 1 ? "1" : null;
	const hit = auto === "20" ? true : auto === "1" ? false : Number(total) >= Number(ac);
	const crit = hit && nat >= Math.min(20, Number(threshold) || 20);
	return { hit, crit, auto };
}

/**
 * Caixas da janela de ataque (Básico, p. 226–231). `miss`: chance de falha em %, rolada depois de acertar.
 * Quem está com a condição Invisível já abre com a caixa marcada.
 */
export function attackSituations({ melee, preciseShot = false, invisible = false, noCharge = "", helplessTarget = false, range = 0, rangeTimes = 1, mounted = false, mountedShot = false, position = null }) {
	// Distância (p. 142): até o dobro do alcance −2, até o quádruplo −4; além disso não dá para atirar
	const step = melee ? 0 : (Number(range) || 0) * rangeTimes;
	const m = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
	const list = [
		melee && ["investida", noCharge ? `Investida (${noCharge}: não pode)` : "Investida (−2 na sua CA até o próximo turno)", 2],
		melee && ["flanco", "Flanqueando o alvo", 2],
		["alto", "Em posição mais alta", 1],
		["invisivel", "Você está invisível para o alvo", 4],
		!melee && !preciseShot && ["corpo", "Alvo em combate corpo a corpo", -4],
		step > 0 && ["longe", `Alvo entre ${m(step)} e ${m(step * 2)} m`, -2],
		step > 0 && ["muito-longe", `Alvo entre ${m(step * 2)} e ${m(step * 4)} m`, -4],
		!melee && mounted && ["montado", "Sua montaria andou nesta rodada", mountedShot ? -2 : -4],
		["naoletal", "Causar dano não letal com arma letal (ou o contrário)", -4],
		["cobertura", "Alvo com cobertura (+4 na CA dele)", -4],
		["camuflagem", "Alvo com camuflagem", 0, 20],
		["camuflagem-total", "Alvo com camuflagem total ou que você não vê", 0, 50],
	];
	// Pela posição dos tokens (module/posicao.js): já vem marcado, quem ataca pode tirar
	const far = position && step > 0 ? (position.meters > step * 2 ? "muito-longe" : position.meters > step ? "longe" : "") : "";
	const seen = (id) => Boolean(position) && ((id === "flanco" && position.flanking) || (id === "corpo" && position.engaged) || (far !== "" && id === far));
	const coup = helplessTarget ? [{ id: "sit-misericordia", name: "Golpe de misericórdia (ação completa, alvo indefeso)", value: "crítico", active: false, auto: true }] : [];
	return coup.concat(list.filter(Boolean).map(([id, name, n, miss]) => ({ id: `sit-${id}`, name, value: miss ? `${miss}% de falha` : `${n > 0 ? "+" : ""}${n}`, active: (id === "invisivel" && invisible) || seen(id), ...(miss ? { miss } : {}) })));
}

/** Ataque de toque: magia ou objeto com ataque próprio, arma de energia brilhante, item marcado como toque ou atacante incorpóreo. */
/**
 * Dreno: quem ataca ganha o dano causado, no máximo os PV que o alvo tinha (decisão da mesa).
 * @param {{kind:string, dealt:number, had:number, living?:boolean}} o  kind: "hp" (cura) ou "temp" (PV temporários)
 */
export function drainAmount({ kind = "", dealt = 0, had = 0, living = true }) {
	return kind && living ? Math.max(0, Math.min(dealt, had)) : 0;
}

/** Investida montada (p. 100 e 137): a lança montada dobra; Investida Implacável dobra arma comum e triplica lança. */
export function mountedCharge({ mounted, melee, name = "", relentless = false }) {
	if (!mounted || !melee) return null;
	const times = 1 + (/lan[çc]a/i.test(name) && (relentless || /montada/i.test(name)) ? 1 : 0) + (relentless ? 1 : 0);
	return times > 1 ? { id: "sit-investida-montada", name: "Investida montada", value: `×${times}`, times } : null;
}

/** Dano dobrado junto do crítico: os multiplicadores se somam (×2 e ×2 = ×3), não se multiplicam. */
export const damageTimes = (critical = 1, times = 1) => 1 + (critical - 1) + (times - 1);

export function isTouchAttack(item) {
	const f = item?.flags?.trpg ?? {};
	return ["msak", "rsak"].includes(item?.system?.actionType) || Boolean(f.touch) || Boolean(item?.actor?.statuses?.has?.("incorporeo")) || (f.forged?.sel?.poderes ?? []).includes("energiaBrilhante");
}

/** Testes opostos: maior total vence; empate, o maior bônus; bônus iguais, null = rolar de novo (Básico, cap. 4). */
export function opposedWinner(a, b) {
	if (a.total !== b.total) return a.total > b.total ? "a" : "b";
	const [x, y] = [a, b].map((r) => r.total - r.d20);
	return x === y ? null : x > y ? "a" : "b";
}

/**
 * Teste oposto com o empate resolvido: totais e bônus iguais, os dois rolam de novo (p. 79).
 * @param {{total:number, d20:number}} mine  @param {number} bonus do outro lado  @param {() => Promise<number>|number} d20
 * @returns {{winner:"a"|"b", theirs:{total:number,d20:number}, again:number[]|null}} again = totais da nova rolagem
 */
export async function settleOpposed(mine, bonus, d20) {
	const roll = async (b) => { const n = await d20(); return { total: n + b, d20: n }; };
	let me = mine, theirs = await roll(bonus), again = null;
	for (let i = 0; i < 20; i++) {
		const winner = opposedWinner(me, theirs);
		if (winner) return { winner, theirs, again };
		me = await roll(mine.total - mine.d20);
		theirs = await roll(bonus);
		again = [me.total, theirs.total];
	}
	return { winner: "b", theirs, again };
}

/** Teste de resistência contra a CD. */
export function saveOutcome({ d20, total, dc }) {
	const nat = Number(d20) || 0;
	const auto = nat === 20 ? "20" : nat === 1 ? "1" : null;
	const success = auto === "20" ? true : auto === "1" ? false : Number(total) >= Number(dc);
	return { success, auto };
}

/**
 * Total de cada parte de dano a partir dos termos já rolados. `counts[i]` = quantos termos a parte i ocupa
 * (as partes são unidas por um "+"). Só soma e subtração; com outro operador devolve null (aplica como um todo).
 * @param {{total?:number, number?:number, operator?:string}[]} terms
 * @param {number[]} counts
 * @returns {number[]|null}
 */
/** Parte que começa com "−" (For 8: "-1") entra na primeira: o Foundry junta "+ -" num sinal só e o dano por tipo se perdia. */
export function foldNegativeParts(parts, data = {}) {
	for (let i = parts.length - 1; i > 0; i--) {
		const text = String(parts[i]).replace(/@([\w.]+)/g, (m, k) => k.split(".").reduce((o, p) => o?.[p], data) ?? m).trim();
		if (!text.startsWith("-")) continue;
		parts[0] = `${parts[0]} - ${text.slice(1).trim()}`;
		parts.splice(i, 1);
	}
	return parts;
}

/** Soma de cada parte do dano já rolado (ou null se não der para separar). */
export function damagePartTotals(terms, counts) {
	const totals = [];
	let i = 0;
	for (let p = 0; p < counts.length; p++) {
		if (p > 0) {
			const sep = terms[i];
			if (sep?.operator !== "+") return null;
			i++;
		}
		let sum = 0;
		let sign = 1;
		for (let k = 0; k < counts[p]; k++, i++) {
			const t = terms[i];
			if (!t) return null;
			if (t.operator !== undefined) {
				if (t.operator === "+") sign = 1;
				else if (t.operator === "-") sign = -1;
				else return null;
				continue;
			}
			const v = Number(t.total ?? t.number);
			if (!Number.isFinite(v)) return null;
			sum += sign * v;
			sign = 1;
		}
		totals.push(sum);
	}
	return totals;
}

/**
 * Dano final num alvo: multiplicador (dobro/metade), depois RD (uma vez, só na parte física) e RE (por tipo).
 * @param {{parts:{type:string,total:number}[], multiplier?:number, rd?:string, re?:string,
 *          attack?:{magic?:boolean, material?:string, fromWeapon?:boolean}}} o
 * @returns {{base:number, final:number, rd:number, re:Object<string,number>, unknown:string[], rdValue:number}}
 */
/** Um acerto com arma causa no mínimo 1 de dano, antes da RD (p. 226): Força negativa não zera nem cura. */
export function minimumDamage(parts, fromWeapon) {
	const sum = parts.reduce((s, p) => s + (Number(p.total) || 0), 0);
	return !fromWeapon || !parts.length || sum >= 1 ? parts : parts.map((p, i) => (i ? p : { ...p, total: (Number(p.total) || 0) + 1 - sum }));
}

export function reduceDamage({ parts = [], multiplier = 1, rd = "", re = "", attack = {}, immune = [], vulnerable = [], undead = false, incorporeal = false, d100 = 100, pools = {} }) {
	// Sem arredondar parte por parte nem zerar parte negativa (−2 de For tira do total): arredonda só os somatórios
	let scaled = parts.map((p) => ({ type: p.type ?? "", total: (Number(p.total) || 0) * multiplier }));
	const base = Math.max(0, Math.floor(scaled.reduce((s, p) => s + p.total, 0)));
	const isPhysical = (t) => PHYSICAL.has(t) || (!t && attack.fromWeapon);
	const r1 = (v) => Math.round(v * 10) / 10; // só para mostrar (ex.: 1,5 de fogo absorvido)

	// Incorpóreo (p. 239 e 277): só magia, arma mágica ou outro incorpóreo atinge; mesmo assim 50% de ignorar. Essência sempre pega
	let ghost = "";
	if (incorporeal && !attack.incorporeal && !attack.ghostTouch && scaled.some((p) => p.type !== "force")) {
		if (!attack.magic) ghost = "Incorpóreo: ataque comum não atinge";
		else if (d100 <= 50) ghost = `Incorpóreo: 50% de ignorar, tirou ${d100}`;
		if (ghost) scaled = scaled.filter((p) => p.type === "force");
	}
	// Morto-vivo: energia negativa cura
	let heal = 0;
	if (undead) {
		heal = Math.max(0, Math.floor(scaled.filter((p) => p.type === "necrotic").reduce((s, p) => s + p.total, 0)));
		scaled = scaled.filter((p) => p.type !== "necrotic");
	}
	// Imunidade tira o tipo; vulnerabilidade a energia soma metade (p. 277)
	const no = new Set(immune), weak = new Set(vulnerable);
	const immuneUsed = {}, weakUsed = {};
	scaled = scaled.filter((p) => {
		const type = p.type || (isPhysical(p.type) ? "physical" : "");
		if (!no.has(type) && !(no.has("physical") && isPhysical(p.type))) return true;
		// Proteção com reserva: absorve só o que resta; o excesso segue para RE e PV
		const room = pools.immune?.[type] === undefined ? Infinity : Math.max(0, pools.immune[type] - (immuneUsed[type] ?? 0)), took = Math.min(p.total, room);
		immuneUsed[type] = r1((immuneUsed[type] ?? 0) + took);
		p.total -= took;
		return p.total > 0;
	});
	for (const p of scaled) {
		if (!weak.has(p.type) && !(weak.has("physical") && isPhysical(p.type))) continue;
		weakUsed[p.type] = r1((weakUsed[p.type] ?? 0) + p.total / 2);
		p.total *= 1.5;
	}

	const physical = scaled.filter((p) => isPhysical(p.type));
	const physTotal = Math.max(0, physical.reduce((s, p) => s + p.total, 0));
	const physTypes = new Set(physical.map((p) => p.type).filter(Boolean));

	// RD: a maior que vale contra este ataque (RDs diferentes não se somam)
	let rdUsed = 0;
	let rdValue = 0;
	let unknown = [];
	for (const r of attack.ignoresRd ? [] : parseRD(rd)) {
		const bypassed = r.bypass.some((b) => (b === "magic" && attack.magic) || (b === attack.material) || physTypes.has(b)) || (r.unknown ?? []).some((w) => (attack.powers ?? []).some((p) => ALIGNED[p]?.test(norm(w))));
		if (bypassed) continue;
		if (r.value > rdValue) {
			rdValue = r.value;
			unknown = r.unknown;
		}
	}
	if (physTotal > 0 && rdValue > 0) rdUsed = Math.min(physTotal, rdValue, pools.rd ?? Infinity);

	// RE: por tipo de energia
	const resist = parseRE(re);
	const reUsed = {};
	for (const [type, value] of Object.entries(resist)) {
		const tot = Math.max(0, scaled.filter((p) => p.type === type).reduce((s, p) => s + p.total, 0));
		if (tot > 0) reUsed[type] = Math.min(tot, value);
	}
	const reTotal = Object.values(reUsed).reduce((s, v) => s + v, 0);
	const raw = scaled.reduce((s, p) => s + p.total, 0);
	const final = Math.max(0, Math.floor(raw - rdUsed - reTotal));
	for (const k of Object.keys(reUsed)) reUsed[k] = r1(reUsed[k]);
	return { base, final, rd: r1(rdUsed), re: reUsed, unknown: rdUsed ? unknown : [], rdValue, immune: immuneUsed, vulnerable: weakUsed, ghost, heal };
}

/* -------------------------------------------- */
/*  Condições com duração em rodadas            */
/* -------------------------------------------- */

/**
 * Condição de N rodadas aplicada na rodada R, no turno T, dura até a rodada R+N, turno T (o mesmo ponto da
 * iniciativa N rodadas depois). Sem rodada inicial (aplicada fora do combate): ainda não conta.
 * @returns {{expired:boolean, left:number|null}}
 */
export function roundsStatus({ rounds, startRound, startTurn = 0 } = {}, { round, turn = 0 } = {}) {
	const n = Number(rounds) || 0;
	if (n <= 0) return { expired: false, left: null };
	if (startRound === null || startRound === undefined || !Number.isFinite(Number(round))) return { expired: false, left: n };
	const end = Number(startRound) + n;
	const expired = round > end || (round === end && Number(turn) >= Number(startTurn || 0));
	const left = Math.max(0, end - round + (Number(turn) >= Number(startTurn || 0) ? 0 : 1));
	return { expired, left: expired ? 0 : Math.max(1, left) };
}

/**
 * Duração em rodadas de um efeito. v14: duration.value + units "rounds", início em start.round/turn.
 * O formato antigo (duration.rounds/startRound/startTurn) só é lido quando não há `units`: no v14 são atalhos obsoletos.
 * @returns {{rounds:number, startRound:number|null, startTurn:number}}
 */
export function durationOf(fx) {
	const d = fx?.duration ?? {};
	const v14 = d.units !== undefined;
	const n = Number(v14 ? (["rounds", "round"].includes(d.units) ? d.value : 0) : d.rounds);
	const start = (v14 ? fx.start : { round: d.startRound, turn: d.startTurn }) ?? {};
	const sr = start.round;
	return {
		rounds: Number.isFinite(n) ? n : 0,
		startRound: sr === undefined || sr === null || sr === "" ? null : Number(sr),
		startTurn: Number(start.turn ?? 0) || 0,
	};
}

/**
 * O efeito já devia ter acabado pelo relógio do mundo? No v14 o Foundry só marca como vencido; apagar é com o sistema.
 * @returns {number|null}  há quantos segundos venceu; null = ainda vale (ou não tem prazo)
 */
export function overdue(fx, now, roundTime = 6) {
	const { rounds } = durationOf(fx);
	const time = fx?._source?.start?.time ?? fx?.start?.time;
	if (rounds > 0 && Number.isFinite(time) && time !== null) return now >= time + rounds * roundTime ? now - time - rounds * roundTime : null;
	return fx?.duration?.expired === true ? 0 : null;
}

/** Atualização de duração do efeito (formato v14: duration.value/units e start na raiz). */
export function durationData(rounds, combat) {
	const started = !!combat?.started;
	const time = globalThis.game?.time?.worldTime; // a hora em que começou: é por ela que vence fora do combate
	return {
		duration: { value: rounds, units: "rounds", expired: false },
		start: { round: started ? combat.round : null, turn: started ? combat.turn : null, combat: started ? combat.id : null, ...(Number.isFinite(time) ? { time } : {}) },
	};
}

/**
 * O combate avançou para um turno ainda não contado? (voltar o turno, repetir ou mudar a iniciativa não conta de novo)
 * @param {Map<string,number[]>} seen  último [rodada, turno] contado por combate
 */
export function isNewTurn(seen, combat, changed, options = {}) {
	if (!combat?.started || !("round" in changed || "turn" in changed) || options?.direction < 0) return false;
	// A ordem mudou (atrasar, preparar): é o mesmo turno em outra posição
	if (options?.trpgReorder) {
		const last = seen.get(combat.id);
		if (last?.[0] === combat.round && last[1] === options.trpgReorder.from) seen.set(combat.id, [combat.round, combat.turn]);
		return false;
	}
	const last = seen.get(combat.id);
	if (last && (combat.round < last[0] || (combat.round === last[0] && combat.turn <= last[1]))) return false;
	seen.set(combat.id, [combat.round, combat.turn]);
	return true;
}

/** Id do combate em que a contagem começou. Lido no efeito, start.combat é o documento (null se o combate foi apagado). */
export function durationCombat(fx) {
	const c = fx?._source?.start?.combat ?? fx?.start?.combat ?? null;
	return typeof c === "string" ? c : c?.id ?? null;
}

/**
 * O que um teste bem-sucedido faz, pelo texto da magia: "negates" (anula), "half" (metade) ou "" (não diz).
 * Vale o cabeçalho "Teste de Resistência:" (até o fim da linha); sem ele, só "anula/metade" ligado a
 * Fortitude, Reflexos ou Vontade ("anula" solto no texto pode ser outra coisa).
 */
export function saveEffectFromText(text) {
	const t = norm(String(text ?? "").replace(/<br\s*\/?>|<\/(?:p|div|li|h\d)>/gi, "\n").replace(/<[^>]*>/g, " "));
	const head = t.match(/teste de resistencia[ \t]*:[ \t]*([^.;\n]*)/);
	const seg = head ? head[1] : (t.match(/(?:fortitude|reflexos|vontade)[^.;\n]{0,40}?(?:anula|metade)/g) ?? []).join(" ");
	const neg = /anula/.test(seg);
	const half = /metade/.test(seg);
	if (neg && half) return ""; // depende do alvo: metade com aviso para o mestre conferir
	if (neg) return "negates";
	if (half) return "half";
	return "";
}
