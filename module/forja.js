/**
 * Forja de armas e armaduras — funções puras (sem Foundry), testadas em trpg-preview/test.
 * Dados: data/forja.json (tools/build-forja.mjs). Regras do Módulo Básico:
 *  - p. 88 (Ofício): fabricar item comum = matéria-prima de 1/3 do preço, 1 semana por 100 TO; CD 15 simples/leve,
 *    20 marcial/média/escudo pesado, 25 exótica/pesada/fogo; aprimoramentos somam CD.
 *  - p. 252: item mágico = preço do item + obra-prima (300 TO) + tabela do bônus total (bônus + poderes);
 *    bônus mágico máx. +5, total máx. +10; obra-prima não acumula com o bônus mágico. Poder sem bônus mágico é permitido
 *    (decisão da mesa): o poder já conta no bônus total, e todo item mágico é ao menos obra-prima (Magistral também vale).
 *  - Fabricar item mágico (como na calculadora de referência): metade do preço em materiais, 1/25 do preço em XP,
 *    1 semana por 1.000 TO.
 *  - Artífice (também da calculadora): item comum custa preço/4, /6, /8 ou /10 conforme o nível e leva 1 dia por 100 TO
 *    (20 níveis: 1 dia, sem teste); item mágico custa metade do preço, sem XP, e leva um tempo em dados.
 */

/** Níveis de Artífice da calculadora: divisor do preço do item comum e tempo do item mágico. */
export const ARTIFICE_LEVELS = {
	"1a4": { label: "1 a 4 níveis", divisor: 4, tempoMagico: "2d6+1 dias" },
	"5": { label: "5 níveis", divisor: 6, tempoMagico: "2d6+1 dias" },
	"6a9": { label: "6 a 9 níveis", divisor: 6, tempoMagico: "1d10+1 dias" },
	"10a13": { label: "10 a 13 níveis", divisor: 8, tempoMagico: "1d8+1 dias" },
	"14a15": { label: "14 ou 15 níveis", divisor: 8, tempoMagico: "1d6+1 dias" },
	"16a17": { label: "16 ou 17 níveis", divisor: 10, tempoMagico: "1d6+1 dias" },
	"18a19": { label: "18 ou 19 níveis", divisor: 10, tempoMagico: "1d4+1 dias" },
	"20": { label: "20 níveis ou mais", divisor: 10, tempoMagico: "1d4+1 dias" },
};

/** Tempo do Artífice para item comum: 1 dia por 100 TO, arredondado para cima. */
function artificeDays(price) {
	const dias = Math.max(1, Math.ceil((Number(price) || 0) / 100));
	return { semanas: 0, dias, texto: `${dias} dia${dias > 1 ? "s" : ""}` };
}

const ARMOR_CAT = { armadura: { 1: "leve", 2: "media", 3: "pesada" }, escudo: { 1: "leve", 3: "pesada", 4: "deCorpo" } };
const WEAPON_CD = { simples: 15, marcial: 20, exotica: 25, ninja: 25, tecnologica: 25, monstruosa: 25 };

/** Tempo de fabricação no formato da calculadora: dias se < 1 semana, senão semanas arredondadas para cima. */
export function craftTime(price, perWeek) {
	price = Number(price) || 0;
	if (price <= 0) return { semanas: 0, dias: 0, texto: "—" };
	if (price < perWeek) {
		const dias = Math.max(1, Math.ceil((price / perWeek) * 7 + 1e-9));
		return { semanas: 0, dias: Math.min(dias, 7), texto: `${Math.min(dias, 7)} dia${dias > 1 ? "s" : ""}` };
	}
	const semanas = Math.ceil(price / perWeek);
	return { semanas, dias: semanas * 7, texto: `${semanas} semana${semanas > 1 ? "s" : ""}` };
}

/** Chave da categoria de armadura/escudo usada nos materiais ("armadura:media", "escudo:pesada"…). */
export function armorCategoryKey(base) {
	return `${base.tipo}:${ARMOR_CAT[base.tipo]?.[base.categoria] ?? "leve"}`;
}

