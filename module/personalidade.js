/** Nome, aparência, jeito, objetivo e segredo para NPCs. Tabelas próprias do sistema (não são do livro). Puro. */
const NAMES = {
	humano: [["Alden", "Brisa", "Caio", "Dalva", "Edran", "Fiora", "Garen", "Helena", "Ivar", "Jonas", "Kaila", "Lúcio", "Mirela", "Nestor", "Odila", "Petra", "Rufo", "Selene", "Tadeu", "Vânia"], ["Monteclaro", "Pedraforte", "do Moinho", "Vaz", "Corvalan", "da Ponte", "Ferreiro", "Valdris", "Rochabranca", "do Cais", "Salgueiro", "Tormes"]],
	anao: [["Borin", "Dagna", "Durgan", "Helga", "Kordan", "Magda", "Orsik", "Runa", "Thorgar", "Ulda"], ["Barba-de-Cobre", "Quebra-Rocha", "Martelo-Surdo", "do Veio Fundo", "Punho-de-Ferro", "Forja-Antiga"]],
	elfo: [["Aelis", "Caelir", "Elandra", "Faelar", "Ilien", "Lirael", "Nimriel", "Sylas", "Thalion", "Yrien"], ["Folha-de-Prata", "Vento-Manso", "da Clareira", "Canto-Claro", "Orvalho", "Luz-do-Poente"]],
	goblin: [["Bizz", "Crik", "Fuzz", "Grik", "Nix", "Pok", "Skab", "Tikka", "Vrit", "Zug"], ["Três-Dedos", "Pavio-Curto", "Dente-Torto", "Orelha-Rasgada", "Cata-Sucata", "Pé-Ligeiro"]],
	bruto: [["Brakka", "Drog", "Gorza", "Hurk", "Karg", "Morga", "Rusk", "Tharg", "Urza", "Vorn"], ["Quebra-Osso", "Olho-Cego", "Cicatriz", "Mão-Pesada", "da Tribo Perdida", "Fala-Pouco"]],
};
const KIN = [[/an[aã]o|dwarf/, "anao"], [/elf|fada|sprite|driade|dríade/, "elfo"], [/goblin|kobold|halfling|gnomo/, "goblin"], [/orc|ogro|minotauro|gnoll|trog|bugbear|centauro|hobgoblin/, "bruto"]];
export const TRAITS = {
	look: ["cicatriz fina que corta a sobrancelha", "roupas boas, mas remendadas", "mãos manchadas de tinta", "cabelo raspado de um lado só", "um anel que não combina com o resto", "postura de soldado, mesmo parado", "olheiras de quem dorme pouco", "cheiro constante de fumaça", "sorriso com um dente de ouro", "capa grande demais para o corpo", "tatuagem meio apagada no pulso", "botas novas e caras"],
	manner: ["fala baixo e obriga os outros a chegar perto", "responde pergunta com pergunta", "ri na hora errada", "nunca olha nos olhos", "conta tudo em detalhes, até o que não devia", "trata todos pelo cargo, nunca pelo nome", "conta moedas enquanto conversa", "cita provérbios que inventa na hora", "promete demais", "fica em silêncio até ficar desconfortável", "elogia antes de pedir", "fala de si na terceira pessoa"],
	goal: ["juntar dinheiro para comprar a liberdade de alguém", "subir de posto a qualquer custo", "encontrar um irmão desaparecido", "largar esta vida e abrir uma taverna", "provar que a família foi acusada sem culpa", "pagar uma dívida antes da próxima lua", "ser lembrado em uma canção", "proteger um lugar que ninguém mais valoriza", "vingar-se de um antigo companheiro", "recuperar um objeto roubado", "conseguir o perdão de um templo", "aprender uma técnica quase esquecida"],
	secret: ["trabalha para dois lados e teme ser descoberto", "usa o nome de uma pessoa morta", "sabe onde está escondido algo que o grupo procura", "foi quem começou o boato que todos repetem", "tem medo profundo de magia", "deve um favor a um culto", "deixou alguém para trás e mentiu sobre isso", "está doente e não contou a ninguém", "é parente próximo de um inimigo do grupo", "entrega cartas que nunca leu, mas já desconfia", "quer ser capturado, e tem um motivo", "recebeu dinheiro para observar os heróis"],
};
const one = (l, rnd) => l[Math.floor(rnd() * l.length)];
/** taken: nomes já usados no grupo. */
export function npcName(raceId, rnd = Math.random, taken = []) {
	const id = String(raceId ?? "").toLowerCase(), [first, last] = NAMES[KIN.find(([re]) => re.test(id))?.[1] ?? "humano"];
	const all = first.flatMap((f) => last.map((l) => `${f} ${l}`)), free = all.filter((n) => !taken.includes(n));
	return one(free.length ? free : all, rnd);
}
export const npcTraits = (rnd = Math.random) => Object.fromEntries(Object.entries(TRAITS).map(([k, l]) => [k, one(l, rnd)]));
