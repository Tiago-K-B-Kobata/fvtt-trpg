/** Gerador de NPC: sorteia raça, classe, talentos e magias só com o que os pré-requisitos permitem; o mestre fixa o que quiser. Puro, sem Foundry. */
import { cartEntry, cartItems, forgedId, shopCatalog, startingMoney } from "./loja.js";
import { crUp, modelById, raceModelId } from "./modelos.js";
import { npcName } from "./personalidade.js";
import { ELITE, needOptions, openNeeds, previewSheet, setDeity, setRace, suggestAll, togglePick, toggleRacePick } from "./assistente.js";
import { classWarnings, featWarnings, levelNeeds, MAX_LEVEL, newPlan, planState, prestigeOptions, raceChoice, suggestFor, noSpells } from "./plano-ficha.js";

/** Perfis do NPC. As habilidades de Comum e Chefe são sugestão do sistema; Elite é a mesma de um personagem. */
export const PROFILES = {
	comum: { name: "Comum", hint: "Habilidades medianas e equipamento simples.", scores: [15, 13, 12, 11, 10, 8], wealth: (n) => Math.min(n, 2) },
	elite: { name: "Elite", hint: "Como um personagem de jogador do mesmo nível.", scores: ELITE, wealth: (n) => n },
	chefe: { name: "Chefe", hint: "Habilidades altas e mais itens mágicos.", scores: [18, 16, 14, 13, 12, 10], wealth: (n) => Math.min(20, n + 2) },
};
const FAR = /\b(arcos?|bestas?|disparo|dist[âa]ncia|arremess\w*|tiros?|pistola|mosquete|flechas?)\b/i, NEAR = /corpo a corpo|duas m[ãa]os|espadas?|machados?|escudos?|agarrar|derrubar|atropelar|investida/i;
const ADVENTURE = ["prc", "init", "ath", "acr", "fur", "intu", "inti", "sur", "dip", "eng"];
const KEYS = ["str", "dex", "con", "int", "wis", "cha"], TRIES = 6;
const usable = (lib) => (x) => !x.ally && !x.hidden && !lib.off?.has(x.book);
/** Raças, classes e classes de prestígio que podem ser sorteadas ou fixadas. */
export const pools = (lib) => { const ok = usable(lib); return { races: lib.races.filter(ok), classes: lib.classes.filter((c) => ok(c) && !c.prestige), prestige: lib.classes.filter((c) => ok(c) && c.prestige) }; };

