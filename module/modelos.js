/**
 * Modelos dos livros (vampiro, meio-dragão, animal atroz…): uma tabela para as criaturas do Bestiário e para os NPCs do gerador.
 * Puro, sem Foundry. Os números são dos livros; os textos são resumos com a página.
 */
const AB = { for: "str", des: "dex", con: "con", int: "int", sab: "wis", car: "cha" };
const mod = (v) => Math.floor(((v ?? 10) - 10) / 2);
const LIVING = ["animal", "monstro", "humanoid"], MAGIC = "mágica";
const ENERGY = { acid: "ácido", lightning: "eletricidade", fire: "fogo", cold: "frio", thunder: "sônico" };
const IMM = { sono: "sono", paralisia: "paralisia", veneno: "veneno", doenca: "doença", atordoamento: "atordoamento", petrificacao: "petrificação", critico: "acertos críticos", metamorfose: "metamorfose", medo: "medo", habilidade: "dano de habilidade", fadiga: "fadiga" };
const claw = { name: "Garra", dice: "1d4", type: "slashing", count: 2 }, bite = { name: "Mordida", dice: "1d6", type: "piercing" };
const smite = { id: "destruir-bem", name: "Destruir o bem", day: 1, text: "Uma vez por dia, um ataque corpo a corpo contra criatura Bondosa causa 2 pontos de dano a mais por nível." };
const horror = (dcOf, effect) => (level, m) => `Vontade CD ${10 + Math.floor(level / 2) + m[dcOf]} ${effect}`;
const M = "Reinos de Moreania", T = "Guia da Trilogia";

