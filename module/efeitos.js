/**
 * Efeitos vindos dos livros (e da casa) nos itens e nos efeitos ativos da ficha: flags.trpg.fx = [{ target, value, … }].
 * Nada é gravado no ator: tudo é somado ao calcular a ficha, então tirar o item tira o bônus, e dá para dizer de onde
 * veio cada número. Testado em trpg-preview/test/efeitos.test.mjs.
 *
 * Efeito: { target, value, when?, with?, stacks?, unless? }
 *   when:   situação → caixa marcável na rolagem     with: "choice" (arma, armadura ou magia escolhida), "finesse" (arma
 *           leve ou de Acuidade), "twoHanded" (duas mãos), "oneHanded" (uma mão, não leve), "projectile" (arma que
 *           dispara), "weapon" (qualquer arma, mas não magia) → só com aquele item
 *   on: a caixa já vem marcada    cumulative: magia que soma com outras    armor: não soma com armadura vestida
 *   vs: { size: [menor, maior], align: "Malignos" } → contra criatura deste tamanho (a caixa já vem marcada pelo alvo; na CA entra sozinho)
 *   stacks: RD que soma com as outras                 unless: o que fura a RD ("mágica")
 *   mine: { align: "bondosos", class, race, deity, skills: [] } → só para quem é assim    stackable: item mágico que soma com outros
 * No item (flags.trpg): toggle + active (só vale ligada), req (exigência de armadura), choice, classId, vez, spell.
 */
import { journeyFx } from "./jornada.js";
import { formulaValue } from "./livros.js";
import { CONDITIONS, sizeInRange } from "./rules.js";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const DICE = /\dd\d|\)d\d/i;
const RE_NAMES = { acid: "ácido", fire: "fogo", cold: "frio", lightning: "eletricidade", thunder: "sônico", necrotic: "energia negativa" };

/** Armas duplas do livro (p. 130 e 135): contam como uma arma em cada mão. */
const DOUBLE = /bord[ãa]o|duas l[âa]minas|cajado de batalha/i;
/** Armadura e armas em uso: { armor: ""|light|medium|heavy, shield: boolean, twoWeapons: boolean } */
function wornArmor(items) {
	const out = { armor: "", shield: false, twoWeapons: false };
	const held = items.filter((i) => i.type === "weapon" && i.system?.equipped && i.system.weaponType !== "natural" && !i.system.properties?.amm && !/desarmad/i.test(i.name));
	out.twoWeapons = held.length > 1 || held.some((i) => DOUBLE.test(i.name));
	for (const i of items) {
		const type = i.type === "equipment" && i.system?.equipped ? i.system.armor?.type : "";
		if (type === "shield") out.shield = true;
		else if (["light", "medium", "heavy"].includes(type)) out.armor = type;
	}
	return out;
}

/** A exigência de equipamento da habilidade está cumprida? */
export function meetsArmorRule(req, worn) {
	const light = !worn.armor || worn.armor === "light";
	if (req === "sem-armadura") return !worn.armor && !worn.shield;
	if (req === "sem-armadura-com-escudo") return !worn.armor;
	if (req === "duas-armas") return worn.twoWeapons && !worn.shield;
	if (req === "leve") return light;
	if (req === "leve-sem-escudo") return light && !worn.shield;
	return true;
}

/** Arma que aceita Acuidade com Arma: leve ou marcada como de Acuidade. */
export function isFinesse(item) {
	const p = item?.system?.properties ?? {};
	return item?.type === "weapon" && (!!p.lgt || !!p.fin || item.system?.weaponType === "natural") && item.system?.actionType !== "rwak";
}

/** O efeito com `with` vale para este item (arma escolhida no Foco em Arma, magia escolhida…)? */
function matchesItem(effect, item) {
	if (!effect.with) return true;
	if (!item) return false;
	const p = item.system?.properties ?? {};
	if (effect.with === "self") return item.id === effect.itemId;
	if (effect.with === "finesse") return isFinesse(item);
	if (effect.with === "weapon") return item.type === "weapon";
	if (effect.with === "twoHanded") return item.type === "weapon" && !!p.two;
	if (effect.with === "oneHanded") return item.type === "weapon" && !p.two && !p.lgt && item.system?.weaponType !== "natural" && !/desarmad/i.test(item.name);
	if (effect.with === "natural") return item.type === "weapon" && (item.system?.weaponType === "natural" || /desarmad/i.test(item.name));
	if (effect.with === "projectile") return item.type === "weapon" && !!p.amm;
	return effect.with === "choice" && matchesChoice(effect.choice, item);
}