const sumDice = (parts) => parts.filter(Boolean).join(" + ");

/**
 * Por que este material não serve neste item (as mesmas travas da calculadora), ou "" se serve.
 * @param {object} base  item base
 * @param {object} mat   material (de forja.json)
 * @param {string|null} catKey  armorCategoryKey(base), para armaduras
 */
export function materialBlock(base, mat, catKey = null) {
	if (!mat) return "";
	if (base.materialPadrao) return `${base.nome} tem material próprio: não aceita ${mat.nome}.`;
	if (mat.monstro) {
		if (!base.monstroNivel) return `Partes de monstro só em couro batido, gibão de peles, couraça ou cota de talas.`;
		if (mat.somente && mat.somente !== base.id) return `${mat.nome} só serve em ${mat.somente === "couroBatido" ? "armadura de couro batido" : mat.somente}.`;
		return "";
	}
	if (mat.porCategoria && !mat.porCategoria[catKey]) return `${mat.nome} não existe para este tipo de item.`;
	return "";
}

/** Por que este poder não serve neste item (arma: corpo a corpo × distância; armadura × escudo), ou "". */
export function powerBlock(base, p, kind) {
	if (!base) return "";
	if (kind === "armadura") {
		if (base.tipo === "escudo" && p.paraEscudo === false) return `${p.nome} só serve em armadura.`;
		if (base.tipo === "armadura" && p.paraArmadura === false) return `${p.nome} só serve em escudo.`;
		return "";
	}
	if (base.corpoACorpo && !base.aDistancia && !p.corpoACorpo) return `${p.nome} só serve em arma de ataque à distância.`;
	if (!base.corpoACorpo && base.aDistancia && !p.aDistancia) return `${p.nome} só serve em arma corpo a corpo.`;
	return "";
}

/** Por que este aprimoramento não serve neste item, ou "". */
export function aprimBlock(base, apr, kind) {
	if (kind !== "armadura") return "";
	if (base.aceitaAprimoramentos === false) return `${base.nome} não aceita aprimoramentos.`;
	if (base.tipo === "escudo" && apr.paraEscudo === false) return `${apr.nome} não serve em escudo.`;
	if (base.tipo === "armadura" && apr.paraArmadura === false) return `${apr.nome} só serve em escudo.`;
	if (apr.somenteCategoria && (base.tipo !== "armadura" || base.categoria !== apr.somenteCategoria)) return `${apr.nome} só pode ser aplicada em armaduras pesadas.`;
	return "";
}

/** Energias de "resistência a energia" (chaves do sistema). */
export const ENERGY = { acid: "ácido", lightning: "eletricidade", fire: "fogo", cold: "frio", thunder: "sônico", necrotic: "energia negativa" };
/** A montagem tem um poder que pede escolher a energia? */
export const needsEnergy = (sel) => (sel?.poderes ?? []).some((id) => /^resistenciaAEnergia/.test(id));

/**
 * Calcula o item forjado.
 * @param {object} data  conteúdo de forja.json
 * @param {{kind:"arma"|"armadura", baseId:string, materialId?:string, bonus?:number, aprimoramentos?:string[], poderes?:string[], nome?:string}} sel
 */
