/**
 * Metamagia (talentos metamágicos, p. 106–108): o que cada uma muda na magia. Funções puras, testadas.
 * Reconhece pelo nome gravado na magia ("Ampliar Magia", "Magia Ampliada", "ampliada"…).
 */
import { hasDice } from "./rules.js";

/** Metamagias do livro com custo em PM (lista da ficha da magia e do Montador). */
export const METAMAGIAS = [
	{ name: "Acelerar Magia", pm: 4, hint: "Lançar vira ação livre (uma vez por rodada)." },
	{ name: "Ampliar Magia", pm: 3, hint: "Dobra a área." },
	{ name: "Aumentar Magia", pm: 1, hint: "Dobra o alcance em metros." },
	{ name: "Elevar Magia", pm: 1, hint: "+1 nível de magia por PM (sobe a CD, até o 9º)." },
	{ name: "Estender Magia", pm: 1, hint: "Dobra a duração." },
	{ name: "Magia Sem Gestos", pm: 1, hint: "Sem componente gestual." },
	{ name: "Magia Silenciosa", pm: 1, hint: "Sem componente verbal." },
	{ name: "Maximizar Magia", pm: 3, hint: "Dados no valor máximo." },
	{ name: "Potencializar Magia", pm: 2, hint: "+50% no dano ou cura rolados." },
	// Outros livros (Compilado de Talentos, p. 30–37): somam o PM; o efeito é aplicado pelo mestre
	{ name: "Esculpir Magia", pm: 1, hint: "Troca a forma da área: cilindro de raio 3 m, cone de 9 m, esfera de raio 6 m, linha de 30 m ou quadrado de 9 m." },
	{ name: "Magia Congelante", pm: 1, hint: "Quem falhar no teste fica enredado por 1 rodada." },
	{ name: "Magia Corrosiva", pm: 1, hint: "Metade do dano outra vez na rodada seguinte." },
	{ name: "Magia Duradoura", pm: 6, hint: "Dura um dia. Não vale para instantânea, permanente, de concentração nem de dano por rodada (errata)." },
	{ name: "Magia Eletrizante", pm: 1, hint: "Quem falhar no teste fica atordoado por 1 rodada." },
	{ name: "Magia Explosiva", pm: 1, hint: "Quem falhar no teste é jogado 3 m para trás e cai." },
	{ name: "Magia Piedosa", pm: 0, hint: "O dano vira não letal." },
	{ name: "Toque Longínquo", pm: 1, hint: "Magia de toque alcança 12 m, com ataque de toque à distância." },
];

const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** @returns {{area:number, range:number, duration:number, maximize:boolean, empower:boolean, quicken:boolean, raise:number}} */
export function metaEffects(list = []) {
	const out = { area: 1, range: 1, duration: 1, maximize: false, empower: false, quicken: false, raise: 0 };
	for (const m of list) {
		const n = norm(m.name);
		if (/invoca|cura/.test(n)) continue; // Potencializar Invocação / Cura são outros talentos
		if (/\bampli/.test(n)) out.area = 2;
		else if (/\baument/.test(n)) out.range = 2;
		else if (/\bestend/.test(n)) out.duration = 2;
		else if (/\bmaximiz/.test(n)) out.maximize = true;
		else if (/\bpotencializ/.test(n)) out.empower = true;
		else if (/\baceler/.test(n)) out.quicken = true;
		else if (/\belev/.test(n)) out.raise += Math.max(0, parseInt(m.pm) || 0);
	}
	return out;
}

/** "6d6 + 3" → "36 + 3". O dado que rola de novo no máximo (1d4x) vale o máximo uma vez. */
export function maximizeFormula(f) {
	return String(f).replace(/(\d*)d(\d+)x?/gi, (_, n, faces) => String((Number(n) || 1) * Number(faces)));
}

/** Fórmula única com Maximizar/Potencializar (dano por turno). */
export function metaFormula(f, meta = {}) {
	if (!hasDice(f)) return f;
	const max = meta.maximize ? maximizeFormula(f) : f;
	if (!meta.empower) return max;
	return meta.maximize ? `${max} + floor((${f}) / 2)` : `floor((${f}) * 1.5)`;
}

/** Duração em turnos multiplicada: "10" → "20"; "1d4" → "(1d4) * 2". */
export function multiplyTurns(turns, by = 1) {
	const t = String(turns ?? "").trim();
	if (!t || by === 1) return t;
	return hasDice(t) ? `(${t}) * ${by}` : String((parseInt(t) || 0) * by);
}