const ARMOR_KIND = { leve: "light", media: "medium", pesada: "heavy" };
/** O item é o escolhido no talento? Vale o nome ("Espada Longa") ou o tipo de armadura ("Média"). */
export function matchesChoice(choice, item) {
	if (!choice || !item) return false;
	const kind = ARMOR_KIND[norm(choice)];
	if (kind) return item.system?.armor?.type === kind;
	const names = [item.name, item.flags?.trpg?.baseName].map(norm);
	return norm(choice).split(/ ou |, /).filter(Boolean).some((c) => names.some((n) => n === c || n.startsWith(`${c} `) || n.startsWith(`${c}+`)));
}

/** Alvos marcados (T) de quem está rolando. */
/** Jornada do mundo; {} fora do Foundry ou antes de registrar. */
const journeyNow = () => { try { return globalThis.game?.settings?.get("trpg", "journey") ?? {}; } catch { return {}; } };
const autoVersus = () => { try { return globalThis.game?.settings?.get("trpg", "autoVersus") !== false; } catch { return true; } };
const markedFoes = () => [...(globalThis.game?.user?.targets ?? [])].map((t) => t?.actor).filter(Boolean);

/** Efeitos da ficha, prontos para somar. */
export class EffectSet {
	/** @param {object[]} list @param {object} vars variáveis das fórmulas (@nivel, @car…) */
	constructor(list, vars = {}) {
		this.list = list;
		this.vars = vars;
	}

	/** Valor numérico do efeito agora; fórmula inválida ou com dado → null. */
	valueOf(e) {
		if (typeof e.value === "string" && DICE.test(e.value)) return null;
		try {
			const v = formulaValue(e.value, { ...this.vars, ...(["hp", "hp.level", "mp"].includes(e.target) ? this.vars.lasting : {}), classe: this.vars.classes?.[e.classId] ?? this.vars.nivel, vez: e.vez ?? 1, vezes: e.vezes ?? 1 });
			return Number.isFinite(v) ? v : null;
		} catch {
			return null;
		}
	}

	/** Efeitos sempre ativos destes alvos. Os presos a um item só entram quando `item` combina. */
	active(targets, item = null) {
		return this.list.filter((e) => !e.when && targets.includes(e.target) && matchesItem(e, item));
	}

	/**
	 * Soma dos efeitos sempre ativos. Magias na mesma característica não somam (errata): vale o maior bônus, e as
	 * penalidades continuam valendo.
	 * @returns {{total:number, parts:{source:string,value:number}[], formulas:string[]}} formulas = só os que têm dado
	 */
	sum(targets, item = null) {
		const parts = [];
		const formulas = [];
		const best = {};
		for (const e of this.active(targets, item)) {
			const value = this.valueOf(e);
			if (value === null) {
				if (typeof e.value === "string" && DICE.test(e.value)) formulas.push(e.value);
				continue;
			}
			if (!value) continue;
			const part = { source: e.source, value };
			// Magias não somam entre si, nem itens mágicos entre si (p. 251)
			const group = value > 0 ? (e.spell && !e.cumulative ? "spell" : e.magicItem ? "item" : "") : "";
			if (group) {
				if (best[group]?.value >= value) continue;
				if (best[group]) parts.splice(parts.indexOf(best[group]), 1);
				best[group] = part;
			}
			parts.push(part);
		}
		return { total: parts.reduce((s, p) => s + p.value, 0), parts, formulas };
	}

	/** Efeitos de situação, como caixas da janela de rolagem (desmarcadas). */
	situational(targets, item = null, foes = markedFoes(), flanked = false) {
		return this.list.filter((e) => e.when && targets.includes(e.target) && matchesItem(e, item)).flatMap((e) => {
			const value = this.valueOf(e) ?? (DICE.test(String(e.value)) ? e.value : null);
			return value === null || value === 0 ? [] : [{ id: e.id, name: `${e.source}: ${e.when}`, value: /^[-+]/.test(String(value)) ? String(value) : `+${value}`, active: Boolean(e.on) || (autoVersus() && foes.length > 0 && foes.every((f) => matchesFoe(e, f, flanked))) }];
		});
	}
}