export function forgeItem(data, sel) {
	const kind = sel.kind === "armadura" ? "armadura" : "arma";
	const T = kind === "arma" ? data.armas : data.armaduras;
	const base = T.base.find((b) => b.id === sel.baseId);
	const errors = [];
	const notes = [];
	if (!base) return { ok: false, errors: ["Escolha o item base."], price: 0 };

	const catKey = kind === "armadura" ? armorCategoryKey(base) : null;
	const matRaw = sel.materialId ? T.materiais.find((m) => m.id === sel.materialId) : null;
	let material = null;
	if (matRaw) {
		material = matRaw.porCategoria ? { ...matRaw, ...(matRaw.porCategoria[catKey] ?? {}) } : { ...matRaw };
		const why = materialBlock(base, matRaw, catKey);
		if (why) errors.push(why);
		if (matRaw.monstro) {
			const n = base.monstroNivel || 1;
			material.descricao = String(matRaw.descricao).replace(/\{5n\}/g, String(5 * n)).replace(/\{n\}/g, String(n));
		}
	}
	const aprims = (Array.isArray(sel.aprimoramentos) ? sel.aprimoramentos : []).map((id) => T.aprimoramentos.find((a) => a.id === id)).filter(Boolean);
	if (base.obraPrima) {
		// Katana, wakizashi e armas tecnológicas já são obra-prima: o custo dela (300 TO) entra uma vez só
		const i = aprims.findIndex((a) => a.id === "obraPrima");
		if (i >= 0) aprims.splice(i, 1);
	} else {
		for (const a of aprims) {
			const why = aprimBlock(base, a, kind);
			if (why) errors.push(why);
		}
	}
	if (kind === "armadura" && base.aceitaAprimoramentos === false && aprims.length) errors.push(`${base.nome} não aceita aprimoramentos.`);
	for (const grupo of T.exclusivos ?? []) {
		const marcados = aprims.filter((a) => grupo.includes(a.id));
		if (marcados.length > 1) errors.push(`${marcados.map((a) => a.nome).join(" e ")} não acumulam: a arma é uma ou outra.`);
	}
	const poderes = (Array.isArray(sel.poderes) ? sel.poderes : []).map((id) => T.poderes.find((p) => p.id === id)).filter(Boolean);
	if (needsEnergy(sel) && !ENERGY[sel.energia]) errors.push("Escolha contra qual energia é a resistência.");
	for (const p of poderes) {
		const why = powerBlock(base, p, kind);
		if (why) errors.push(why);
	}
	const bonus = Math.max(0, Math.min(5, Number(sel.bonus) || 0));
	if (Number(sel.bonus) > 5) errors.push("Bônus mágico máximo é +5 (p. 252).");
	const bonusPoderes = poderes.reduce((s, p) => s + (Number(p.bonus) || 0), 0);
	const bonusTotal = bonus + bonusPoderes;
	if (bonusTotal > 10) errors.push(`Bônus total +${bonusTotal}: nenhum item passa de +10 (p. 252).`);
	const magic = bonusTotal > 0;

	// Obra-prima: obrigatória em item mágico; obra-prima e magistral não acumulam
	const ids = new Set(aprims.map((a) => a.id));
	if (ids.has("obraPrima") && ids.has("magistral")) {
		aprims.splice(aprims.findIndex((a) => a.id === "obraPrima"), 1);
		notes.push("Obra-prima e Magistral não acumulam: fica só Magistral.");
	}
	const hasMasterwork = aprims.some((a) => a.id === "obraPrima" || a.id === "magistral");
	const op = T.aprimoramentos.find((a) => a.id === "obraPrima");
	if (!hasMasterwork && op && base.obraPrima) {
		aprims.unshift({ ...op, nome: `Obra-prima (${base.nome} sempre é)` });
	} else if (!hasMasterwork && op && magic) {
		aprims.push(op);
		notes.push("Item mágico é sempre obra-prima: +300 TO incluídos.");
	}

	const priceParts = [
		{ label: base.nome, valor: base.preco },
		material && { label: `Material: ${material.nome}`, valor: material.preco || 0 },
		...aprims.map((a) => ({ label: a.nome, valor: a.preco })),
		magic && { label: `Bônus total +${Math.min(bonusTotal, 10)}`, valor: data.precoBonus[kind === "arma" ? "arma" : "armadura"][Math.min(bonusTotal, 10)] ?? 0 },
	].filter(Boolean);
	const price = priceParts.reduce((s, p) => s + (Number(p.valor) || 0), 0);

	// Estatísticas
	const stats = {};
	if (kind === "arma") {
		const mwAtk = aprims.some((a) => a.id === "magistral") ? 2 : aprims.some((a) => a.id === "obraPrima") || base.obraPrima ? 1 : 0;
		const otherAtk = aprims.filter((a) => !["obraPrima", "magistral"].includes(a.id)).reduce((s, a) => s + (a.ataque || 0), 0);
		const margem = base.margem + (material?.margem || 0) + aprims.reduce((s, a) => s + (a.margem || 0), 0) + (poderes.some((p) => p.id === "afiada") ? base.margem : 0);
		stats.ataque = Math.max(bonus, mwAtk) + otherAtk + (Number(base.ataque) || 0); // obra-prima não acumula com bônus mágico; maça de guerra −1
		stats.danoBonus = bonus + aprims.reduce((s, a) => s + (Number(a.dano) || 0), 0);
		// Material que muda a categoria de tamanho (Adamante: +1) usa o dado da tabela de tamanho (índice 4 = Médio)
		const tam = Number(material?.tamanho) || 0;
		const dadoBase = (tam && data.armas.danoPorTamanho?.[base.dano]?.[4 + tam]) || base.dano;
		stats.dadoBase = dadoBase;
		// Dados extras dos poderes (Flamejante +1d6…) entram na fórmula; no crítico não multiplicam (p. 223)
		stats.danoExtra = poderes.map((p) => p.dano).filter(Boolean);
		stats.danoParte = sumDice([stats.danoBonus ? String(stats.danoBonus) : "", material?.dano || "", ...stats.danoExtra]);
		stats.dano = sumDice([dadoBase, stats.danoParte]);
		stats.margem = margem;
		stats.ameaca = margem > 1 ? `${21 - margem}-20` : "20";
		stats.multiplicador = base.multiplicador + aprims.reduce((s, a) => s + (a.multiplicador || 0), 0);
		stats.critico = margem < 1 || stats.multiplicador < 2 ? "—" : `${stats.ameaca}/x${stats.multiplicador}`;
		stats.tipoDeDano = base.tipoDeDano;
		// O id no dado tem acento ("distância"): compara sem acento
		const semAcento = (t) => String(t).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
		// Arremesso (poder) dá alcance a arma corpo a corpo
		const alcancePoder = Math.max(0, ...poderes.map((p) => Number(p.distancia) || 0));
		stats.distancia = (base.distancia || alcancePoder) * (poderes.some((p) => semAcento(p.id) === "distancia") ? 2 : 1);
		stats.arremesso = Boolean(base.arremesso || (base.aDistancia && base.corpoACorpo) || (!base.distancia && alcancePoder));
	} else {
		const mods = [material, ...aprims, ...poderes].filter(Boolean); // poderes: Leveza +5 Des máx.…
		stats.ca = base.ca + bonus + mods.reduce((s, m) => s + (m.ca || 0), 0);
		stats.rd = base.rd + mods.reduce((s, m) => s + (m.rd || 0), 0);
		// Escudo de mitral "não possui penalidade" (zera); senão soma (aprimoramentos/materiais já vêm com o sinal certo)
		stats.penalidade = material?.zeraPenalidade ? 0 : Math.min(0, base.penalidade + mods.reduce((s, m) => s + (m.penalidade || 0), 0));
		stats.destrezaMaxima = base.destrezaMaxima == null ? null : base.destrezaMaxima + mods.reduce((s, m) => s + (m.destrezaMaxima || 0), 0);
	}

	// Fabricação
	const artifice = ARTIFICE_LEVELS[sel.artifice] ? String(sel.artifice) : "";
	const art = ARTIFICE_LEVELS[artifice];
	let craft;
	if (magic) {
		craft = art
			? { tipo: "magico", materiais: Math.max(1, Math.floor(price / 2)), xp: 0, cd: null, tempo: { semanas: 0, dias: 0, texto: art.tempoMagico } }
			: { tipo: "magico", materiais: Math.max(1, Math.floor(price / 2)), xp: Math.floor(price / 25), cd: null, tempo: craftTime(price, 1000) };
	} else {
		const baseCd = kind === "arma"
			? WEAPON_CD[base.categoria] ?? 20
			: base.tipo === "armadura" ? { 1: 15, 2: 20, 3: 25 }[base.categoria] ?? 15 : base.categoria >= 3 ? 20 : 15;
		let cd = baseCd + (matRaw?.monstro || base.monstruosa ? Math.max(0, 25 - baseCd) : 0) + aprims.reduce((s, a) => s + (a.cd || 0), 0);
		let tempo = craftTime(price, 100);
		if (art) tempo = artifice === "20" ? { semanas: 0, dias: 1, texto: "1 dia" } : artificeDays(price);
		if (artifice === "20") cd = 0;
		craft = { tipo: "comum", materiais: Math.max(1, Math.floor(price / (art?.divisor ?? 3))), xp: 0, cd, tempo };
	}
	craft.artifice = artifice;

	const suffix = bonus ? ` +${bonus}` : "";
	const nomeAuto = [base.nome, ...poderes.map((p) => p.nome.toLowerCase() + (/^resistenciaAEnergia/.test(p.id) && ENERGY[sel.energia] ? ` (${ENERGY[sel.energia]})` : "")), material ? `de ${material.nome.toLowerCase()}` : ""].filter(Boolean).join(" ") + suffix;
	return {
		ok: errors.length === 0, errors, notes, kind, sel: { ...sel }, base, material, aprimoramentos: aprims, poderes,
		bonus, bonusPoderes, bonusTotal, magic, price, priceParts, stats, craft,
		nome: sel.nome?.trim() || nomeAuto,
	};
}