/** rd/re: número ou função do nível. cr: quanto o ND sobe. text de especial pode ser função (nível, modificadores). */
export const MODELS = [
	{ id: "atroz", name: "Animal atroz", src: M, page: 122, types: ["animal"], cr: () => 2, size: 1, twice: true, ab: { for: 8, con: 4 } },
	{ id: "fera-rei", name: "Fera-rei", src: "Mundos dos Deuses", types: ["animal"], cr: (n) => 2 + Math.floor(n / 2), size: 2, twice: true, ab: { for: 16, des: 2, con: 8, int: 8, sab: 4, car: 4 }, ac: 8, rd: [10, MAGIC], re: { all: 10 }, rm: 4, skills: { init: 4, prc: 4 }, specials: [{ id: "empatia", name: "Empatia selvagem", text: "Fala com animais da própria espécie: Diplomacia com nível + Carisma." }] },
	{ id: "aberrante", name: "Criatura aberrante", src: M, page: 124, types: LIVING, cr: () => 2, al: "ce", type: "monstro", dark: true, rd: [5, ""], immune: ["doenca", "veneno"], attacks: [{ name: "Tentáculo", dice: "1d6", type: "bludgeoning" }], specials: [{ id: "horripilante", name: "Aparência horripilante", text: horror("cha", "ou enjoado por 1d6 rodadas, para quem estiver a até 9m. Quem passa fica imune por um dia."), save: ["will", "cha"] }] },
	{ id: "abissal", name: "Criatura abissal", src: M, page: 124, types: "any", cr: () => 1, al: "e", dark: true, rd: [5, MAGIC], re: { fire: 5, cold: 5 }, specials: [smite] },
	{ id: "meio-abissal", name: "Meio-abissal", src: M, page: 125, types: LIVING, cr: () => 2, al: "e", dark: true, ab: { for: 2, des: 2, int: 2, car: 2 }, ac: 1, rd: [5, MAGIC], re: { acid: 5, lightning: 5, fire: 5, cold: 5 }, specials: [smite, { id: "obscurecer", name: "Obscurecer", day: 1, text: "Lança escuridão uma vez por dia, sem gastar PM." }] },
	{ id: "meio-dragao", name: "Meio-dragão", src: M, page: 126, types: LIVING, cr: (n) => (n >= 11 ? 4 : 2), min: 3, type: "monstro", dark: true, ab: { for: 8, con: 6, int: 2, car: 2 }, ac: 4, immune: ["sono", "paralisia"], fly: 2, attacks: [claw, bite], breath: true },
	{ id: "meio-golem", name: "Meio-golem", src: M, page: 127, types: LIVING, cr: () => 2, al: "ce", dark: true, ab: { for: 6, des: 2, con: 2, int: -4, car: -4 }, ac: 4, saves: { fortitude: 2, reflex: 2 }, immune: ["atordoamento", "doenca", "fadiga", "paralisia", "sono", "veneno"], specials: [{ id: "maquina", name: "Corpo de máquina", text: "Imune também a dano não letal e envelhecimento. Não precisa se alimentar, respirar nem dormir." }] },
	{ id: "criatura-da-tormenta", name: "Criatura da Tormenta", src: "Manual das Raças", page: 101, types: ["animal", "espirito", ...LIVING], cr: (n) => (n > 9 ? 3 : n > 3 ? 2 : 1), al: "ce", type: "monstro", dark: true, ac: 2, skills: { prc: 4 }, rd: [(n) => (n > 9 ? 15 : n > 3 ? 10 : 5), MAGIC], re: { all: (n) => (n > 9 ? 15 : n > 3 ? 10 : 5) }, immune: ["critico", "habilidade", "doenca", "metamorfose", "paralisia", "petrificacao", "veneno"], noSpells: true, specials: [{ id: "insanidade", name: "Insanidade da Tormenta", text: (n) => `Quem tem Inteligência 3 ou mais e a vê faz Vontade CD ${10 + Math.floor(n / 2)} ou fica confuso. Quem passa fica imune por um dia.`, save: ["will", ""] }, { id: "ampla", name: "Visão ampla", text: "Não pode ser flanqueado." }] },
	{ id: "lobisomem", name: "Lobisomem", src: "Bestiário de Arton 2", page: 64, types: ["humanoid"], cr: () => 2, ab: { con: 4 }, skills: { prc: 4 }, rd: [10, "prata"], attacks: [claw, bite], specials: [{ id: "forma", name: "Forma híbrida", toggle: { ab: { for: 4 }, ac: 2 }, text: "Ação completa: +4 em Força, +2 na CA, garras e mordida. Em forma de lobo: +4 em Destreza, +2 na CA, só mordida e +6m de deslocamento." }, { id: "licantropia", name: "Maldição da licantropia", text: (n, m) => `Humanoide mordido faz Fortitude CD ${10 + Math.floor(n / 2) + m.con} ou contrai licantropia.`, save: ["fortitude", "con"] }] },
	{ id: "vampiro", name: "Vampiro", src: T, page: 181, types: LIVING, cr: () => 2, al: "e", type: "mortoVivo", dark: true, noCon: true, ab: { for: 6, des: 4, car: 2 }, skills: { fur: 4, init: 4, prc: 4 }, rd: [10, "adamante mágica"], re: { lightning: 10, cold: 10 }, fastHeal: 5, attacks: [claw], specials: [{ id: "drenar", name: "Drenar sangue", text: "Agarrando uma criatura viva, um ataque desarmado causa 1d4 de dano de Constituição. O vampiro recupera 5 PV por ponto causado." }, { id: "cria", name: "Cria", text: "Quem morre drenado pode se erguer como vampiro na noite seguinte, sob controle de quem o criou se perder um teste oposto de Vontade." }, { id: "sol", name: "Fraqueza à luz solar", text: "Sob o sol fica enjoado e, na segunda rodada, é destruído." }] },
	{ id: "meio-morto-vivo", name: "Meio morto-vivo", src: T, page: 167, types: LIVING, cr: () => 2, noCon: true, ab: { for: 4 }, hpLevel: 6, saves: { fortitude: 4 }, rd: [10, MAGIC], immune: ["cold"], attacks: [{ name: "Pancada", dice: "1d6", type: "bludgeoning" }], specials: [{ id: "sadismo", name: "Sadismo", text: "Ao causar dano físico a criatura viva, recupera metade do dano em PV." }, { id: "inversa", name: "Saúde inversa", text: "Magias de cura causam dano nele. Energia negativa não o cura." }, { id: "inquietante", name: "Aparência inquietante", text: "+5 na CD de perícias de Carisma contra ele e das que ele usa." }] },
	{ id: "campeao", name: "Campeão", src: T, page: 58, types: ["humanoid"], cr: () => 2, ab: { for: 4, des: 4, con: 4 }, ac: 4, saves: { fortitude: 2, reflex: 2, will: 2 }, immune: ["medo"], threat: 1, specials: [{ id: "desafio", name: "Desafio", text: (n, m) => `Desafia alguém para um duelo formal. Quem recusa faz Vontade CD ${10 + n + m.cha} ou sofre a desonra.` }, { id: "obrigacoes", name: "Obrigações", text: "Serve ao reino ou à divindade. Se desobedecer, perde os poderes do modelo. Ganha ainda dois talentos de combate e um poder concedido: escolha na ficha." }] },
	{ id: "sumo-sacerdote", name: "Sumo-sacerdote", src: T, page: 185, types: "any", cr: () => 2, hpLevel: 2, ab: { sab: 4, car: 2 }, specials: [{ id: "protecao", name: "Proteção divina", text: "Passa sozinho nos testes de resistência contra magias de devotos do mesmo deus." }, { id: "punicao", name: "Punição divina", text: (n, m) => `Ação padrão: um devoto do mesmo deus à vista faz Vontade CD ${10 + Math.floor(n / 2) + m.wis} ou não lança magias divinas até uma penitência.`, save: ["will", "wis"] }, { id: "poderes", name: "Todos os poderes", text: "Recebe todos os poderes concedidos do seu deus de que cumpra os pré-requisitos: escolha na ficha." }] },
];
export const modelById = (id) => MODELS.find((m) => m.id === id) ?? null;
/** Modelos que servem para um tipo de criatura (um NPC conta como humanoide). */
export const modelsFor = (type) => MODELS.filter((m) => m.types === "any" || m.types.includes(type));