/** O que perseguir para cumprir os pré-requisitos pedidos: talentos (com a cadeia deles), perícias, habilidades, raça, tendência, divindade, conjuração. */
export function goalsFor(lib, base = {}) {
	const g = { feats: new Set(), skills: new Set(), abilities: {}, races: [], features: new Set(), casts: {}, classes: {}, bab: 0, alignments: [], deity: "", choices: {} };
	const arr = (v) => [v].flat().filter((x) => typeof x === "string");
	const feat = (id, depth = 0) => { const f = lib.feats.find((x) => x.id === id); if (!f || g.feats.has(id) || depth > 6) return; g.feats.add(id); for (const q of f.requires ?? []) take(q, depth + 1); };
	const take = (q, depth = 0) => {
		if (q.any) return take(q.any[0], depth);
		if (q.feat) { feat(q.feat, depth); if (q.choice) (g.choices[q.feat] ??= []).push(q.choice); } if (q.skill && q.skill !== "choice") g.skills.add(q.skill); if (q.ability) g.abilities[q.ability] = Math.max(g.abilities[q.ability] ?? 0, q.min ?? 13); if (q.race) g.races.push(arr(q.race));
		if (q.feature) g.features.add(q.feature); if (q.casts) g.casts[q.casts] = Math.max(g.casts[q.casts] ?? 0, q.circle ?? 1); if (q.class) g.classes[q.class] = Math.max(g.classes[q.class] ?? 0, q.level ?? 1);
		if (q.bab) g.bab = Math.max(g.bab, q.bab); g.alignments.push(...arr(q.alignment)); g.deity ||= arr(q.deity)[0] ?? "";
	};
	for (const q of lib.classes.find((c) => c.id === base.prestige?.id)?.requires ?? []) take(q);
	for (const f of base.feats ?? []) feat(f.id);
	for (const c of g.choices["foco-em-pericia"] ?? []) g.skills.add(c);
	return g;
}
/** "ofi*" vale por qualquer Ofício, dos dois lados. */
const same = (a, b) => a === b || (a.endsWith("*") && b.startsWith(a.slice(0, -1))) || (b.endsWith("*") && a.startsWith(b.slice(0, -1)));
const inSkills = (c, k) => c.skills?.list?.some((x) => same(x, k));
/** O que a classe entrega dos pedidos que só vêm de classe: [chave, níveis nela]. */
function supplies(c, g) {
	const out = [];
	for (const id of g.features) { const f = c.features?.find((x) => x.id === id); if (f) out.push([`f:${id}`, f.at ?? 1]); }
	for (const [k, circle] of Object.entries(g.casts)) if (c.magic && (k === "qualquer" || c.magic.lists?.includes(k))) out.push([`m:${k}`, circle * 2]);
	for (const [id, n] of Object.entries(g.classes)) if (c.id === id || c.variantOf === id) out.push([`c:${id}`, n]);
	return out;
}
function bestClasses(classes, g, skip = new Set(), slack = 1) {
	const score = (c) => supplies(c, g).filter(([k]) => !skip.has(k)).length * 25 + [...g.skills].filter((k) => inSkills(c, k)).length * 3 + (g.bab ? { high: 6, med: 2 }[c.bab] ?? 0 : 0);
	const top = classes.map((c) => [score(c), c]).sort((a, b) => b[0] - a[0]); return top.filter(([v]) => v >= top[0][0] - slack).map(([, c]) => c);
}
const fitsAlignment = (al, q) => (q.startsWith("!") ? !fitsAlignment(al, q.slice(1)) : q.length === 2 ? al === q : al.includes(q));
const ALL_AL = ["tn", "ln", "cn", "ng", "ne", "lg", "cg", "le", "ce"], WORD = { leal: "l", ca: "c", bondos: "g", malign: "e" };
const allowed = (rules) => ALL_AL.filter((al) => rules.every((q) => fitsAlignment(al, q)));
/** Tendência que a classe exige. Os livros dizem em texto: "Se virar Leal…", "Tendência não Bondosa e não Leal". */
export function alignmentRules(cls) {
	const ex = cls?.ex ?? "", lose = /virar (Leal|Ca[óo]tic|Bondos|Malign)/i.exec(ex), keep = /deixar de ser (.+?),/i.exec(ex), pre = cls?.features?.find((f) => /^Pré-requisito/i.test(f.name) && /tend[êe]ncia/i.test(f.summary))?.summary ?? "";
	const letter = (t) => WORD[Object.keys(WORD).find((k) => t.toLowerCase().replace("ó", "o").includes(k === "ca" ? "caotic" : k))];
	return [...(lose ? [`!${letter(lose[1])}`] : []), ...(keep ? keep[1].split(" e ").map(letter) : []), ...(pre ? pre.replace(/.*tend[êe]ncia/i, "").split(" e ").map((t) => `${/n[ãa]o/i.test(t) ? "!" : ""}${letter(t)}`) : [])].filter((q) => !q.endsWith("undefined"));
}
/** Classes da ficha que não aceitam a tendência dela. */
const alignmentIssues = (plan, lib) => [...new Set(plan.levels.map((l) => l.class).filter(Boolean))].map((id) => lib.classes.find((c) => c.id === id)).filter((c) => c && !alignmentRules(c).every((q) => fitsAlignment(plan.alignment, q))).map((c) => `${c.name}: a tendência não serve para a classe`);
const featsAt = (l) => [...(l.feats ?? []), ...Object.values(l.raceFeats ?? {}).flat(), ...Object.values(l.picks ?? {}).flat()].map((f) => (typeof f === "string" ? { id: f } : f)).filter((f) => f?.id);
const story = (w) => /^Confira no livro/.test(w);
/** Exigências de história ou que a ficha não sabe conferir: o mestre confirma. */
export const checksIn = (plan, lib) => [...new Set(plan.levels.flatMap((l, i) => (l.class && !plan.levels.slice(0, i).some((x) => x.class === l.class) ? classWarnings(plan, lib, i, l.class).filter(story) : [])).concat(plan.levels.flatMap((l, i) => featsAt(l).filter((f) => lib.feats.some((x) => x.id === f.id)).flatMap((f) => featWarnings(plan, lib, i, f).filter(story)))).map((w) => w.replace(/^Confira no livro: /, "")))];

