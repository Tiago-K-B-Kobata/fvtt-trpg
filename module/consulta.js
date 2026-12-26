/**
 * Consulta rápida: ações, manobras, situações, condições e palavras da ficha, em resumo próprio com a página do Módulo Básico.
 * Também explica as siglas da ficha ao passar o mouse. Busca pura, testada em trpg-preview/test/consulta.test.mjs.
 */
import { CONDITIONS } from "./rules.js";

const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const signed = (n) => `${n < 0 ? "−" : "+"}${Math.abs(n)}`;
export const GROUPS = { turno: "No seu turno", manobra: "Manobras", situacao: "Situações", vida: "Dano e cura", magia: "Magia", condicao: "Condições", palavra: "Palavras da ficha" };

const BOOK = [
	["turno", "O que dá para fazer no turno", "Uma ação padrão e uma de movimento, ou duas de movimento, ou uma completa. Ações livres e reações não gastam nada.", 225],
	["turno", "Atacar corpo a corpo", "Ação padrão. d20 + BBA + Força contra a CA de um alvo no seu alcance (1,5 m para Pequenos e Médios).", 226],
	["turno", "Atacar à distância", "Ação padrão. d20 + BBA + Destreza. Alcance normal; até o dobro −2; até o quádruplo −4. Alvo em corpo a corpo: −4.", 226],
	["turno", "Ataque de toque", "Só precisa encostar: o alvo se defende com um teste de Reflexos contra o seu ataque, em vez da CA.", 226],
	["turno", "Fintar", "Ação padrão. Enganação contra Iniciativa do alvo. Vencendo, ele fica desprevenido no seu próximo ataque, até o fim da próxima rodada.", 227],
	["turno", "Investida", "Ação completa. Avance em linha reta até o dobro do deslocamento (mínimo 3 m) e ataque com +2. Você fica com −2 na CA até o próximo turno.", 227],
	["turno", "Golpe de misericórdia", "Ação completa contra alvo indefeso ao seu lado: acerto crítico automático, e ele testa Fortitude (CD 10 + dano) ou morre.", 227],
	["turno", "Corrida", "Ação completa. Anda bem mais que o deslocamento; veja Atletismo.", 227],
	["turno", "Preparar", "Ação padrão. Diga o que vai fazer e em que situação; a ação acontece quando a situação surgir, antes do seu próximo turno.", 227],
	["turno", "Atrasar", "Ação livre. Baixe a sua Iniciativa para agir mais tarde. Vale pelo resto do combate.", 227],
	["turno", "Levantar, sacar, beber poção", "Cada um é uma ação de movimento. Largar item e jogar-se no chão são livres.", 227],
	["turno", "Recuar e ataque de oportunidade", "Sair de perto de um inimigo, lançar magia ou atirar ao lado dele dá a ele um ataque grátis. Recuar, Acrobacia e Magias em Combate evitam.", 225],
	["manobra", "Como funciona uma manobra", "Teste oposto de ataque corpo a corpo: BBA + Força dos dois lados, ±4 por categoria de tamanho.", 226],
	["manobra", "Agarrar", "O agarrado sofre −2 em ataques, fica desprevenido e não se move. Você ocupa uma mão e anda pela metade.", 226],
	["manobra", "Atropelar", "Passa pelo alvo e o derruba, se ele resistir e perder. Pode ser ação livre numa investida.", 227],
	["manobra", "Derrubar", "O alvo cai no chão.", 227],
	["manobra", "Desarmar", "Derruba um item que o alvo está segurando.", 227],
	["manobra", "Empurrar", "Empurra 1,5 m, mais 1,5 m a cada 5 pontos de diferença. Você avança junto.", 227],
	["manobra", "Separar", "Acerta o item que o alvo segura, para quebrar.", 227],
	["situacao", "Flanquear", "Você e um aliado em lados opostos do inimigo: +2 no ataque corpo a corpo. A ficha marca sozinha pela posição dos tokens.", 230],
	["situacao", "Camuflagem", "20% de chance de errar; total (não dá para ver), 50%. Visão na penumbra ignora a comum por escuridão; visão no escuro ignora a total.", 230],
	["situacao", "Cobertura", "Algo protege o alvo: +4 na CA dele. Cobertura total não pode ser atacada.", 230],
	["situacao", "Terreno difícil", "Mover-se custa o dobro. No mapa, a diagonal também custa o dobro.", 228],
	["situacao", "Desprevenido", "Perde Destreza e ½ nível na CA. Acontece no começo da luta, contra invisível e ao lançar magia em combate.", 230],
	["vida", "0 PV ou menos", "Cai inconsciente e sangrando. No começo do turno, Constituição CD 15; falhou, perde 1d4 PV. Cura CD 15 ou qualquer cura estanca.", 228],
	["vida", "Quando morre", "Quando os PV negativos chegam à metade do total. Com 30 PV, morre em −15.", 228],
	["vida", "Descanso", "Oito horas de sono recuperam PV igual ao seu nível e todos os PM, uma vez por dia. Interrupção séria, como um combate, estraga o descanso.", 228],
	["vida", "Dano não letal", "Derruba, mas não mata. Usar arma comum assim (ou o contrário) dá −4 no ataque.", 228],
	["vida", "Redução de dano (RD)", "Tira esse tanto de cada dano de arma. “5/mágica”: arma mágica ignora.", 230],
	["vida", "Acerto crítico", "Tirou um número da margem da arma (como 19–20) e acertou: multiplica o dano. 20 natural sempre acerta, 1 sempre erra.", 223],
	["magia", "Lançar magia", "Gasta PM igual ao nível da magia (nível 0 é de graça). A CD do teste do alvo é 10 + nível da magia + atributo-chave.", 146],
	["magia", "Concentração", "Sofreu dano enquanto lança ou mantém: Vontade CD 10 + dano + nível da magia, ou perde.", 146],
	["magia", "Magia de armadura", "Magia arcana com armadura ou escudo pode falhar (bardo em armadura leve não). Magia divina nunca falha por isso.", 146],
	["palavra", "PV", "Pontos de vida: quanto dano você aguenta."],
	["palavra", "PM", "Pontos de magia (ou mana): gastos para lançar magias e usar alguns poderes. Voltam com o descanso."],
	["palavra", "CA", "Classe de armadura: o número que o ataque do inimigo precisa alcançar. 10 + ½ nível + Destreza + armadura + escudo."],
	["palavra", "BBA", "Bônus base de ataque: quanto a sua classe ajuda a acertar."],
	["palavra", "RD", "Redução de dano: tira esse tanto de cada golpe."],
	["palavra", "RE", "Resistência a energia: tira esse tanto do dano daquele tipo (fogo, frio, ácido…)."],
	["palavra", "CD", "Classe de dificuldade: o número que o teste precisa alcançar."],
	["palavra", "ND", "Nível de desafio de um inimigo: ND igual ao nível do grupo é uma luta justa para quatro."],
	["palavra", "Fortitude", "Resistência do corpo: veneno, doença, frio, morte súbita. Usa Constituição."],
	["palavra", "Reflexos", "Resistência da esquiva: explosões, armadilhas, sopros. Usa Destreza."],
	["palavra", "Vontade", "Resistência da mente: medo, ilusão, controle. Usa Sabedoria."],
	["palavra", "Iniciativa", "Ordem dos turnos no combate."],
	["palavra", "Deslocamento", "Quantos metros anda com uma ação de movimento. Cada quadrado tem 1,5 m."],
	["palavra", "Treinada", "Perícia em que você é bom: soma nível + 3. As outras somam metade do nível."],
	["palavra", "Ponto de ação", "Gaste para somar um dado num teste ou na CA (1d4 no começo, até 1d12 no 17º nível), ter uma ação a mais, repetir uma resistência ou recuperar PV. Um por benefício a cada rodada."],
	["palavra", "Metamagia", "Muda uma magia (mais alcance, dano máximo…) gastando mais PM."],
];
const EFFECT = { attack: "ataques", melee: "ataques corpo a corpo", ac: "CA", acMelee: "CA corpo a corpo", acRanged: "CA contra tiros", save: "resistências", reflex: "Reflexos", skill: "perícias", ability: "testes de habilidade", str: "Força", dex: "Destreza", initiative: "Iniciativa", perception: "Percepção", strDexSkills: "perícias de Força e Destreza" };
function conditionLine(c) {
	const nums = Object.entries(EFFECT).filter(([k]) => typeof c[k] === "number" && c[k]).map(([k, t]) => `${signed(c[k])} em ${t}`);
	return [nums.length ? `${nums.join(", ")}.` : "", c.flatFooted ? "Fica desprevenido." : "", c.halfSpeed ? "Metade do deslocamento." : "", c.notes ?? ""].filter(Boolean).join(" ");
}
/** [{ group, name, text, page }] */
export const ENTRIES = [
	...BOOK.map(([group, name, text, page]) => ({ group, name, text, page })),
	...Object.values(CONDITIONS).map((c) => ({ group: "condicao", name: c.label, text: conditionLine(c), page: 239 })).filter((e) => e.text),
];
/** Procura em nome e texto, sem acento; nome primeiro. */
export function search(q, group = "") {
	const words = plain(q).split(/\s+/).filter(Boolean);
	const hit = ENTRIES.filter((e) => (!group || e.group === group) && words.every((w) => plain(`${e.name} ${e.text}`).includes(w)));
	const inName = (e) => (words.length && words.every((w) => plain(e.name).includes(w)) ? 0 : 1);
	return hit.map((e, i) => [e, i]).sort(([a, i], [b, j]) => inName(a) - inName(b) || i - j).map(([e]) => e);
}

const WORDS = new Map(BOOK.filter(([g]) => g === "palavra").map(([, name, text]) => [plain(name), text]));
for (const [short, long] of [["fort", "fortitude"], ["ref", "reflexos"], ["von", "vontade"]]) WORDS.set(short, `${long[0].toUpperCase()}${long.slice(1)}. ${WORDS.get(long)}`);
/** Explica as siglas da ficha ao passar o mouse (só onde ainda não há explicação). */
export function explainWords(root) {
	let n = 0;
	for (const el of root?.querySelectorAll?.(".sheet-header span, .sheet-header label, .sheet-header h4, .trpg-combat-tab h4, .trpg-combat-tab .label, .trpg-combat-tab label, .trpg-combat-tab span") ?? []) {
		if (el.childElementCount || el.title || el.closest("[title]")) continue;
		const text = WORDS.get(plain(el.textContent.trim()));
		if (text) { el.title = text; n++; }
	}
	return n;
}