/** Item mágico: pronto do livro, ou montado na Forja com bônus ou poder. */
export const isMagicItem = (i) => { const f = i?.flags?.trpg; return Boolean(f?.magic) || Number(f?.forged?.sel?.bonus) > 0 || (f?.forged?.sel?.poderes?.length ?? 0) > 0; };

/**
 * Itens mágicos em uso: até quatro entre armaduras, escudos e acessórios (p. 251). Armadura e escudo entram primeiro na
 * conta; dos acessórios, os que foram postos por último ficam sem efeito.
 * @returns {{used:number, max:number, over:Set<string>}}
 */
export function magicUse(items, extra = 0) {
	const worn = [...items].filter((i) => i.type === "equipment" && i.system?.equipped && isMagicItem(i) && !i.flags.trpg.noLimit);
	const max = 4 + extra;
	const rank = (i) => (["light", "medium", "heavy", "shield"].includes(i.system.armor?.type) ? -1 : Number(i.flags.trpg.wornAt) || 0);
	const off = (() => { try { return globalThis.game?.settings?.get("trpg", "magicLimit") === false; } catch { return false; } })();
	const over = off ? [] : worn.map((i, n) => [i, rank(i), n]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).slice(max).map(([i]) => i.id);
	return { used: worn.length, max, over: new Set(over) };
}

/** O efeito é só para quem tem esta tendência, classe, raça, divindade ou perícias? */
function matchesOwner(mine, actor, classes) {
	if (!mine) return true;
	const d = actor.system?.details ?? {};
	if (mine.align && !ALIGN[mine.align]?.test(norm(d.alignment))) return false;
	if (mine.class && !classes[mine.class]) return false;
	if (mine.notClass && classes[mine.notClass]) return false;
	if (mine.race && !norm(d.race).startsWith(norm(mine.race))) return false;
	if (mine.deity && !norm(actor.flags?.trpg?.deity).includes(norm(mine.deity))) return false;
	return !mine.skills || mine.skills.every((k) => Number(actor.system?.skills?.[k]?.value) > 0);
}

/**
 * Junta os efeitos dos itens e dos efeitos ativos do ator.
 * @param {Actor} actor
 * @returns {EffectSet}
 */