/** O que ainda está sem pré-requisito no plano (vazio = tudo certo). */
export function problemsIn(plan, lib) {
	const out = [];
	plan.levels.forEach((l, i) => {
		if (l.class) out.push(...classWarnings(plan, lib, i, l.class).filter((w) => !story(w)));
		for (const n of levelNeeds(plan, lib, i)) if (n.kind === "feat") for (const o of needOptions(plan, lib, i, n)) if (o.picked) out.push(...featWarnings(plan, lib, i, { id: o.id, choice: o.choice || undefined }).filter((w) => !story(w)).map((w) => `${o.name}: ${w}`));
	});
	return [...new Set([...out, ...alignmentIssues(plan, lib)])];
}

/**
 * @param {object} base  tudo opcional: { level, profile, surprise, model, race, class, second: {id, at}, prestige: {id, at}, feats: [{id, at}], alignment, deity }  `at` = nível a partir do qual entra
 * @param {() => number} rnd
 * @returns {{plan: object, unmet: string[]}}  unmet = o que o mestre pediu e não coube; checks = exigências de história para a mesa confirmar
 */
export function generateNpc(lib, base = {}, rnd = Math.random) {
	const one = (l) => l[Math.floor(rnd() * l.length)], all = pools(lib), scores = (PROFILES[base.profile] ?? PROFILES.elite).scores;
	const spellOf = new Map((lib.spells ?? []).map((s) => [s.id, s])), featOf = new Map(lib.feats.map((f) => [f.id, f]));
	const heavy = (l, weigh) => { if (!l.length) return undefined; const w = l.map(weigh); let x = rnd() * w.reduce((a, b) => a + b, 0); return l[Math.max(0, w.findIndex((v) => (x -= v) < 0))]; };
	const level = Math.max(1, Math.min(MAX_LEVEL, Math.trunc(base.level) || 1 + Math.floor(rnd() * 10)));
	const goals = goalsFor(lib, base), aims = goals.feats.size + goals.skills.size + goals.features.size + Object.keys({ ...goals.casts, ...goals.classes }).length + goals.bab > 0;
	const rulesOf = (id) => alignmentRules(all.classes.find((c) => c.id === id)), model = modelById(base.model), fixed = [...goals.alignments, ...(model?.al ? [model.al] : []), ...(base.levels ?? []).flatMap((l) => rulesOf(l.class)), ...(base.second ? rulesOf(base.second.id) : [])];
	const suits = (c) => { const ok = allowed([...fixed, ...alignmentRules(c)]); return base.alignment ? ok.includes(base.alignment) : ok.length > 0; }, able = all.classes.filter(suits), open = able.length ? able : all.classes;
	const fitRaces = goals.races.length ? all.races.filter((x) => goals.races.every((l) => l.includes(x.id))) : [], fitClasses = aims ? bestClasses(open, goals) : open;
	let best = null;
	for (let t = 0; t < TRIES; t++) {
		const race = all.races.find((r) => r.id === base.race) ?? one(fitRaces.length ? fitRaces : all.races), main = lib.classes.find((c) => c.id === (base.levels?.[0]?.class ?? base.class)) ?? one(t && aims ? bestClasses(open, goals, new Set(), 1 + t * 4) : fitClasses);
		const spread = suggestAll({ ...newPlan({ race: { id: race.id, picks: [], choices: {} }, abilities: Object.fromEntries(KEYS.map((k, i) => [k, scores[i]])) }), levels: [{ class: main.id }] }, lib);
		let plan = { ...spread, abilities: base.abilities ?? spreadFor(main, rnd, scores, Object.entries(goals.abilities).sort((x, y) => y[1] - x[1])), alignment: base.alignment ?? one(allowed([...fixed, ...alignmentRules(main)])) ?? "tn", deity: base.deity ?? goals.deity, levels: [], ...(model ? { models: [raceModelId(model.id)] } : {}) };
		plan = setRace({ ...plan, race: { id: "", picks: [], choices: {} } }, { ...lib }, race.id);
		plan.race.choices = Object.fromEntries(race.traits.filter(raceChoice).map((x) => [x.id, one(raceChoice(x)).id]));
		if (base.raceSeed?.id === race.id) plan.race = { ...plan.race, picks: [...base.raceSeed.picks], choices: { ...plan.race.choices, ...base.raceSeed.choices } };
		for (const k of best4(plan.abilities)) if (plan.race.picks.length < (race.abilityChoice?.count ?? 0)) plan = toggleRacePick(plan, lib, k);
		const caster = Boolean(main.magic), known = (lib.spells ?? []).filter((x) => x.school && main.magic?.lists?.some((k) => x.lists?.[k] <= Math.max(1, Math.ceil(level / 2)))).map((x) => x.school);
		const schools = [...new Set(known)].filter((k) => known.filter((x) => x === k).length >= 4 + level);
		const theme = schools.length ? one(schools) : "", style = plan.abilities.dex > plan.abilities.str ? (rnd() < 0.7 ? "far" : "near") : "near";
		/** Perícia: as da classe primeiro, depois as de aventura; Ofício e saberes soltos, raramente. */
		const liked = new Set(suggestFor(main.id, lib)?.skills ?? []), skillWeight = (id) => (base.surprise ? 1 : liked.has(id) ? 12 : /^ofi/.test(id) ? 0.1 : /^con/.test(id) ? (caster ? 1 : 0.3) : ADVENTURE.includes(id) ? 2.5 : 0.8);
		/** Peso de cada opção: o que combina com o estilo e a escola do NPC sai mais; o resto ainda pode sair. */
		const lacking = () => { const have = new Set(planState(plan, lib).skills); return [...goals.skills].filter((k) => ![...have].some((x) => same(k, x))); };
		/** Talento perseguido que ainda falta (ou falta com a escolha certa): sem isso, Foco em Perícia comia todos os talentos. */
		const owed = () => { const have = planState(plan, lib).feats; return new Set([...goals.feats].filter((id) => { const mine = have.filter((f) => f.id === id), want = goals.choices[id]; return want ? want.some((c) => !mine.some((f) => f.choice && same(c, f.choice))) : !mine.length; })); };
		const weigh = (need, missing, debt) => (o) => {
			if (need.kind === "deity") return o.id === (base.deity || goals.deity) ? 1e6 : 1;
			if (debt.has(o.id) || (need.kind === "skill" && missing.some((k) => same(k, o.id)))) return 1e4;
			if (missing.length && featOf.get(o.id)?.choice === "untrained" && o.choices?.some((x) => missing.some((k) => same(k, x.id)))) return 1e3;
			if (base.surprise) return 1;
			if (need.kind === "spell") return spellOf.get(o.id)?.school === theme ? 12 : /curinga/i.test(o.name) ? 0.02 : 1;
			if (need.kind === "skill") return need.key === "skills" && need.missing === 1 && plan.levels.length === 1 ? 1 : skillWeight(o.id); // a última do 1º nível é solta, de propósito: o guarda que cozinha vira gancho
			const f = featOf.get(o.id); if (!f) return 1;
			const text = `${f.name} ${f.summary}`, far = FAR.test(text), near = NEAR.test(text);
			if (f.type === "magia") return caster ? 3 : 0.1;
			if (f.type === "combate") return (far !== near ? ((far ? "far" : "near") === style ? 4 : 0.1) : 1) * (caster && main.bab === "low" ? 0.3 : 1);
			return 0.6;
		};
		// O que a classe principal não dá (outra conjuração, habilidade ou níveis de outra classe) vem de uma segunda, só pelo tempo preciso
		const got = new Set(supplies(main, goals).map(([k]) => k)), helpers = aims && !base.second ? bestClasses(all.classes.filter((c) => c.id !== main.id && alignmentRules(c).every((q) => fitsAlignment(plan.alignment, q))), goals, got, 1 + t * 4) : [];
		const helper = helpers.length ? one(helpers) : null, span = helper ? Math.max(0, ...supplies(helper, goals).filter(([k]) => !got.has(k)).map(([, n]) => n)) : 0;
		const wish = (base.feats ?? []).map((f) => ({ ...f }));
		for (let i = 0; i < level; i++) {
			const p = base.prestige, gate = p && i > 0 && i + 1 >= (p.at ?? 1) ? prestigeOptions({ ...plan, levels: [...plan.levels, { class: main.id }] }, lib, i, p.id)[0] : null;
			const enter = gate && !(gate.cls.max && gate.had >= gate.cls.max) && (gate.had > 0 || gate.warnings.every(story));
			const next = enter ? p.id : base.second && i + 1 >= (base.second.at ?? 2) ? base.second.id : i >= 1 && i <= span ? helper.id : main.id;
			plan = { ...plan, levels: [...plan.levels, base.levels?.[i] ? structuredClone(base.levels[i]) : { class: next }] };
			const stuck = new Set();
			for (let guard = 0; guard < 60; guard++) {
				const need = levelNeeds(plan, lib, i).find((n) => n.missing > 0 && ["feat", "option", "spell", "skill", "deity"].includes(n.kind) && !stuck.has(n.key)); if (!need) break;
				const debt = goals.feats.size && need.kind === "feat" ? owed() : new Set();
				const free = needOptions(plan, lib, i, need).filter((o) => !o.blocked && !o.picked && !o.warnings.some((w) => !(debt.has(o.id) && story(w))) && !stuck.has(o.id) && !wish.some((w) => w.id === o.id && i + 1 < (w.at ?? 1))), want = wish.find((w) => !w.done && i + 1 >= (w.at ?? 1) && free.some((o) => o.id === w.id));
				const missing = goals.skills.size ? lacking() : [], easy = free.filter((o) => !o.choices?.length || debt.has(o.id) || (missing.length && featOf.get(o.id)?.choice === "untrained") || rnd() < 0.3), pick = want ? free.find((o) => o.id === want.id) : heavy(easy.length ? easy : free, weigh(need, missing, debt)); if (!pick) { stuck.add(need.key); continue; }
				let choice;
				if (pick.choices?.length) { // a escolha também tem requisito: Devoto só do deus que aceita a raça ou a classe
					const strict = featOf.get(pick.id)?.requires?.some((q) => q.same || q.worshipper || q.skill === "choice"), ok = (x) => !strict || !featWarnings(plan, lib, i, { id: pick.id, choice: x.id }).length;
					choice = ((featOf.get(pick.id)?.choice === "untrained" ? pick.choices.find((x) => missing.some((k) => same(k, x.id))) : null) ?? pick.choices.find((x) => (goals.choices[pick.id] ?? []).some((c) => same(c, x.id)) && ok(x)) ?? (featOf.get(pick.id)?.choice === "untrained" ? heavy(pick.choices, (x) => skillWeight(x.id)) : null) ?? pick.choices.toSorted(() => rnd() - 0.5).find(ok))?.id;
					if (!choice) { stuck.add(pick.id); continue; }
				}
				const after = need.kind === "deity" ? setDeity(plan, lib, pick.id) : togglePick(plan, lib, i, need.key, pick.id, choice); if (JSON.stringify(after.levels) === JSON.stringify(plan.levels)) { stuck.add(need.key); continue; }
				if (want) want.done = true; plan = after;
			}
			plan = suggestAll(plan, lib);
		}
		const clash = base.alignment ? alignmentIssues(plan, lib) : [], bad = problemsIn(plan, lib).filter((x) => !clash.includes(x)), unmet = [...wish.filter((w) => !w.done).map((w) => lib.feats.find((f) => f.id === w.id)?.name ?? w.id), ...(base.prestige && !plan.levels.some((l) => l.class === base.prestige.id) ? [lib.classes.find((c) => c.id === base.prestige.id)?.name ?? base.prestige.id] : [])];
		const score = bad.length * 100 + openNeeds(plan, lib).length * 10 + unmet.length;
		if (!best || score < best.score) best = { plan, model: model?.id ?? "", cr: model ? crUp(model, level, level) : level, unmet, checks: [...clash, ...checksIn(plan, lib), ...(noSpells(plan, lib) && plan.levels.some((l) => lib.classes.find((c) => c.id === l.class)?.magic) ? ["Este modelo não lança magias: o NPC fica sem magias e sem PM."] : [])], problems: bad, profile: PROFILES[base.profile] ? base.profile : "elite", style, score };
		if (!score) break;
	}
	const { score, ...out } = best;
	return out;
}
const best4 = (a) => KEYS.slice().sort((x, y) => a[y] - a[x]);
/** Valores elite na ordem que serve à classe: quem conjura põe o melhor na habilidade de conjuração. */
function spreadFor(cls, rnd, scores, wanted = []) {
	const key = cls.magic?.key, first = key ? [key, "con", "dex"] : (cls.bab === "high" ? ["str", "con", "dex"] : ["dex", "int", "con"]);
	const order = [...new Set([...(wanted.filter(([, min]) => min > 13).length > 1 ? [] : [first[0]]), ...wanted.map(([k]) => k), ...first, ...KEYS.toSorted(() => rnd() - 0.5)])];
	return Object.fromEntries(order.map((k, i) => [k, scores[i]]));
}

