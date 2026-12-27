/**
 * O plano da ficha (module/plano-ficha.js) vira itens e campos do personagem.
 * Subir e desfazer gravam só a DIFERENÇA entre a ficha do plano antigo e a do novo: o que o jogador ou o mestre mudou à
 * mão (nome, texto, PV a mais, item apagado) fica como está. Cada item do plano leva flags.trpg.plan = chave única.
 * Puro, menos applyPlan. Testado em trpg-preview/test/ficha-itens.test.mjs.
 */
import { sightFor } from "./mapa.js";
import { acervoIcon, acervoItemData } from "./acervo.js";
import { SKILL_NAMES, expandClass, formulaValue, stepsUpTo, unmetRequirements } from "./livros.js";
import { castableCircles, noSpells, planState, raceOf } from "./plano-ficha.js";

export const ALIGNMENTS = { lg: "Leal e Bondoso", ng: "Neutro e Bondoso", cg: "Caótico e Bondoso", ln: "Leal e Neutro", tn: "Neutro", cn: "Caótico e Neutro", le: "Leal e Maligno", ne: "Neutro e Maligno", ce: "Caótico e Maligno" };
const ENERGY_NAMES = { acid: "Ácido", lightning: "Eletricidade", fire: "Fogo", cold: "Frio", thunder: "Sônico" };
const FEAT_TYPES = { combate: "Combate", pericia: "Perícia", magia: "Magia", destino: "Destino", concedido: "Poder concedido", tormenta: "Tormenta", racial: "Racial", moreau: "Moreau", regional: "Regional", ambiental: "Ambiental", desvantagem: "Desvantagem", epico: "Épico" };
const ARMOR_PROF = { leve: "lgt", media: "med", pesada: "hvy", escudo: "shl" };
const WEAPON_PROF = { simples: "sim", marcial: "mar" };
const ACTIVATION = { action: "action", free: "free", full: "full", move: "bonus", reaction: "reaction" };
const HIT_DICE = { 5: "d10", 4: "d8", 6: "d12" };
const ICONS = { class: "icons/svg/upgrade.svg", trait: "icons/svg/mystery-man.svg", feature: "icons/svg/aura.svg", talent: "icons/svg/book.svg", active: "icons/svg/lightning.svg", heal: "icons/svg/heal.svg", attack: "icons/svg/combat.svg" };

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const slug = (s) => String(s).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const andList = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l.at(-1)}` : l[0] ?? "");
const para = (...texts) => texts.filter(Boolean).map((t) => `<p>${esc(t)}</p>`).join("");

/* -------------------------------------------- */
/*  Itens                                       */
/* -------------------------------------------- */

/** Texto da escolha feita num talento ("Atletismo", "Fogo", "Espada Longa"). */
function choiceLabel(feat, choice, lib) {
	if (!choice) return "";
	if (feat.choice === "deity") return lib.deities.find((d) => d.id === choice)?.name ?? choice;
	return SKILL_NAMES[choice] ?? feat.options?.find((o) => o.id === choice)?.name ?? ENERGY_NAMES[choice] ?? lib.spells?.find((s) => s.id === choice)?.name ?? choice;
}

/** Efeitos com a escolha no lugar: "skill.choice" vira "skill.ath". */
const resolveFx = (fx, choice) => list(fx).map((e) => (e.target.endsWith(".choice") ? { ...e, target: e.target.replace(/choice$/, choice || "nenhuma") } : { ...e }));

/** Usos, ativação, duração e alcance no formato do item. */
function usage(x, vars) {
	const u = x.uses;
	if (!u) return {};
	let max = 0;
	try { max = u.max === undefined ? 0 : Math.max(0, formulaValue(u.max, vars)); } catch { /* fórmula livre da casa: o Foundry calcula */ }
	return {
		...(u.max === undefined ? {} : { uses: { value: max, max: String(u.max), per: u.per ?? "day" } }),
		activation: { type: ACTIVATION[u.action] ?? "", cost: u.action ? 1 : 0, condition: u.action === "move" ? "Ação de movimento" : "" },
		...(u.duration ? { duration: { value: u.duration.value, units: u.duration.units } } : {}),
		...(u.range ? { range: { value: u.range, long: null, units: "m" } } : {}),
	};
}

/** Rolagem da habilidade: cura, dano com tipo, dados soltos ou teste próprio. `save: { ability, key }` = CD 10 + ½ nível + key. */
function rolls(x, damageType) {
	if (x.save) return { actionType: "save", ...(x.dice ? { damage: { parts: [[x.dice, x.damageType ?? ""]], versatile: "" } } : {}), save: { ability: x.save.ability, dc: null, scaling: x.save.key } };
	if (x.heal) return { actionType: "heal", damage: { parts: [[x.heal, "healing"]], versatile: "" } };
	if (x.dice && damageType) return { actionType: "save", damage: { parts: [[x.dice, damageType]], versatile: "" }, save: { ability: "reflex", dc: null, scaling: "cha" } };
	if (x.dice || x.roll) return { actionType: "util", formula: x.dice ?? x.roll };
	return {};
}

/** PV e PM já entram no total calculado pelo plano. */
const FIXED = ["hp", "hp.level", "mp"];

/** Itens (dados de criação) que o plano dá ao personagem, cada um com flags.trpg.plan único. standalone: item avulso leva também PV e PM, que o plano gravaria na ficha. */
export function planItems(plan, lib, { standalone = false } = {}) {
	const state = planState(plan, lib);
	const out = [];
	const race = raceOf(plan, lib);
	const baseVars = { nivel: state.level, for: state.mods.str, des: state.mods.dex, con: state.mods.con, int: state.mods.int, sab: state.mods.wis, car: state.mods.cha };
	const bookOf = (x) => ({ id: x.id, book: x.book ?? lib.book ?? "basico" });
	const sourceOf = (x) => [x.bookName ?? lib.bookName ?? "Módulo Básico", x.page].filter(Boolean).join(" ");

	const push = (key, { name, type = "feat", img, system = {}, flags = {} }) => out.push({ name, type, img, system, flags: { trpg: { plan: key, ...flags } } });
	/** Habilidade, traço ou talento: sempre com os mesmos campos, para a diferença entre níveis nunca precisar apagar chave. */
	const pushFeat = (key, x, { name, texts, tag, category, requirements = "", page, fx = x.fx, extra = {}, vars = baseVars, icon }) => {
		const toggled = !!(x.active || x.toggle || x.forms);
		const damageType = x.chosen?.find((o) => o.damageType)?.damageType ?? x.damageType;
		push(key, {
			name,
			img: x.heal ? ICONS.heal : toggled ? ICONS.active : icon,
			system: { description: { value: para(...texts), chat: "", unidentified: "" }, source: page, type: tag, requirements, ...usage(x, vars), ...rolls(x, damageType) },
			flags: { featCategory: category, livro: bookOf(x), fx: [...resolveFx(list(fx).filter((e) => standalone || !FIXED.includes(e.target)), extra.choice), ...resolveFx(x.toggle?.fx, extra.choice)], toggle: toggled, after: x.after ?? "", encounter: !!x.uses?.encounter, req: x.req ?? "", sets: Object.fromEntries(Object.entries(x.sets ?? {}).map(([k, v]) => [k.replace("skill.", ""), v])), threat: x.threat ?? null, ...(x.aura ? { aura: x.aura } : {}), ...(x.reroll ? { reroll: x.reroll } : {}), ...(x.tempHp ? { tempHp: Number(x.tempHp) } : {}), finesse: !!x.finesse, ...(x.buff ? { buff: x.buff } : {}), ...(x.forms ? { forms: x.forms } : {}), ...(x.save?.effect ? { saveEffect: x.save.effect } : {}), ...extra },
		});
	};
	const attack = (key, { name, dice, type, livro, extra = "" }) => push(key, {
		name,
		type: "weapon",
		img: ICONS.attack,
		system: { description: { value: para(extra), chat: "", unidentified: "" }, weaponType: "natural", proficient: true, equipped: true, actionType: "mwak", damage: { parts: [[dice, type]], versatile: "" }, critical: { threshold: 20, multiplier: 2 }, activation: { type: "action", cost: 1, condition: "" } },
		flags: { livro },
	});
	let unarmed = null;
	const extras = (x, key, livro) => {
		for (const a of x.attacks ?? []) attack(`attack:${key}/${slug(a.name)}`, { name: x.active ? `${a.name} (${x.name.toLowerCase()})` : a.name, dice: a.dice, type: { mordida: "piercing", pancada: "bludgeoning" }[slug(a.name)] ?? "slashing", livro, extra: a.count > 1 ? `${a.count} ataques.` : "" });
		if (x.weapon) attack(`attack:${key}/${slug(x.weapon.name)}`, { name: x.weapon.name, dice: x.weapon.damage, type: x.weapon.type, livro });
		if (x.unarmed && (!unarmed || diceAverage(x.unarmed) > diceAverage(unarmed.dice))) unarmed = { dice: x.unarmed, livro };
	};

	// Classes
	for (const [id, levels] of Object.entries(state.classes)) {
		const cls = lib.classes.find((c) => c.id === id);
		const { magic } = expandClass(cls, picksOf(plan, id));
		const pool = magic ? null : state.pools[id]; // Truque mágico do ladino
		push(`class:${id}`, {
			name: cls.name,
			type: "class",
			img: ICONS.class,
			system: { description: { value: para(cls.summary, cls.ex), chat: "", unidentified: "" }, source: sourceOf(cls), levels, bab: cls.bab, hitDice: HIT_DICE[cls.hp[1]] ?? "d6", spellcasting: { progression: magic || pool ? "full" : "none", ability: magic?.key ?? pool?.key ?? "" } },
			flags: { livro: bookOf(cls), castingMode: magic?.mode ?? (pool ? "spontaneous" : "") },
		});
	}
	const blanks = plan.levels.filter((l) => !l.class && !l.other).length; // `other`: classe de fora dos livros, que já tem o item dela
	if (blanks) push("class:em-branco", { name: "Nível em branco (ND +1)", type: "class", img: ICONS.class, system: { description: { value: para("Regra da casa: conta no nível do personagem (½ nível, perícias, talentos e habilidades), mas não dá PV, PM, BBA nem habilidade de classe."), chat: "", unidentified: "" }, source: "Da casa", levels: blanks, bab: "none", hitDice: "d6", spellcasting: { progression: "none", ability: "" } }, flags: { livro: { id: "", book: "casa" }, castingMode: "" } });

	// Raça
	if (race && state.level) for (const t of state.traits) {
		const picked = t.pick ? plan.race.choices[t.id] : undefined;
		pushFeat(`trait:${t.id}`, t, {
			name: picked ? `${t.name} (${SKILL_NAMES[picked] ?? picked})` : t.name,
			texts: [t.summary], tag: `Raça, ${t.model ?? race.name}`, category: "racial", page: sourceOf({ ...race, page: t.page ?? race.page, ...(t.bookName ? { bookName: t.bookName } : {}) }), icon: ICONS.trait,
			fx: [...list(t.fx), ...(picked ? [{ target: `skill.${picked}`, value: t.pick.value }] : [])],
		});
		extras(t, `trait/${t.id}`, bookOf(t));
	}

	// Habilidades de classe. Escolha única entra no texto da própria habilidade; as que se repetem viram um item cada.
	for (const f of state.features) {
		const cls = lib.classes.find((c) => c.id === f.classId);
		const key = `feature:${cls.id}/${f.id}`;
		const vars = { ...baseVars, classe: state.classes[cls.id] };
		const common = { tag: `Classe, ${cls.name}`, category: "class", page: sourceOf(cls), icon: ICONS.feature, vars };
		const own = (o) => o.active || o.uses || o.heal || list(f.choice.at).length > 1;
		const inside = (f.chosen ?? []).filter((o) => !own(o));
		const god = f.id === "devoto" ? lib.deities.find((d) => d.id === state.deity) : null;
		pushFeat(key, f, {
			...common,
			name: [f.name, inside.map((o) => o.name).join(", ") || god?.name].filter(Boolean).join(": "),
			texts: [f.summary, ...inside.map((o) => `${o.name}: ${o.summary}`)],
			fx: [...list(f.fx), ...inside.flatMap((o) => o.fx ?? [])],
			extra: { classId: cls.id },
		});
		extras(f, key.slice(8), bookOf(f));
		for (const o of f.chosen ?? []) extras(o, `${key.slice(8)}:${o.id}`, bookOf(f));
		const times = {};
		for (const o of (f.chosen ?? []).filter(own)) {
			const n = (times[o.id] = (times[o.id] ?? 0) + 1);
			const mastery = o.pick?.kind === "skill" ? picksOf(plan, cls.id)[`${f.id}:${o.id}`] ?? [] : [];
			pushFeat(`${key}:${o.id}${n > 1 ? `#${n}` : ""}`, o, { ...common, name: f.id.includes("predileto") || f.id === "espadas-ancestrais" ? `${f.name}: ${o.name}` : o.name, texts: [o.summary, mastery.length ? `Perícias: ${andList(mastery.map((id) => SKILL_NAMES[id] ?? id))}.` : ""], extra: { classId: cls.id, vez: n, ...(mastery.length ? { mastery } : {}) } });
		}
	}

	// Talentos: os que só dão mais usos por dia viram um item; os outros, um por vez que foram escolhidos
	const requirementTexts = (feat) => unmetRequirements(feat, { abilities: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, bab: -1, level: 0, classes: {}, race: "", skills: [], feats: [], features: [], alignment: "ce", deity: "", casts: [] }, { feats: lib.feats, deities: lib.deities, races: lib.races, classes: lib.classes }).map((r) => r.label).join(", ");
	const taken = {};
	for (const f of state.feats) {
		const feat = lib.feats.find((x) => x.id === f.id);
		if (!feat) continue;
		const base = `feat:${f.id}${f.choice ? `|${slug(f.choice)}` : ""}`;
		const vez = (taken[f.id] = (taken[f.id] ?? 0) + 1);
		const same = state.feats.filter((x) => x.id === f.id);
		if (feat.repeat === "uses" && vez > 1) continue;
		const vezes = feat.repeat === "uses" ? same.length : 1;
		const again = same.filter((x, i) => i < vez - 1 && x.choice === f.choice).length;
		const label = choiceLabel(feat, f.choice, lib);
		const steps = Object.values(Object.fromEntries(stepsUpTo(feat, state.level).flatMap((s) => (s.fx ?? []).map((e) => [e.target, e]))));
		const picked = state.featPicks.filter((p) => p.feat === f.id && p.kind === "skill").map((p) => ({ target: `skill.${p.id}`, value: p.value }));
		pushFeat(`${base}${again ? `#${again + 1}` : ""}`, feat, {
			name: label ? `${feat.name} (${label})` : feat.name,
			texts: [feat.summary],
			tag: `Talento, ${FEAT_TYPES[feat.type] ?? feat.type}`,
			category: "talent",
			requirements: requirementTexts(feat),
			page: sourceOf(feat),
			icon: ICONS.talent,
			// A arma do deus vira a arma escolhida
			fx: [...list(feat.fx).map((e) => (e.with === "deity" ? { ...e, with: "choice" } : e)), ...steps, ...picked, ...(feat.options?.find((o) => o.id === f.choice)?.fx ?? [])],
			extra: { featType: feat.type, choice: list(feat.fx).some((e) => e.with === "deity") ? lib.deities.find((d) => d.id === state.deity)?.weapon ?? "" : feat.choice === "spell" ? label : f.choice ?? "", origin: f.origin, vez, vezes },
			vars: { ...baseVars, vez, vezes },
		});
		extras(feat, base, bookOf(feat));
	}
	if (unarmed) attack("attack:desarmado", { name: "Ataque desarmado", dice: unarmed.dice, type: "bludgeoning", livro: unarmed.livro });

	// Magias conhecidas
	const known = new Set();
	const silent = noSpells(plan, lib);
	const addSpell = (classId, id, lists) => {
		if (silent) return;
		const s = lib.spells?.find((x) => x.id === id);
		const key = `spell:${classId || "talento"}/${id}`;
		if (!s || known.has(key)) return;
		known.add(key);
		const prefer = lists.filter((k) => s.lists?.[k] != null).sort((a, b) => s.lists[a] - s.lists[b])[0];
		const data = acervoItemData(s, { img: acervoIcon(s), prefer });
		out.push({ ...data, flags: { trpg: { ...data.flags.trpg, plan: key, classId } } });
	};
	for (const l of plan.levels) {
		if (!l.class) continue;
		const cls = expandClass(lib.classes.find((c) => c.id === l.class), picksOf(plan, l.class));
		for (const id of [...(l.cantrips ?? []), ...(l.spells ?? [])]) addSpell(l.class, id, cls.magic?.lists ?? ["arcana", "divina"]);
		for (const [id, ids] of Object.entries(l.moreSpells ?? {})) { const own = expandClass(lib.classes.find((c) => c.id === id), picksOf(plan, id)).magic?.lists ?? ["arcana", "divina"]; for (const s of ids) addSpell(id, s, own); }
		for (const p of cls.picks) if (p.kind === "spell") for (const id of l.picks?.[p.feature] ?? []) addSpell(state.pools[l.class] ? l.class : "", id, p.lists ?? ["arcana", "divina"]);
	}
	for (const p of state.featPicks) if (p.kind === "spell") {
		const caps = castableCircles(plan, lib, p.at); // a classe do nível em que aprendeu, para não mudar ao subir
		const lists = lib.feats.find((f) => f.id === p.feat)?.pick?.lists;
		const own = Object.keys(caps).filter((k) => lib.spells?.find((s) => s.id === p.id)?.lists?.[k] <= caps[k].max); // a classe que lança esta magia
		addSpell(lists ? "" : caps[own[0]]?.classId ?? "", p.id, lists ?? (own.length ? own : ["arcana", "divina"]));
	}
	for (const f of state.feats) { const learns = lib.feats.find((x) => x.id === f.id)?.learns; if (learns && f.choice) addSpell("", f.choice, learns.lists); }
	return out;
}

const diceAverage = (d) => { const [n, s] = String(d).split("d").map(Number); return (n || 1) * ((s || 1) + 1); };
const picksOf = (plan, classId) => {
	const out = {};
	for (const l of plan.levels) if (l.class === classId) for (const [k, v] of Object.entries(l.picks ?? {})) (out[k] ??= []).push(...v.map((x) => x?.id ?? x));
	return out;
};

/* -------------------------------------------- */
/*  Campos do personagem                        */
/* -------------------------------------------- */

/**
 * Campos que o plano define, por tipo de mudança.
 * @returns {{add: Object<string,number>, set: Object<string,*>, lists: Object<string,string[]>, skills: string[], pools: string[]}}
 */
export function planActor(plan, lib) {
	const s = planState(plan, lib);
	const race = raceOf(plan, lib);
	const [main, ...others] = Object.keys(s.mp);
	const prof = { armor: new Set(), weapon: new Set() };
	for (const f of s.feats) {
		const g = lib.feats.find((x) => x.id === f.id)?.grants ?? {};
		for (const a of g.armor ?? []) if (ARMOR_PROF[a]) prof.armor.add(ARMOR_PROF[a]);
		for (const w of g.weapon ?? []) if (WEAPON_PROF[w]) prof.weapon.add(WEAPON_PROF[w]);
	}
	const key = main ? expandClass(lib.classes.find((c) => c.id === main), picksOf(plan, main)).magic?.key ?? s.pools[main]?.key ?? "" : "";
	return {
		add: {
			...Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [`system.abilities.${k}.value`, v])),
			"system.attributes.hp.max": s.hp,
			"system.attributes.mp.max": s.mp[main] ?? 0,
			...Object.fromEntries(others.map((id) => [`flags.trpg.mp.${id}.max`, s.mp[id]])),
		},
		set: {
			"system.details.race": race?.name ?? "",
			"system.details.alignment": ALIGNMENTS[plan.alignment] ?? "",
			"flags.trpg.deity": lib.deities.find((d) => d.id === s.deity)?.name ?? "",
			"flags.trpg.mpClass": main ?? "",
			"system.traits.size": race?.size ?? "med",
			...(race?.type ? { "flags.trpg.creatureType": race.type } : {}),
			"system.attributes.movement.walk": race?.speed ?? 9,
			"system.attributes.senses.darkvision": race?.senses?.darkvision ?? 0,
			"prototypeToken.sight": sightFor(race?.senses),
			"system.attributes.senses.special": race?.senses?.lowLight ? "Visão na penumbra" : "",
			"system.attributes.spellcasting": key || "int",
		},
		lists: {
			"system.traits.armorProf.value": [...prof.armor],
			"system.traits.weaponProf.value": [...prof.weapon],
			"system.traits.languages.value": [...new Set(["common", race?.language, ...(plan.languages ?? []), ...s.featPicks.filter((p) => p.kind === "language").map((p) => p.id)].filter(Boolean))],
		},
		skills: s.skills,
	};
}

/* -------------------------------------------- */
/*  Diferença                                   */
/* -------------------------------------------- */

const at = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const flatten = (o, prefix = "") => Object.entries(o ?? {}).flatMap(([k, v]) => (isObject(v) && Object.keys(v).length ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Plano gravado na ficha, ou null. Vai como texto para o Foundry nunca misturar o antigo com o novo. */
export function readPlan(doc) {
	const raw = doc?.flags?.trpg?.plano;
	if (!raw) return null;
	try { return typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return null; }
}

/**
 * O que gravar para a ficha passar do plano atual dela para o novo.
 * @param {{system, flags, items: {_id, name, system, flags}[]}} doc  dados de origem da ficha (não os calculados)
 * @returns {{actor: object, create: object[], update: object[], delete: string[]}}
 */
export function planChanges(doc, plan, lib) {
	const old = readPlan(doc);
	const now = planActor(plan, lib);
	const was = old ? planActor(old, lib) : null;
	const actor = { "flags.trpg.plano": JSON.stringify(plan) };
	const byHand = structuredClone(at(doc, "flags.trpg.byHand") ?? {}); // o que a pessoa já tinha antes de o plano dar: desfazer o nível não tira

	// Números: soma a diferença. Sem plano anterior (ficha nova), o valor é o do plano.
	for (const path of new Set([...Object.keys(now.add), ...Object.keys(was?.add ?? {})])) {
		const to = now.add[path] ?? 0;
		const from = was?.add[path] ?? 0;
		const cur = Number(at(doc, path)) || 0;
		const next = was ? cur + to - from : to;
		if (next !== cur || at(doc, path) === undefined) actor[path] = next;
		if (!path.endsWith(".max")) continue;
		const valuePath = path.replace(/max$/, "value");
		const value = Number(at(doc, valuePath)) || 0;
		const delta = was ? to - from : 0;
		let left = was ? value + delta : to;
		// Desfazer nunca derruba quem está de pé, nem deixa mais que o máximo
		if (delta < 0) left = Math.min(Math.max(left, Math.min(value, path.includes(".hp.") ? 1 : 0)), Math.max(next, value + delta));
		if (left !== value || at(doc, valuePath) === undefined) actor[valuePath] = left;
	}
	for (const [path, v] of Object.entries(now.set)) if (!was || !same(v, was.set[path])) actor[path] = v;
	for (const [path, v] of Object.entries(now.lists)) {
		const before = was?.lists[path] ?? [];
		if (was && same(v, before)) continue;
		const cur = list(at(doc, path));
		const key = path.split(".").at(-2), mine = (byHand[key] ?? []).filter((x) => v.includes(x) || before.includes(x));
		for (const x of was ? v : []) if (!before.includes(x) && cur.includes(x) && !mine.includes(x)) mine.push(x);
		actor[path] = [...new Set([...cur.filter((x) => v.includes(x) || !before.includes(x) || mine.includes(x)), ...v.filter((x) => !before.includes(x))])];
		byHand[key] = mine.filter((x) => v.includes(x));
	}
	const trained = new Set(byHand.skills ?? []);
	for (const id of now.skills) if (!was?.skills.includes(id)) { if (was && Number(at(doc, `system.skills.${id}.value`)) > 0) trained.add(id); actor[`system.skills.${id}.value`] = 1; }
	for (const id of was?.skills ?? []) if (!now.skills.includes(id) && trained.has(id)) trained.delete(id); // já era treinada antes do nível: fica
	else if (!now.skills.includes(id) && Number(at(doc, `system.skills.${id}.value`) ?? 1) === 1) actor[`system.skills.${id}.value`] = 0; // mudou à mão: fica

	byHand.skills = [...trained];
	if (!same(byHand, at(doc, "flags.trpg.byHand") ?? {}) && Object.values(byHand).some((l) => l.length) || at(doc, "flags.trpg.byHand")) actor["flags.trpg.byHand"] = byHand;

	// Itens
	const before = new Map((old ? planItems(old, lib) : []).map((i) => [i.flags.trpg.plan, i]));
	const after = new Map(planItems(plan, lib).map((i) => [i.flags.trpg.plan, i]));
	const have = new Map(doc.items.filter((i) => i.flags?.trpg?.plan).map((i) => [i.flags.trpg.plan, i]));
	const create = [...after].filter(([k]) => !before.has(k) && !have.has(k)).map(([, i]) => i);
	const remove = [...have].filter(([k]) => !after.has(k)).map(([, i]) => i._id);
	const update = [];
	for (const [k, item] of have) {
		const a = before.get(k);
		const b = after.get(k);
		if (!a || !b) continue;
		const from = Object.fromEntries(flatten(a));
		const patch = {};
		for (const [path, v] of flatten(b)) {
			if (same(v, from[path])) continue;
			const cur = at(item, path);
			if (path === "system.uses.value") patch[path] = Math.min(v, Math.max(0, (Number(cur) || 0) + v - (Number(from[path]) || 0)));
			else if (path === "system.levels") { if (Number(cur) !== v) patch[path] = (Number(cur) || 0) + v - from[path]; } // já no destino: é a segunda tentativa de uma gravação que parou no meio
			else if (same(cur, from[path]) || cur === undefined) patch[path] = v; // diferente do que o plano gravou = mudado à mão
		}
		if (Object.keys(patch).length) update.push({ _id: item._id, ...patch });
	}
	return { actor, create, update, delete: remove };
}

/** Grava o plano novo na ficha: itens primeiro, depois os campos (com o plano), para um erro no meio poder ser repetido. */
export async function applyPlan(actor, plan, lib) {
	const changes = planChanges(actor.toObject(), plan, lib);
	if (changes.create.length) await actor.createEmbeddedDocuments("Item", changes.create);
	if (changes.update.length) await actor.updateEmbeddedDocuments("Item", changes.update);
	await actor.update(changes.actor);
	const gone = changes.delete.filter((id) => actor.items.has(id));
	if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone);
	return changes;
}
