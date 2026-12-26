/**
 * Jornada: viagem, clima, custo de vida, eventos e testes estendidos (Básico p. 241–244). Regras puras; a janela fica em
 * jornada-ui.js e a do Foundry em apps/jornada.js. Testado em trpg-preview/test/jornada.test.mjs.
 */
const num = (n) => Number(String(n ?? "").replace(",", ".")) || 0;

/* ---- Viagem (p. 242) ---- */
/** @returns {{perHour:number, perDay:number, days:number, hours:number}} km; deslocamento do mais lento, terreno e clima cortam pela metade cada */
export function travel({ km = 0, speed = 9, rough = false, badWeather = false, run = false }) {
	const cut = (rough ? 0.5 : 1) * (badWeather ? 0.5 : 1) * (run ? 2 : 1);
	const perHour = num(speed) * 0.5 * cut;
	const perDay = num(speed) * 4 * cut;
	return { perHour, perDay, days: perDay > 0 ? Math.ceil(num(km) / perDay - 1e-9) : 0, hours: perHour > 0 ? num(km) / perHour : 0 };
}
/** Testes do dia: guia, perdido e corrida. */
export const guideDC = 15;
export const noticeDC = (lostDays) => Math.max(0, 20 - num(lostDays));
export const recoverDC = (lostDays) => 15 + num(lostDays);
export const runDC = (before) => 15 + num(before);

/* ---- Clima (p. 243–244) ---- */
const far = (v) => ({ target: "attack.ranged", value: v });
const see = (v) => ({ target: "skill.prc", value: v });
/** fx = o que muda nas fichas quando o mestre liga; bad = viagem pela metade. */
export const WEATHER = {
	limpo: { name: "Tempo bom", icon: "fa-sun", note: "Sem efeito em jogo.", fx: [] },
	nublado: { name: "Nublado, vento fraco", icon: "fa-cloud", note: "Sem efeito em jogo.", fx: [] },
	vento: { name: "Vento forte", icon: "fa-wind", note: "−2 em ataques à distância. 50% de chance de apagar chamas; dissipa névoa mágica em 4 rodadas.", fx: [far(-2)] },
	neblina: { name: "Neblina", icon: "fa-smog", bad: true, note: "Camuflagem até 1,5 m e camuflagem total além disso.", fx: [] },
	chuva: { name: "Chuva", icon: "fa-cloud-rain", bad: true, note: "−4 em Percepção e −2 em ataques à distância; 50% de chance de apagar chamas.", fx: [see(-4), far(-2)] },
	neve: { name: "Neve", icon: "fa-snowflake", bad: true, note: "−4 em Percepção; o chão vira terreno difícil (metade do deslocamento).", fx: [see(-4)] },
	granizo: { name: "Granizo", icon: "fa-cloud-meatball", bad: true, note: "−4 em Percepção e 1d3 de dano por minuto a quem está exposto.", fx: [see(-4)] },
	vendaval: { name: "Vendaval", icon: "fa-wind", bad: true, note: "−4 em ataques à distância; apaga chamas e dissipa névoa mágica em 1 rodada.", fx: [far(-4)] },
	tempestade: { name: "Tempestade", icon: "fa-cloud-bolt", bad: true, note: "−8 em Percepção e −4 em ataques à distância. Uma vez por minuto um raio atinge alguém ao acaso: 5d10 de eletricidade.", fx: [see(-8), far(-4)] },
	furacao: { name: "Furacão", icon: "fa-tornado", bad: true, note: "Sem ataques à distância. A cada rodada, Fortitude CD 15: Grandes ou menores caem; Médios ou menores são arrastados 1d4 × 1,5 m (1d4 de dano por 1,5 m).", fx: [see(-8)] },
};
/** O livro não traz tabela de sorteio: estas chances são uma sugestão nossa, por região. Somam 100. */
export const REGIONS = {
	temperado: { name: "Temperado", odds: { limpo: 40, nublado: 22, vento: 10, neblina: 6, chuva: 15, vendaval: 2, tempestade: 5 } },
	frio: { name: "Frio ou montanha", odds: { limpo: 28, nublado: 20, vento: 12, neblina: 8, neve: 22, granizo: 4, vendaval: 4, tempestade: 2 } },
	umido: { name: "Selva, pântano ou litoral", odds: { limpo: 25, nublado: 18, vento: 8, neblina: 14, chuva: 24, tempestade: 10, furacao: 1 } },
	seco: { name: "Deserto ou planície seca", odds: { limpo: 68, nublado: 8, vento: 14, vendaval: 7, chuva: 2, tempestade: 1 } },
};
export function rollWeather(region, d100) {
	let left = d100;
	const odds = Object.entries((REGIONS[region] ?? REGIONS.temperado).odds);
	for (const [id, n] of odds) { if (left <= n) return id; left -= n; }
	return odds.at(-1)[0];
}