const SOFT = ["armaduraAcolchoada", "corseleteDeCouro", "gibaoDePeles"]; // druida não usa metal
/** Arma, armadura, escudo, munição e poções que a ficha sabe usar e o perfil paga. @returns {{cart: object, spent: number, coins: number}} coins = troco no bolso, pouco de propósito */
export function npcGear({ plan, profile, style }, lib, rnd = Math.random, { plain = false } = {}) {
	const one = (l) => l[Math.floor(rnd() * l.length)], level = plan.levels.length, catalog = shopCatalog(lib), state = planState(plan, lib), feats = new Set(state.feats.map((f) => f.id));
	const budget = startingMoney(lib, PROFILES[profile].wealth(level)), cart = {}; let left = budget;
	const priceOf = (id) => cartEntry(id, catalog, lib)?.price ?? Infinity;
	const buy = (id, n = 1) => { const p = priceOf(id) * n; if (p > left) return false; cart[id] = (cart[id] ?? 0) + n; left -= p; return true; };
	/** Melhor versão mágica dentro da parte do dinheiro; senão a comum. */
	const best = (kind, b, share) => { if (profile !== "comum" && !plain) for (let bonus = 5; bonus > 0; bonus--) { const id = forgedId({ kind, baseId: b.id, bonus }); if (priceOf(id) <= budget * share && buy(id)) return true; } return buy(`${kind}:${b.id}`); };
	const has = (id) => plan.levels.some((l) => l.class === id), crude = has("tribo-do-machado-de-pedra"); // sem metal (Manual do Combate, p. 15)
	const knows = (b) => (b.categoria === "ninja" && has("ninja")) || (crude && ["clava", "tacape"].includes(b.id)) || feats.has({ simples: "usar-armas-simples", marcial: "usar-armas-marciais" }[b.categoria]);
	const arms = lib.forge.armas.base.filter((b) => !b.monstruosa && knows(b) && b.dano && b.dano !== "0"), ammo = (b) => (/^(arco|hankyu)/i.test(b.nome) ? "item:flechas-20" : /^besta/i.test(b.nome) ? "item:virotes-10" : /^funda/i.test(b.nome) ? "item:balas-10" : "");
	const near = arms.filter((b) => b.corpoACorpo && !/Élfico/.test(b.nome)), far = arms.filter((b) => b.aDistancia && ammo(b)), pay = (l, part) => l.filter((b) => b.preco <= budget * part);
	const trained = [...feats].some((id) => id !== "usar-escudos" && /escudo|falange/.test(id)), shield = feats.has("usar-escudos") && (trained || (style !== "far" && rnd() < 0.5)); if (shield) style = "near"; // talento de escudo pede escudo
	const top = (l) => l.toSorted((a, b) => size(b) - size(a)).slice(0, 4);
	const hand = pay(near, 0.4).filter((b) => (shield ? b.tipo !== "duas_maos" : true)), main = style === "far" && pay(far, 0.5).length ? one(top(pay(far, 0.5))) : hand.length ? one(top(hand)) : null;
	if (main) best("arma", main, 0.35);
	if (main && ammo(main)) { buy(ammo(main)); const side = pay(near, 0.15).filter((b) => b.tipo === "leve"); if (side.length) buy(`arma:${one(side).id}`); }
	const wear = lib.forge.armaduras.base.filter((b) => !b.monstruosa && b.tipo === "armadura" && feats.has(["", "usar-armaduras-leves", "usar-armaduras-medias", "usar-armaduras-pesadas"][b.categoria]) && b.preco <= left * 0.6 && (style !== "far" || b.categoria === 1) && (!plan.levels.some((l) => l.class.startsWith("druida")) || SOFT.includes(b.id)));
	const suit = wear.toSorted((a, b) => b.ca - a.ca || a.preco - b.preco)[0]; if (suit) best("armadura", suit, 0.25);
	const guard = lib.forge.armaduras.base.find((b) => b.id === (state.bab >= 3 ? "escudoPesado" : "escudoLeve")); if (shield && main && !ammo(main) && guard) best("armadura", guard, 0.15);
	if (plain) buy("item:kit-de-aventureiro"); else if (profile !== "comum") { buy(level >= 6 ? "pocao:curar-ferimentos-moderados:2" : "pocao:curar-ferimentos-leves:1", profile === "chefe" ? 2 : 1); }
	const spent = Math.round((budget - left) * 100) / 100;
	return { cart, spent, coins: Math.floor(Math.min(left, level * (2 + rnd() * 8))) };
}
/** Dano médio do dado, para preferir arma que preste. */
const size = (b) => { const m = /(\d+)d(\d+)/.exec(b.dano) ?? [0, 0, 0]; return (m[1] * (Number(m[2]) + 1)) / 2; };