const DICE = [["1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "3d6"], ["1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "3d6", "4d6"]], SIZES = ["tiny", "sm", "med", "lg", "huge", "grg", "colossal"], SIZE_MOD = { tiny: 2, sm: 1, med: 0, lg: -1, huge: -2, grg: -4, colossal: -8 };
const diceFor = (dice, size) => { const row = DICE[dice === "1d4" ? 0 : 1], at = Math.max(0, SIZES.indexOf(size)); return row[Math.min(row.length - 1, at + 1)]; };
const LADDER = ["1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "3d6", "4d6", "6d6"], grow = (d, n) => { const i = LADDER.indexOf(d); return i < 0 || !n ? d : LADDER[Math.min(LADDER.length - 1, i + n)]; };
const val = (v, n) => (typeof v === "function" ? v(n) : v);
const energies = (m, n) => Object.entries(ENERGY).map(([k]) => [k, val(m.re?.all ?? m.re?.[k], n)]).filter(([, v]) => v);
const AL_TEXT = { ce: () => "Caótico e Maligno", e: (t) => (/Malign/.test(t) ? t : /^Leal/.test(t) ? "Leal e Maligno" : /^Ca/.test(t) ? "Caótico e Maligno" : "Neutro e Maligno") };
const KEY = { ath: "for", acr: "des", fur: "des", lad: "des", cav: "des", intu: "sab", sur: "sab", cur: "sab", dip: "car", eng: "car", inti: "car", atu: "car", ani: "car", obinf: "car" };
const breathOf = (level, con) => ({ id: "sopro", name: "Sopro", dice: `${level}d6`, flat: Math.floor(level / 2), dc: 10 + Math.floor(level / 2) + con, day: Math.max(1, con) });
export const crUp = (m, cr, level) => Math.min(30, Math.max(m.min ?? 0, Math.floor(cr) + m.cr(level)));

/** Aplica o modelo numa criatura do Bestiário. energy: a do sopro do meio-dragão. */
export function withModel(c, id, energy = "fire") {
	const m = modelById(id); if (!m) return c;
	const L = c.level, level = m.twice ? L * 2 : L, half = Math.floor(level / 2) - Math.floor(L / 2), size = m.size ? SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(c.size) + m.size)] : c.size, sz = SIZE_MOD[size] - SIZE_MOD[c.size], steps = SIZES.indexOf(size) - SIZES.indexOf(c.size);
	const abilities = Object.fromEntries(Object.entries(c.abilities).map(([k, v]) => [k, v == null ? v : Math.max(1, v + (m.ab?.[k] ?? 0))])); if (m.noCon) abilities.con = null;
	const d = Object.fromEntries(Object.keys(AB).map((k) => [k, mod(abilities[k]) - mod(c.abilities[k])])), mods = Object.fromEntries(Object.entries(AB).map(([k, i]) => [i, mod(abilities[k])]));
	const bab = m.twice ? Math.floor(level * 0.75) - Math.floor(L * 0.75) : 0, saves = m.saves ?? {}, sk = m.skills ?? {}, cr = crUp(m, c.cr, m.id === "fera-rei" ? L : level);
	const old = c.attacks.map((a) => ({ ...a, bonus: a.bonus + bab + sz + (a.ranged ? d.des : d.for), ...(a.dice ? { dice: a.weapon ? a.dice : grow(a.dice, steps), flat: (a.flat ?? 0) + half + (a.ranged ? 0 : d.for) } : {}), ...(m.threat ? { threshold: (a.threshold ?? 20) - m.threat } : {}) }));
	const best = Math.max(...old.filter((a) => !a.ranged && !a.multi).map((a) => a.bonus), Math.floor(level * 0.75) + mods.str + SIZE_MOD[size]), added = (m.attacks ?? []).filter((a) => !old.some((o) => o.name.toLowerCase().startsWith(a.name.toLowerCase()))).map(({ count: _pair, ...a }) => ({ ...a, dice: diceFor(a.dice, size), bonus: best, flat: Math.floor(level / 2) + mods.str }));
	const breath = m.breath ? breathOf(level, mods.con) : null, rd = m.rd ? [val(m.rd[0], level), m.rd[1]] : null, was = parseInt(c.rd) || 0;
	const specials = (m.specials ?? []).map((s) => ({ name: s.name, text: typeof s.text === "function" ? s.text(level, mods) : s.text, ...(s.day ? { uses: s.day, act: "free" } : {}), ...(s.save ? { act: "action", save: { ability: s.save[0], dc: 10 + Math.floor(level / 2) + (mods[s.save[1]] ?? 0) } } : {}), ...(s.toggle ? { boost: s.toggle } : {}) }));
	if (breath) specials.push({ name: "Sopro", text: `Ação padrão, ${breath.day} por dia: ${["lightning", "thunder"].includes(energy) ? "linha de 18m" : "cone de 9m"} de ${ENERGY[energy]}, ${breath.dice}+${breath.flat}; Reflexos CD ${breath.dc} reduz à metade.`, act: "action", uses: breath.day, damage: [[`${breath.dice}+${breath.flat}`, energy]], save: { ability: "reflex", dc: breath.dc }, onSave: "half" });
	const join = (a, b) => [a, b].filter(Boolean).join(", ");
	return { ...structuredClone(c), id: `${c.id}~${m.id}`, name: `${c.name} ${m.name.replace(/^(Criatura|Animal) /, "").toLowerCase().replace("tormenta", "Tormenta")}`, varied: true, model: { name: m.name, src: m.src, page: m.page }, cr, crLabel: String(cr), level, size, type: m.type ?? c.type, align: m.al ? AL_TEXT[m.al](c.align) : c.align, abilities,
		hp: Math.max(1, c.hp + L * d.con + (m.twice ? L * (4 + mods.con) : 0) + level * (m.hpLevel ?? 0)), ac: c.ac + half + sz + d.des + (m.ac ?? 0), init: c.init + half + d.des + (sk.init ?? 0), perception: c.perception + half + d.sab + (sk.prc ?? 0),
		saves: { fortitude: c.saves.fortitude + half + d.con + (saves.fortitude ?? 0), reflex: c.saves.reflex + half + d.des + (saves.reflex ?? 0), will: c.saves.will + half + d.sab + (saves.will ?? 0) },
		skills: Object.fromEntries([...Object.entries(c.skills).map(([k, v]) => [k, v + half + d[KEY[k] ?? "int"] + (sk[k] ?? 0)]), ...Object.entries(sk).filter(([k]) => !(k in c.skills) && !["init", "prc"].includes(k)).map(([k, v]) => [k, Math.floor(level / 2) + mods[AB[KEY[k]]] + v])]),
		attacks: [...old, ...added], specials: [...c.specials, ...specials], senses: m.dark && !/visão no escuro/.test(c.senses) ? join(c.senses, "visão no escuro") : c.senses, ...(m.fly && c.speed.walk ? { speed: { ...c.speed, fly: Math.max(c.speed.fly ?? 0, c.speed.walk * m.fly) } } : {}),
		...(rd && rd[0] > was ? { rd: `${rd[0]}${rd[1] ? `/${rd[1]}` : ""}` } : {}), ...(m.re ? { re: join(c.re, energies(m, level).map(([k, v]) => `${ENERGY[k]} ${v}`).join(", ")) } : {}), ...(m.immune || breath ? { immune: join(c.immune, [...(m.immune ?? []).map((k) => ENERGY[k] ?? IMM[k]), ...(breath ? [ENERGY[energy]] : [])].join(", ")) } : {}),
		...(m.fastHeal ? { fastHeal: Math.max(c.fastHeal ?? 0, m.fastHeal) } : {}), ...(m.rm ? { rm: Math.max(c.rm ?? 0, m.rm) } : {}), ...(m.noSpells ? { spells: null } : {}) };
}