const CATEGORY_CON = { "armadura:leve": 1, "armadura:media": 2, "armadura:pesada": 3 };
/** Números que o material e os aprimoramentos da armadura dão a quem veste (RD, RE, imunidades…). */
export function materialFx(result) {
	const { base, material: m } = result;
	if (result.kind !== "armadura") return [];
	const out = [];
	const rd = base.rd + [m, ...result.aprimoramentos].reduce((s, x) => s + (x?.rd || 0), 0);
	if (rd > 0) out.push({ target: "rd", value: rd });
	const cold = m?.id === "geloEterno" && Number(m.descricao?.match(/(\d+)/)?.[1]);
	if (cold) out.push({ target: "re.cold", value: cold });
	const n = base.monstroNivel || 1;
	const MONSTER = { kraken: ["con", n], ursoCoruja: ["str", n], quimera: ["save", 1], wyvern: ["imm.veneno", 1], couatl: ["rm", 2], caoDoInferno: ["re.fire", 5], warg: ["skill.inti", 2], manticora: ["damage.melee", 1], jade: ["con", CATEGORY_CON[armorCategoryKey(base)]], basilisco: ["skill.ath", 5, "para nadar"] };
	const [target, value, when] = MONSTER[m?.id] ?? [];
	if (value) out.push({ target, value, ...(when ? { when } : {}) });
	return out;
}