export function collectEffects(actor) {
	const items = [...(actor.items ?? [])];
	const worn = wornArmor(items);
	const list = [];
	const classes = {};
	for (const i of items) if (i.type === "class" && i.flags?.trpg?.livro?.id) classes[i.flags.trpg.livro.id] = parseInt(i.system.levels) || 1;
	const extra = items.flatMap((i) => i.flags?.trpg?.fx ?? []).filter((e) => e?.target === "magicLimit").reduce((s, e) => s + (Number(e.value) || 0), 0);
	const use = magicUse(items, extra);
	const add = (owner, flags, magic = false) => {
		if (!Array.isArray(flags?.fx) || (flags.toggle && !flags.active) || !meetsArmorRule(flags.req, worn)) return;
		flags.fx.forEach((e, i) => {
			if (!e?.target || e.value === null || e.value === undefined || e.value === "" || !matchesOwner(e.mine, actor, classes)) return;
			// CA e RD de uma armadura escolhida: valem enquanto ela estiver vestida
			if (e.with === "choice" && ["ac", "rd", "armorPenalty"].includes(e.target)) {
				if (!items.some((i) => i.type === "equipment" && i.system?.equipped && matchesItem({ ...e, choice: flags.choice }, i))) return;
				e = { ...e, with: undefined };
			}
			list.push({ ...e, id: `${owner.id ?? owner._id ?? owner.name}.${i}`, source: owner.name, itemId: owner.id, choice: flags.choice, classId: flags.classId, vez: flags.vez, vezes: flags.vezes, spell: !!flags.spell, magicItem: magic && e.with !== "self" && !e.armor && !e.stackable, owner: actor.uuid });
		});
	};
	for (const i of items) {
		if (["equipment", "weapon"].includes(i.type) && !i.system?.equipped) continue;
		if (use.over.has(i.id)) continue; // quinto item mágico
		const magic = isMagicItem(i);
		add(i, i.flags?.trpg, magic);
		// Os poderes da munição ligada à arma valem nela (flecha anticriatura num arco comum)
		const ammo = i.system?.consume?.type === "ammo" ? items.find((x) => (x.id ?? x._id) === i.system.consume.target)?.flags?.trpg?.ammoPowers ?? [] : [];
		const powers = powerFx([...new Set([...(i.flags?.trpg?.forged?.sel?.poderes ?? []), ...ammo])], i.flags?.trpg?.forged?.sel?.energia);
		if (powers.length) add(i, { fx: powers }, magic);
	}
	for (const e of actor.effects ?? []) if (!e.disabled) add(e, e.flags?.trpg);
	for (const e of actor._auras ?? []) list.push({ ...e }); // auras de quem está perto (module/mapa.js)
	// Clima ligado pelo mestre e padrão de vida (module/jornada.js)
	for (const e of journeyFx(journeyNow(), actor.flags?.trpg?.living, actor.type === "character")) list.push(e);

	const s = actor.system;
	const mod = (k) => Number(s.abilities?.[k]?.mod) || 0;
	// PV e PM máximos não mudam com nada temporário nem com item que mexa na habilidade (regra da mesa): vale a habilidade da ficha
	const own = (k) => { const a = s.abilities?.[k] ?? {}; return Math.floor((Math.max(0, (Number(a.value) || 0) - (Number(a.loss) || 0)) - 10) / 2); };
	const lasting = s.abilities ? { for: own("str"), des: own("dex"), con: own("con"), int: own("int"), sab: own("wis"), car: own("cha") } : {};
	const nivel = Number(s.details?.level) || 0;
	const tormenta = Math.max(0, items.filter((i) => i.flags?.trpg?.featType === "tormenta").length - 1);
	const set = new EffectSet(list, { nivel, meionivel: Math.floor(nivel / 2), for: mod("str"), des: mod("dex"), con: mod("con"), int: mod("int"), sab: mod("wis"), car: mod("cha"), lasting, tormenta, classes });
	set.magicUse = use;
	return set;
}

/**
 * Menor número no d20 que ameaça crítico com esta arma: dobrar a margem vem antes dos aumentos (p. 96).
 * @returns {number}
 */
export function critThreshold(actor, item) {
	const base = Number(item.system?.critical?.threshold) || 20;
	if (item.type !== "weapon" || !actor?.items) return base;
	let times = 1;
	let plus = 0;
	for (const i of actor.items) {
		const f = i.flags?.trpg;
		if (!f?.threat || !matchesItem({ with: f.threat.with, choice: f.choice }, item)) continue;
		times = Math.max(times, f.threat.times ?? 1);
		plus += f.threat.plus ?? 0;
	}
	for (const e of actor.bookEffects?.active?.(["weapon.threat"], item) ?? []) times = Math.max(times, actor.bookEffects.valueOf(e) ?? 1);
	return Math.max(2, 21 - ((21 - base) * times + plus));
}

/** Variáveis próprias das fórmulas de um item do livro: @classe, @vez, @vezes e @tormenta. */
export function itemVars(actor, item) {
	const f = item.flags?.trpg ?? {};
	const vars = actor?.bookEffects?.vars ?? {};
	return { classe: vars.classes?.[f.classId] ?? vars.nivel ?? 0, vez: f.vez ?? 1, vezes: f.vezes ?? 1, tormenta: vars.tormenta ?? 0 };
}

const kindTargets = (kind, item) => {
	const type = item.system?.actionType;
	const reach = ["mwak", "msak"].includes(type) ? "melee" : ["rwak", "rsak"].includes(type) ? "ranged" : "";
	return [...(kind === "attack" ? ["all"] : []), kind, ...(reach ? [`${kind}.${reach}`] : []), ...(kind === "damage" && item.isSpellLike ? ["damage.spell"] : [])];
};

/** Bônus fixo de ataque ou dano deste item (arma, magia…), com as fontes. */
export function itemBonus(actor, item, kind) {
	const r = actor.bookEffects.sum(kindTargets(kind, item), item);
	return kind === "damage" ? { ...r, formulas: [...(r.total ? [String(r.total)] : []), ...r.formulas] } : r;
}

/** Caixas de situação para o ataque ou o dano deste item. */
export function itemSituational(actor, item, kind, flanked = false) {
	return actor.bookEffects.situational(kindTargets(kind, item).filter((t) => t !== "all"), item, undefined, flanked);
}