/** O mesmo modelo no formato que a ficha de personagem usa (plan.models, como nos aliados). */
export const RACE_MODELS = MODELS.filter((m) => !m.twice && !m.breath).map((m) => ({
	id: `m-${m.id}`, name: m.name, source: m.src, page: m.page, npcOnly: true, ...(m.noSpells ? { noSpells: true } : {}), ...(m.type ? { type: m.type } : {}), abilities: Object.fromEntries(Object.entries(m.ab ?? {}).map(([k, v]) => [AB[k], v])), ...(m.dark ? { senses: { darkvision: 18 } } : {}),
	traits: [{ id: `m-${m.id}-corpo`, name: m.name, summary: summaryOf(m), ...(m.threat ? { threat: { plus: m.threat } } : {}), ...(m.attacks ? { attacks: m.attacks.map(({ name, dice, count }) => ({ name, dice, ...(count ? { count } : {}) })) } : {}), fx: [
		...(m.fastHeal ? [{ target: "fastHeal", value: m.fastHeal }] : []), ...(m.rm ? [{ target: "rm", value: m.rm }] : []),
		...(m.ac ? [{ target: "ac", value: m.ac }] : []), ...Object.entries(m.saves ?? {}).map(([k, v]) => ({ target: `save.${k}`, value: v })), ...Object.entries(m.skills ?? {}).map(([k, v]) => ({ target: `skill.${k}`, value: v })),
		...(m.rd ? [{ target: "rd", value: typeof m.rd[0] === "function" ? "5 + 5 * min(1, floor(@nivel / 4)) + 5 * min(1, floor(@nivel / 10))" : m.rd[0], ...(m.rd[1] ? { unless: m.rd[1] } : {}) }] : []), ...Object.keys(ENERGY).filter((k) => m.re?.all ?? m.re?.[k]).map((k) => ({ target: `re.${k}`, value: typeof m.re.all === "function" ? "5 + 5 * min(1, floor(@nivel / 4)) + 5 * min(1, floor(@nivel / 10))" : m.re.all ?? m.re[k] })),
		...(m.immune ?? []).map((k) => ({ target: `imm.${k}`, value: 1 })), ...(m.hpLevel || m.noCon ? [{ target: "hp.level", value: m.noCon ? `${m.hpLevel ?? 0} - @con` : m.hpLevel }] : []), ...(m.noCon ? [{ target: "save.fortitude", value: "0 - @con" }] : []),
	] }, ...(m.specials ?? []).map((s) => ({ id: `m-${m.id}-${s.id}`, name: s.name, summary: typeof s.text === "function" ? s.text(10, { con: 0, cha: 0, wis: 0 }).replace(/CD \d+/, `CD ${s.id === "desafio" ? "10 + nível + Car" : `10 + ½ nível${s.save?.[1] ? ` + ${{ con: "Con", cha: "Car", wis: "Sab" }[s.save[1]]}` : ""}`}`) : s.text, ...(s.day ? { uses: { max: String(s.day), per: "day", action: "free" } } : {}) })),
	],
}));
/** Modelos que um NPC com classe pode receber, e o nome deles na ficha (o meio-dragão já existe nos aliados). */
export const npcModels = () => modelsFor("humanoid").filter((m) => !m.twice);
export const raceModelId = (id) => (id === "meio-dragao" ? id : `m-${id}`);
function summaryOf(m) {
	const say = [m.ac && `+${m.ac} na CA`, m.rd && `RD ${typeof m.rd[0] === "function" ? "5, 10 ou 15 pelo nível" : m.rd[0]}${m.rd[1] ? `/${m.rd[1]}` : ""}`, m.re && `resistência a ${m.re.all ? "todas as energias" : Object.keys(m.re).map((k) => ENERGY[k]).join(", ")}`, m.fastHeal && `cura acelerada ${m.fastHeal}`, m.immune && `imune a ${m.immune.map((k) => ENERGY[k] ?? IMM[k]).join(", ")}`, m.noCon && "sem Constituição", m.hpLevel && `${m.hpLevel} PV por nível`].filter(Boolean).join("; ");
	return say ? `${say[0].toUpperCase()}${say.slice(1)}.` : m.name;
}
/** Marcas que o modelo põe na ficha do NPC: morto-vivo não sangra, e cura o fere. */
export const npcFlags = (id) => (modelById(id)?.type === "mortoVivo" ? { undead: true } : {});