/** Entrada do histórico (guardada em flags.trpg.forge.<id>). */
export function forgeHistoryEntry(sel, result, status = "planejando") {
	return { kind: result.kind, nome: result.nome, preco: result.price, status, sel: { ...sel }, criado: Date.now() };
}

/**
 * Dados do Item (weapon/equipment) criado na ficha a partir do item forjado.
 * Dano: dado da arma + bônus mágico/aprimoramentos (½ nível e For entram pelo dano automático da ficha).
 */
export function forgeItemData(result) {
	const desc = [
		`<p><strong>Forjado:</strong> ${result.priceParts.map((p) => `${p.label} (${p.valor} TO)`).join(" + ")} = <strong>${result.price} TO</strong>.</p>`,
		result.material?.descricao ? `<p><strong>${result.material.nome}:</strong> ${result.material.descricao}</p>` : "",
		...result.aprimoramentos.map((a) => `<p><strong>${a.nome}:</strong> ${a.descricao}</p>`),
		...result.poderes.map((p) => `<p><strong>${p.nome} (+${p.bonus}):</strong> ${p.descricao}</p>`),
		result.base.descricao ? `<p>${result.base.descricao}</p>` : "",
	].join("");
	if (result.kind === "arma") {
		const extra = result.stats.danoParte || "";
		// Tipo da arma na ficha: define proficiência e atributo do ataque (à distância = Des)
		const b = result.base;
		const soDistancia = b.aDistancia && !b.corpoACorpo;
		const grupo = { simples: "simple", marcial: "martial" }[b.categoria] ?? "exo";
		const properties = { ...(result.stats.arremesso ? { thr: true } : {}), ...(b.tipo === "duas_maos" ? { two: true } : {}), ...(b.tipo === "leve" ? { lgt: true } : {}), ...(soDistancia && !result.stats.arremesso ? { amm: true } : {}) };
		// Partes de dano: dado da arma + bônus (primeiro, é o que multiplica no crítico "como o livro");
		// cada poder com dado extra em parte própria com seu tipo (Flamejante = fogo…)
		const POWER_TYPE = { congelante: "cold", explosaoCongelante: "cold", eletrica: "lightning", explosaoEletrica: "lightning", flamejante: "fire", explosaoFlamejante: "fire", dissonante: "thunder" };
		const st = result.stats;
		// Tipo de dano da arma base (o primeiro, se tiver dois: "Corte / Perfuração")
		const damageType = { "Perfuração": "piercing", "Esmagamento": "bludgeoning", "Corte": "slashing", "Essência": "force", "Elétrico": "lightning", "Fogo": "fire" }[String(b.tipoDeDano ?? "").split("/")[0].trim()] ?? "";
		const basePart = [String(st.dadoBase ?? b.dano ?? "").replace(/^\+/, "").replace(/^0$/, ""), st.danoBonus ? String(st.danoBonus) : "", result.material?.dano || ""].filter(Boolean).join(" + ");
		const damageParts = [...(basePart && basePart !== "0" ? [[basePart, damageType]] : []), ...result.poderes.filter((p) => p.dano).map((p) => [String(p.dano), POWER_TYPE[p.id] ?? damageType])];
		return {
			name: result.nome, type: "weapon", img: "icons/svg/sword.svg",
			system: {
				description: { value: desc, chat: "", unidentified: "" },
				price: result.price, weight: result.base.peso, quantity: 1,
				attackBonus: result.stats.ataque,
				...(result.poderes.some((p) => p.id === "armaDoPlebeu") ? { proficient: true } : {}),
				damage: { parts: damageParts, versatile: "" },
				// Arma sem crítico (rede, laço) ainda precisa de valores válidos na ficha (margem 20, ×2)
				critical: { threshold: Math.min(20, 21 - Math.max(1, result.stats.margem)), multiplier: Math.max(2, result.stats.multiplicador) },
				range: { value: result.stats.distancia || null, long: null, units: result.stats.distancia ? "m" : "" },
				actionType: soDistancia ? "rwak" : "mwak",
				weaponType: `${grupo}${soDistancia ? "R" : "M"}`,
				properties,
			},
			// Arco composto, funda, arco élfico: somam Força no dano (o dano automático respeita damageStr)
			flags: { trpg: { forged: { sel: result.sel ?? null, preco: result.price }, ...(b.forcaNoDano ? { damageStr: true } : {}) } },
		};
	}
	const fx = materialFx(result); // RD, RE e afins entram sozinhos enquanto a peça está em uso
	return {
		name: result.nome, type: "equipment", img: result.base.tipo === "escudo" ? "icons/svg/shield.svg" : "icons/svg/statue.svg",
		system: {
			description: { value: desc, chat: "", unidentified: "" },
			price: result.price, weight: result.base.peso, quantity: 1,
			stealth: result.stats.penalidade, // penalidade de armadura (negativa), como no resto do sistema
			armor: { value: result.stats.ca, dex: result.stats.destrezaMaxima, type: result.base.tipo === "escudo" ? "shield" : { 1: "light", 2: "medium", 3: "heavy" }[result.base.categoria] ?? "light" },
		},
		flags: { trpg: { forged: { sel: result.sel ?? null, preco: result.price }, ...(fx.length ? { fx } : {}) } },
	};
}