/** Tendência escrita por extenso ("Leal e Maligno", "Ordeiro e mau") ou na sigla ("le"). */
const ALIGN = { malignos: /malign|\bma[ul]\b|\bma\b|^[lnc]e$/, bondosos: /bondos|\bbo[ma]\b|\bboa\b|^[lnc]g$/, leais: /\bleal|ordeir|^l[gne]$/, caoticos: /caotic|^c[gne]$/, neutros: /neutr\w*$|^(ln|cn|tn|n)$/ };

/** Tipo da criatura; personagem jogador é humanoide, a não ser que a ficha diga outra coisa. */
export function creatureType(actor) {
	if (actor?.flags?.trpg?.undead) return "mortoVivo";
	return actor?.flags?.trpg?.creatureType || actor?.system?.details?.type?.value || (actor?.type === "character" ? "humanoid" : "");
}

const GRADES = [["", 0], ["Aprimorada", 1], ["Maior", 2]];
/** Poderes de armadura e escudo com número fixo (p. 257–259). */
const ARMOR_POWERS = {
	...Object.fromEntries(GRADES.flatMap(([g, i]) => [
		[`escorregadia${g}`, () => [{ target: "skill.acr", value: 5 * (i + 1), when: "na arte da fuga" }]],
		[`sombria${g}`, () => [{ target: "skill.fur", value: 5 * (i + 1) }]],
		[`resistenciaAMagia${g}`, () => [{ target: "rm", value: 2 * (i + 1) }]],
		[`resistenciaAEnergia${g}`, (energy) => (energy ? [{ target: `re.${energy}`, value: 10 * (i + 1) }] : [])],
	])),
	abencoado: () => [{ target: "re.necrotic", value: 10 }],
	fortificacaoLeve: () => [{ target: "critIgnore", value: 25 }],
	fortificacaoModerada: () => [{ target: "critIgnore", value: 75 }],
	fortificacaoPesada: () => [{ target: "imm.critico", value: 1 }],
	invulnerabilidade: () => [{ target: "rd", value: 5, unless: "mágica" }],
	apanhadorDeFlechas: () => [{ target: "ac", value: 2, when: "contra ataques à distância" }],
};

/** O que a munição soma nesta arma: o melhor bônus mágico dos dois, nunca os dois (p. 252), e os dados extras dela. */
export function ammoExtra(weapon, ammo) {
	const parts = structuredClone(ammo.system?.damage?.parts ?? []);
	const bonus = Number(ammo.system?.attackBonus) || 0;
	const sel = weapon.flags?.trpg?.forged?.sel;
	if (!sel) return { attack: bonus, parts };
	const flat = parts.findIndex(([f]) => /^\d+$/.test(String(f)));
	if (flat >= 0) { const left = Number(parts[flat][0]) - (Number(sel.bonus) || 0); left > 0 ? (parts[flat][0] = String(left)) : parts.splice(flat, 1); }
	return { attack: Math.max(0, bonus - (Number(weapon.system?.attackBonus) || 0)), parts };
}

/**
 * Efeitos dos poderes da Forja. Arma, contra certas criaturas: Anticriatura +2 e +2d6; Sagrada, Profana, Anárquica e
 * Axiomática +2d6. Armadura: os números fixos acima. `energy` = tipo da Resistência a energia.
 */
export function powerFx(powers = [], energy = "") {
	const out = [];
	const add = (when, vs, list) => { for (const [target, value] of list) out.push({ target, value, when, vs, with: "self" }); };
	const TYPES = { animal: ["animal", "animais"], construto: ["construto", "construtos"], espirito: ["espirito", "espíritos"], humanoide: ["humanoid", "humanoides"], monstro: ["monstro", "monstros"], "morto-vivo": ["mortoVivo", "mortos-vivos"] };
	const SIDES = { sagrada: "Malignos", profana: "Bondosos", anarquica: "Leais", axiomatica: "Caóticos" };
	for (const id of powers) {
		const kind = TYPES[id.replace(/^anticriatura-/, "")];
		if (id.startsWith("anticriatura-") && kind) add(`contra ${kind[1]}`, { type: [kind[0]] }, [["attack", 2], ["damage", "2 + 2d6"]]);
		if (SIDES[id]) add(`contra ${SIDES[id]}`, { align: SIDES[id] }, [["damage", "2d6"]]);
		if (ARMOR_POWERS[id]) out.push(...ARMOR_POWERS[id](energy));
	}
	return out;
}