/** Itens do NPC com a armadura, o escudo e a arma principal vestidos; o resto fica na mochila. */
export function npcItems({ gear }, lib) {
	const worn = new Set(), items = cartItems(gear.cart, shopCatalog(lib), lib);
	for (const i of items) { const kind = i.type === "weapon" ? "weapon" : i.type === "equipment" ? (i.system.armor?.type === "shield" ? "shield" : "armor") : ""; if (kind && !worn.has(kind)) { worn.add(kind); i.system.equipped = true; } }
	return items;
}
/** Números da ficha já com o equipamento vestido. */
export function npcSheet(npc, lib) {
	const worn = npcItems(npc, lib).filter((i) => i.system.equipped), sheet = previewSheet(npc.plan, lib, worn), armor = worn.filter((i) => i.type === "equipment");
	const cap = Math.min(...armor.map((i) => i.system.armor?.dex ?? Infinity), Infinity);
	return { ...sheet, ac: sheet.ac + armor.reduce((t, i) => t + (Number(i.system.armor?.value) || 0), 0) - Math.max(0, sheet.state.mods.dex - cap) };
}

/** "Me surpreenda" na criação: mantém o que o jogador já escolheu e sorteia o resto. from: o estado da tela do assistente. */
export function surpriseMe(from, lib, rnd = Math.random) {
	const { plan } = from, n = generateNpc(lib, { level: plan.levels.length, profile: "elite", ...(plan.race.id ? { race: plan.race.id, raceSeed: plan.race } : {}), ...(from.abilitiesSet ? { abilities: plan.abilities } : {}), ...(from.classSet ? { levels: plan.levels } : {}), ...(plan.alignment !== "tn" ? { alignment: plan.alignment } : {}), ...(plan.deity ? { deity: plan.deity } : {}) }, rnd);
	return { plan: { ...plan, ...n.plan }, abilitiesSet: true, classSet: true, ...(from.abilitiesSet ? {} : { method: "points", pool: null, slots: null }), name: from.name.trim() || npcName(n.plan.race.id, rnd), cart: Object.keys(from.cart).length ? from.cart : npcGear(n, lib, rnd, { plain: true }).cart };
}