/* ---- Custo de vida (p. 244) ---- */
export const LIVING = { pobre: { name: "Pobre", cost: 10, cha: -2 }, medio: { name: "Médio", cost: 50, cha: 0 }, rico: { name: "Rico", cost: 100, cha: 1 }, luxuoso: { name: "Luxuoso", cost: 200, cha: 2 } };
const CHA_SKILLS = ["ani", "atu", "dip", "eng", "inti", "jog", "obinf"];
export const livingFx = (id) => (LIVING[id]?.cha ? CHA_SKILLS.map((k) => ({ target: `skill.${k}`, value: LIVING[id].cha })) : []);
/** Tira o custo do dinheiro da ficha (em cobre: PL 1000, TO 100, TP 10, T$ 1), trocando o que for preciso. null = não tem. */
export function payFrom(currency, gold) {
	const worth = { pp: 1000, gp: 100, sp: 10, cp: 1 };
	let left = Object.entries(worth).reduce((s, [k, w]) => s + Math.floor(num(currency?.[k])) * w, 0) - Math.round(gold * 100);
	if (left < 0) return null;
	const out = {};
	// Mantém a platina que sobrou; o troco vem em ouro, prata e cobre
	out.pp = Math.min(Math.floor(num(currency?.pp)), Math.floor(left / 1000)); left -= out.pp * 1000;
	for (const k of ["gp", "sp", "cp"]) { out[k] = Math.floor(left / worth[k]); left -= out[k] * worth[k]; }
	return out;
}

/* ---- Eventos do mestre ---- */
/** Uma linha por evento: "peso | texto" ou só o texto (peso 1). */
export function readEvents(text) {
	return String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(\d+)\s*\|\s*(.+)$/); return m ? { weight: Math.max(1, Number(m[1])), text: m[2] } : { weight: 1, text: l }; });
}
export function rollEvent(events, rnd = Math.random) {
	const total = events.reduce((s, e) => s + e.weight, 0);
	let at = rnd() * total;
	return events.find((e) => (at -= e.weight) < 0) ?? events.at(-1) ?? null;
}
export const DEFAULT_EVENTS = `6 | Dia tranquilo. Nada acontece.
2 | Viajantes vindo no sentido contrário trazem notícias do próximo povoado.
2 | A trilha está bloqueada: árvore caída, ponte quebrada ou deslizamento. Dar a volta custa meio dia.
2 | Rastros frescos de algo grande cruzam o caminho.
1 | Um mercador com a carroça atolada pede ajuda e paga com informação ou desconto.
1 | Acampamento abandonado às pressas. A comida ainda está quente.
1 | Alguém segue o grupo de longe e some quando é procurado.
1 | Um santuário de beira de estrada, bem cuidado, sem ninguém por perto.
1 | Bandidos cobram pedágio. São menos do que tentam parecer.
1 | Um animal ferido, com uma marca que alguém do grupo reconhece.
1 | Ruínas que não estão no mapa.
1 | À noite, luzes se movem entre as árvores.
1 | Patrulha local faz perguntas e quer ver documentos ou uma boa história.
1 | Encontro com uma criatura da região (use o Bestiário).`;

/* ---- Testes estendidos (p. 241) ---- */
export const TASKS = { 3: "Simples", 6: "Média", 9: "Alta", 12: "Incrível" };
export const newTask = (name = "") => ({ name, skill: "", dc: 15, goal: 6, ok: 0, bad: 0, step: 0 });
/** Soma um resultado: "ok" | "bad". Três falhas antes dos sucessos = falha total. */
export function advance(task, result) {
	if (taskState(task) !== "andando") return task;
	return { ...task, [result]: num(task[result]) + 1 };
}
export const taskState = (t) => (num(t.ok) >= num(t.goal) ? "sucesso" : num(t.bad) >= 3 ? "falha" : "andando");
/** Penalidade acumulada (opcional): −2 por falha, por exemplo. */
export const taskPenalty = (t) => num(t.step) * num(t.bad) || 0;

/** O que a jornada soma em cada ficha: clima ligado pelo mestre e padrão de vida. @returns fx[] com source */
export function journeyFx({ weather = "", active = false } = {}, living = "", isPlayer = true) {
	const w = active ? WEATHER[weather] : null;
	return [
		...(w?.fx ?? []).map((e, i) => ({ ...e, id: `clima.${i}`, source: w.name })),
		...(isPlayer ? livingFx(living).map((e, i) => ({ ...e, id: `vida.${i}`, source: `Padrão de vida: ${LIVING[living].name}` })) : []),
	];
}