const AGAINST = { veneno: /contra .*venen/, doenca: /contra .*doenc/, armadilha: /contra .*armadilh/, magia: /contra .*magias?\b(?! d[eo])/, clima: /contra .*(frio|calor)/, medo: /contra .*medo/, encantamento: /contra .*encantament/ };
/** Marca sozinhas as caixas "contra venenos", "contra armadilhas"… quando se sabe contra o que é o teste. Vale para as do jogador também. */
export function markAgainst(list, tags = []) {
	if (!tags.length || !autoVersus()) return list;
	return list.map((c) => (c.active || !tags.some((t) => AGAINST[t]?.test(norm(String(c.name).split(": ").pop()))) ? c : { ...c, active: true }));
}

/** Finta que deixou esta criatura desprevenida só para quem fintou (p. 227). */
export const feintOn = (foe, byUuid) => (byUuid ? [...(foe?.effects ?? [])].find((e) => !e.disabled && e.flags?.trpg?.feint?.by === byUuid) ?? null : null);

/** O efeito "contra tamanho tal" vale contra esta criatura? */
function matchesFoe(e, foe, flanked = false) {
	if (!e.vs || !foe) return false;
	if (e.vs.size && !sizeInRange(foe.system?.traits?.size, e.vs.size)) return false;
	if (e.vs.align && !ALIGN[norm(e.vs.align)]?.test(norm(foe.system?.details?.alignment))) return false;
	if (e.vs.type && !e.vs.type.includes(creatureType(foe))) return false;
	if (e.vs.open && !flanked && !feintOn(foe, e.owner) && ![...(foe.statuses ?? [])].some((id) => CONDITIONS[id]?.flatFooted || CONDITIONS[id]?.helpless)) return false;
	return true;
}

/** Bônus que só valem contra esta criatura e não têm janela para marcar (CA contra atacante Grande). */
export function versusBonus(actor, foe, target) {
	const fx = actor?.bookEffects;
	return (fx?.list ?? []).filter((e) => e.when && e.target === target && matchesFoe(e, foe)).reduce((s, e) => s + (fx.valueOf(e) ?? 0), 0);
}

/**
 * CA que depende de algo que só a mesa sabe ("contra o oponente escolhido"): aviso ao mestre quando ela mudaria o acerto.
 * @returns {string} "" quando não muda nada
 */
export function acNote(actor, foe, { total, ac, hit }) {
	if (!hit) return "";
	const fx = actor?.bookEffects;
	return (fx?.list ?? []).filter((e) => e.when && e.target === "ac" && !e.vs && ac + (fx.valueOf(e) ?? 0) > total)
		.map((e) => `Com +${fx.valueOf(e)} na CA ${e.when} (${e.source}), este ataque erraria.`).join(" ");
}

/** Texto de RD da ficha: a digitada junto com a das habilidades (vale a maior; as marcadas `stacks` somam em todas). */
export function damageReductionText(typed, effects) {
	const list = effects.active(["rd"]);
	const values = (f) => list.filter(f).map((e) => effects.valueOf(e) ?? 0).filter((v) => v > 0);
	const extra = values((e) => e.stacks).reduce((s, v) => s + v, 0);
	const out = [];
	const plain = Math.max(0, ...values((e) => !e.stacks && !e.unless));
	if (plain + extra) out.push(String(plain + extra));
	for (const e of list.filter((x) => x.unless && !x.stacks)) out.push(`${(effects.valueOf(e) ?? 0) + extra}/${e.unless}`);
	if (typed) out.push(extra ? typed.replace(/\d+/g, (n) => String(Number(n) + extra)) : typed);
	return out.join("; ");
}

/** Texto de RE da ficha: a digitada e a das habilidades. */
export function energyResistanceText(typed, effects) {
	const own = Object.entries(RE_NAMES).flatMap(([type, name]) => {
		const best = Math.max(0, ...effects.active([`re.${type}`]).map((e) => effects.valueOf(e) ?? 0));
		return best ? [`${name} ${best}`] : [];
	});
	return [typed, ...own].filter(Boolean).join("; ");
}
