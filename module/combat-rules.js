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
	for (const chunk of String(text ?? "").split(/[;,/\n]+/)) {
		const c = norm(chunk);
		const num = c.match(/(\d+)/);
		if (!num) continue;
		const key = Object.keys(ENERGY_WORDS).sort((a, b) => b.length - a.length).find((w) => c.includes(w));
		if (key) out[ENERGY_WORDS[key]] = Math.max(out[ENERGY_WORDS[key]] ?? 0, parseInt(num[1]));
	}
	return out;
}

/** Ataque contra a CA do alvo. */
export function attackOutcome({ d20, total, ac, threshold = 20 }) {
	const nat = Number(d20) || 0;
	const auto = nat === 20 ? "20" : nat === 1 ? "1" : null;
	const hit = auto === "20" ? true : auto === "1" ? false : Number(total) >= Number(ac);
	const crit = hit && nat >= Math.min(20, Number(threshold) || 20);
	return { hit, crit, auto };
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
export function reduceDamage({ parts = [], multiplier = 1, rd = "", re = "", attack = {} }) {
	// Sem arredondar parte por parte nem zerar parte negativa (−2 de For tira do total): arredonda só os somatórios
	const scaled = parts.map((p) => ({ type: p.type ?? "", total: (Number(p.total) || 0) * multiplier }));
	const base = Math.max(0, Math.floor(scaled.reduce((s, p) => s + p.total, 0)));
	const isPhysical = (t) => PHYSICAL.has(t) || (!t && attack.fromWeapon);
	const physical = scaled.filter((p) => isPhysical(p.type));
	const physTotal = Math.max(0, physical.reduce((s, p) => s + p.total, 0));
	const physTypes = new Set(physical.map((p) => p.type).filter(Boolean));

	// RD: a maior que vale contra este ataque (RDs diferentes não se somam)
	let rdUsed = 0;
	let rdValue = 0;
	let unknown = [];
	for (const r of parseRD(rd)) {
		const bypassed = r.bypass.some((b) => (b === "magic" && attack.magic) || (b === attack.material) || physTypes.has(b));
		if (bypassed) continue;
		if (r.value > rdValue) {
			rdValue = r.value;
			unknown = r.unknown;
		}
	}
	if (physTotal > 0 && rdValue > 0) rdUsed = Math.min(physTotal, rdValue);

	// RE: por tipo de energia
	const resist = parseRE(re);
	const reUsed = {};
	for (const [type, value] of Object.entries(resist)) {
		const tot = Math.max(0, scaled.filter((p) => p.type === type).reduce((s, p) => s + p.total, 0));
		if (tot > 0) reUsed[type] = Math.min(tot, value);
	}
	const reTotal = Object.values(reUsed).reduce((s, v) => s + v, 0);
	const raw = scaled.reduce((s, p) => s + p.total, 0);
	const final = Math.min(base, Math.max(0, Math.floor(raw - rdUsed - reTotal)));
	const r1 = (v) => Math.round(v * 10) / 10; // só para mostrar (ex.: 1,5 de fogo absorvido)
	for (const k of Object.keys(reUsed)) reUsed[k] = r1(reUsed[k]);
	return { base, final, rd: r1(rdUsed), re: reUsed, unknown: rdUsed ? unknown : [], rdValue };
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
 * Duração em rodadas de um efeito, nos dois formatos (antigo: duration.rounds/startRound/startTurn;
 * v14: duration.value + units "rounds" e início em start.round/turn).
 * @returns {{rounds:number, startRound:number|null, startTurn:number}}
 */
export function durationOf(fx) {
	const d = fx?.duration ?? {};
	const rounds = Number(d.rounds) || (["rounds", "round"].includes(d.units) ? Number(d.value) || 0 : 0);
	const start = d.start ?? fx?.start ?? {};
	const sr = d.startRound ?? start.round;
	return { rounds, startRound: sr === undefined || sr === null || sr === "" ? null : Number(sr), startTurn: Number(d.startTurn ?? start.turn ?? 0) || 0 };
}

/** Atualização de duração do efeito (os dois formatos; o Foundry descarta o que não usar).
 *  Antigo: duration.rounds/startRound/startTurn/combat. v14: duration.value/units e start na raiz. */
export function durationData(rounds, combat) {
	const started = !!combat?.started;
	const round = started ? combat.round : null;
	const turn = started ? combat.turn : null;
	const cid = started ? combat.id : null;
	return {
		duration: { rounds, startRound: round, startTurn: turn, combat: cid, value: rounds, units: "rounds" },
		start: { round, turn, combat: cid },
	};
}

/** Combate em que a contagem começou (qualquer formato). */
export function durationCombat(fx) {
	return fx?.duration?.combat ?? fx?.start?.combat ?? fx?.duration?.start?.combat ?? null;
}

/** O que um teste bem-sucedido faz, pelo texto da magia: "negates" (anula), "half" (metade) ou "" (não diz). */
export function saveEffectFromText(text) {
	const t = norm(String(text ?? "").replace(/<[^>]*>/g, " "));
	const m = t.match(/teste de resistencia:?\s*([^.;]*)/);
	const seg = m ? m[1] : t;
	const neg = /anula/.test(seg);
	const half = /metade/.test(seg);
	if (neg && half) return ""; // depende do alvo: metade com aviso para o mestre conferir
	if (neg) return "negates";
	if (half) return "half";
	return "";
}
