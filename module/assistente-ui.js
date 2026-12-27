/**
 * Tela dos assistentes (criar personagem, subir de nível, completar escolhas). Só DOM: a ficha real e o preview usam a
 * mesma função. As regras ficam em module/assistente.js e module/plano-ficha.js.
 */
import { surpriseMe } from "./gerador.js";
import {
	ABILITIES, ELITE, POINT_BUDGET, dropLowest, getPicks, isWeakSet, needOptions, openNeeds, pointCost, previewSheet, racePicksMissing,
	setAbilities, setDeity, setLevelClass, setLevelCount, setPickChoice, setRace, suggestAll, summarize, togglePick, toggleRacePick,
} from "./assistente.js";
import { ABILITY_NAMES, SKILL_NAMES } from "./livros.js";
import { LANGUAGES, MAX_LEVEL, levelNeeds, newPlan, planState, prestigeOptions, raceChoice, withLevel } from "./plano-ficha.js";
import { ENERGY, needsEnergy, aprimBlock, armorCategoryKey, forgeItem, materialBlock, powerBlock } from "./forja.js";
import { cartEntry, cartTotal, forgedId, shopCatalog, startingMoney } from "./loja.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const signed = (n) => (n >= 0 ? `+${n}` : `−${-n}`);
const mod = (v) => Math.floor((v - 10) / 2);
const money = (v) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} TO`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const ABBR = { str: "FOR", dex: "DES", con: "CON", int: "INT", wis: "SAB", cha: "CAR" };
const ALIGNMENTS = [["lg", "Leal e Bondoso"], ["ng", "Neutro e Bondoso"], ["cg", "Caótico e Bondoso"], ["ln", "Leal e Neutro"], ["tn", "Neutro"], ["cn", "Caótico e Neutro"], ["le", "Leal e Maligno"], ["ne", "Neutro e Maligno"], ["ce", "Caótico e Maligno"]];
const LANG_NAMES = { common: "Valkar", abyssal: "Abissal", dwarvish: "Anão", aquan: "Aquan", auran: "Auran", celestial: "Celestial", draconic: "Dracônico", elvish: "Élfico", giant: "Gigante", goblin: "Goblin", gnoll: "Gnoll", halfling: "Halfling", ignan: "Ignan", infernal: "Infernal", orc: "Orc", primordial: "Primordial", sylvan: "Silvestre", taurico: "Táurico", terran: "Terran" };
const FEAT_TYPES = { combate: "Combate", pericia: "Perícia", magia: "Magia", destino: "Destino", concedido: "Concedido", tormenta: "Tormenta", racial: "Racial", moreau: "Moreau", regional: "Regional", ambiental: "Ambiental", desvantagem: "Desvantagem", epico: "Épico" };
const BAB_NAMES = { low: "ataque baixo", med: "ataque médio", high: "ataque alto" };
const METHODS = { points: "20 pontos", roll: "Rolar 4d6", elite: "Valores prontos", manual: "À mão" };

const STEPS = {
	create: [["abilities", "Habilidades"], ["race", "Raça"], ["class", "Nível e classe"], ["picks", "Escolhas"], ["identity", "Identidade"], ["shop", "Compras"], ["review", "Resumo"]],
	levelup: [["class", "Classe"], ["picks", "Escolhas"], ["review", "Resumo"]],
	complete: [["picks", "Escolhas"], ["review", "Resumo"]],
};

/** Aliado (companheiro, montaria) tem uma classe só: não há classe para escolher. */
const stepsOf = (mode, plan) => (plan?.ally ? STEPS[mode].filter(([id]) => id !== "class") : STEPS[mode]);

/** Estado inicial da tela. */
export function wizardState({ mode = "create", plan = null, lib, name = "" }) {
	if (mode === "create") {
		const base = setLevelCount(newPlan({ race: { id: "" }, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }), lib, 1);
		return { mode, step: "abilities", abilitiesSet: !!plan, classSet: !!plan, plan: plan ?? { ...base, levels: [{ class: lib.classes[0].id }] }, before: null, name, method: "points", pool: null, slots: null, money: null, cart: {}, need: null, onlyOk: true, onlyOkClass: true, featType: "", book: "Módulo Básico", shopGroup: "" };
	}
	// Sugere a última classe que ainda tem nível para dar
	const had = (id) => plan.levels.filter((l) => l.class === id).length;
	const goesOn = (id) => { const c = lib.classes.find((x) => x.id === id); return !!c && (!c.max || had(id) < c.max); };
	const next = mode === "levelup" ? withLevel(plan, { class: plan.levels.findLast((l) => goesOn(l.class))?.class ?? lib.classes[0].id }) : plan;
	return { mode, step: stepsOf(mode, next)[0][0], plan: next, before: plan, name, cart: {}, need: null, onlyOk: true, onlyOkClass: true, featType: "", book: "Módulo Básico" };
}

const newLevels = (ui) => (ui.mode === "levelup" ? [ui.plan.levels.length - 1] : ui.plan.levels.map((_, i) => i));
const wealthOf = (ui, lib) => ui.money ?? startingMoney(lib, ui.plan.levels.length);

/** Pendências por passo, para o menu e o botão final. */
export function stepIssues(ui, lib) {
	const out = { race: [], abilities: [], class: [], picks: [], identity: [], shop: [], review: [] };
	for (const c of lib.classes.filter((x) => x.prestige)) { const had = ui.plan.levels.filter((l) => l.class === c.id).length, max = Number(c.max) || 10; if (had > max) out.class.push(`${c.name} só vai até o ${max}º nível.`); }
	if (ui.mode === "create") {
		if (!ui.abilitiesSet) out.abilities.push(ui.method === "points" ? "Distribua os 20 pontos." : "Defina os valores.");
		if (!ui.classSet) out.class.push("Escolha a classe.");
		if (!ui.plan.race.id) out.race.push("Escolha a raça.");
		const left = racePicksMissing(ui.plan, lib);
		if (left) out.race.push(`Escolha ${plural(left, "habilidade", "habilidades")} para o bônus da raça.`);
		const cost = pointCost(ui.plan.abilities);
		if (ui.method === "points" && (cost === null || cost > POINT_BUDGET)) out.abilities.push(cost === null ? "Nos 20 pontos, os valores vão de 7 a 18." : `Passou ${plural(cost - POINT_BUDGET, "ponto", "pontos")}.`);
		if (ui.method === "roll" && !ui.pool) out.abilities.push("Role os dados.");
		if (!ui.name.trim()) out.identity.push("Dê um nome ao personagem.");
		if (cartTotal(ui.cart, catalogOf(lib), wealthOf(ui, lib), lib).over) out.shop.push("As compras passaram do dinheiro.");
	}
	if (!left0(ui, lib)) out.picks = openNeeds(ui.plan, lib).filter((n) => newLevels(ui).includes(n.index)).map((n) => `${n.index + 1}º nível: ${needLabel(n, lib)}`);
	return out;
}
/** Falta alguma base (habilidades, raça ou classe)? Sem elas não há o que calcular. */
const left0 = (ui, lib) => ui.mode === "create" && (!ui.abilitiesSet || !ui.classSet || !ui.plan.race.id || racePicksMissing(ui.plan, lib) > 0);
const CATALOGS = new WeakMap();
const catalogOf = (lib) => { if (!CATALOGS.has(lib)) CATALOGS.set(lib, shopCatalog(lib)); return CATALOGS.get(lib); };

/** Nome da pendência para o jogador. */
export function needLabel(n, lib) {
	const many = n.count > 1;
	if (n.key === "ability") return "+1 em uma habilidade";
	if (n.key === "feats") return "Talento do nível";
	if (n.key === "race-feats:desvantagem") return "Desvantagens (se quiser)";
	if (n.key === "race-feats:troca") return many ? `${n.count} talentos pelas desvantagens` : "Talento pela desvantagem";
	if (n.key.startsWith("race-feats")) return many ? `${n.count} talentos da raça` : "Talento da raça";
	if (n.key === "race-skills") return many ? `${n.count} perícias da raça` : "Perícia da raça";
	if (n.key === "skills") return many ? `${n.count} perícias da classe` : "Perícia da classe";
	if (n.key === "multiclass") return "Perícia ou talento da classe nova";
	if (n.key === "spells") return many ? `${n.count} magias` : "Magia";
	if (n.kind === "advance") return `Qual classe ${n.magic === "qualquer" ? "ganha" : `${n.magic} ganha`} +1 em magia?`;
	if (n.classId) { const name = lib.classes.find((c) => c.id === n.classId)?.name ?? n.classId; return many ? `${n.count} magias de ${name}` : `Magia de ${name}`; }
	if (n.key === "cantrips") return `${n.count} magias de nível 0`;
	if (n.kind === "feat-choice") return `${n.source.name}: qual?`;
	const name = `${n.source?.name ?? ""}${n.at ? `, do ${n.at}º nível` : ""}`;
	if (n.kind === "deity") return "Divindade";
	if (n.kind === "boost") return `${name}: aumentar qual?`;
	const what = { feat: "talento", spell: "magias", skill: "perícias", language: "idiomas", ability: "habilidade" }[n.kind];
	return what && !norm(name).includes(norm(what)) ? `${name} (${many ? `${n.count} ` : ""}${what})` : `${name}${many ? ` (${n.count})` : ""}`;
}

/* -------------------------------------------- */
/*  Pedaços de tela                             */
/* -------------------------------------------- */

const btn = (action, label, { data = {}, cls = "", disabled = false, title = "", icon = "" } = {}) => `<button type="button" class="trpg-wz-btn ${cls}" data-wz="${action}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("")}${disabled ? " disabled" : ""}${title ? ` title="${esc(title)}"` : ""}>${icon ? `<i class="fas ${icon}" aria-hidden="true"></i> ` : ""}${label}</button>`;
const heading = (title, text = "") => `<header class="trpg-wz-head"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ""}</header>`;
const search = (placeholder) => `<div class="trpg-wz-search"><i class="fas fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-wz-filter data-keep="filter" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" /></div>`;

/** Cartão marcável: nome, detalhe à direita, texto e avisos. */
function option(o, action, { meta = "", many = false, extra = "", data = {} } = {}) {
	const off = o.blocked && !o.picked;
	return `<li class="trpg-wz-opt${o.picked ? " is-on" : ""}${off ? " is-off" : ""}" data-text="${esc(norm(`${o.name} ${o.summary} ${meta}`))}">
		<button type="button" data-wz="${action}" data-id="${esc(o.id)}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("")} aria-pressed="${!!o.picked}"${off ? " disabled" : ""}>
			<i class="trpg-wz-mark ${many ? "fas fa-check" : "is-round fas fa-circle"}" aria-hidden="true"></i>
			<span class="trpg-wz-opt-main"><span class="trpg-wz-opt-top"><strong>${esc(o.name)}</strong>${meta ? `<small>${esc(meta)}</small>` : ""}</span>
			${o.summary ? `<span class="trpg-wz-opt-text">${esc(o.summary)}</span>` : ""}
			${off ? `<span class="trpg-wz-why"><i class="fas fa-lock" aria-hidden="true"></i> ${esc(o.blocked)}</span>` : o.warnings?.length ? `<span class="trpg-wz-why is-warn"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> Falta: ${esc(o.warnings.join(", "))}</span>` : ""}</span>
		</button>${extra}</li>`;
}

const longList = (l) => l.length > 14;
/* ---- Raça ---- */
function raceStep(ui, lib) {
	const race = lib.races.find((r) => r.id === ui.plan.race.id);
	const bonus = (r) => [...Object.entries(r.abilities).map(([k, v]) => `${ABBR[k]} ${signed(v)}`), ...(r.abilityChoice ? [`${signed(r.abilityChoice.value)} em ${["", "uma", "duas", "três"][r.abilityChoice.count] ?? r.abilityChoice.count} à escolha`] : [])].join(", ");
	const cards = lib.races.filter((r) => !r.ally && ((!r.hidden && !lib.off?.has(r.book)) || r.id === ui.plan.race.id)).map((r) => `<button type="button" class="trpg-wz-card${r.id === ui.plan.race.id ? " is-on" : ""}" data-wz="race" data-id="${esc(r.id)}" aria-pressed="${r.id === ui.plan.race.id}"><strong>${esc(r.name)}</strong><small>${esc(bonus(r))}</small></button>`).join("");
	let detail = `<p class="trpg-wz-empty">Escolha uma raça para ver o que ela dá.</p>`;
	if (race) {
		const rule = race.abilityChoice;
		detail = `<section class="trpg-wz-detail"><h3>${esc(race.name)}</h3><p class="trpg-wz-facts">${esc([bonus(race), { sm: "Tamanho Pequeno", med: "Tamanho Médio", lg: "Tamanho Grande" }[race.size], `Deslocamento ${String(race.speed).replace(".", ",")}m`, `${esc(race.bookName ?? "Módulo Básico")}, p. ${race.page}`].filter(Boolean).join(" · "))}</p>
			${rule ? `<fieldset class="trpg-wz-group"><legend>Bônus de ${signed(rule.value)}: escolha ${rule.count} <span>${ui.plan.race.picks.length}/${rule.count}</span></legend><div class="trpg-wz-chips">${ABILITIES.map((k) => `<button type="button" class="trpg-wz-chip${ui.plan.race.picks.includes(k) ? " is-on" : ""}" data-wz="racepick" data-id="${k}" aria-pressed="${ui.plan.race.picks.includes(k)}"${rule.except?.includes(k) ? " disabled" : ""}>${ABILITY_NAMES[k]}</button>`).join("")}</div></fieldset>` : ""}
			<dl class="trpg-wz-traits">${race.traits.map((t) => `<div><dt>${esc(t.name)}</dt><dd>${esc(t.summary)}${raceChoice(t) ? ` <em>Você escolhe no passo Escolhas.</em>` : ""}</dd></div>`).join("")}</dl>${race.note ? `<p class="trpg-wz-hint">${esc(race.note)}</p>` : ""}</section>`;
	}
	return `${heading("Raça", "Define bônus, tamanho e habilidades de nascença.")}${race && longList(lib.races.filter((r) => !r.ally)) ? `${detail}<div class="trpg-wz-cards">${cards}</div>` : `<div class="trpg-wz-cards">${cards}</div>${detail}`}`; // lista longa: a escolhida aparece no alto
}

/* ---- Habilidades ---- */
function abilityStep(ui, lib) {
	const base = ui.plan.abilities;
	const final = planState({ ...ui.plan, levels: [] }, lib).abilities;
	const cost = pointCost(base);
	const seg = Object.entries(METHODS).map(([id, name]) => `<button type="button" class="trpg-seg-btn${ui.method === id ? " active" : ""}" data-wz="method" data-id="${id}" aria-pressed="${ui.method === id}">${name}</button>`).join("");
	const input = (k) => {
		if (ui.method === "points") return `<div class="trpg-wz-stepper">${btn("point", "−", { data: { id: k, by: -1 }, disabled: base[k] <= 7, title: `Diminuir ${ABILITY_NAMES[k]}` })}<output>${base[k]}</output>${btn("point", "+", { data: { id: k, by: 1 }, disabled: base[k] >= 18, title: `Aumentar ${ABILITY_NAMES[k]}` })}</div>`;
		if (ui.method === "manual") return `<input type="number" min="1" max="30" value="${base[k]}" data-wz-ability="${k}" data-keep="ab-${k}" aria-label="${ABILITY_NAMES[k]}" />`;
		return ui.pool ? `<select data-wz-slot="${k}" data-keep="slot-${k}" aria-label="${ABILITY_NAMES[k]}">${ui.pool.map((v, i) => `<option value="${i}"${ui.slots[k] === i ? " selected" : ""}>${v}</option>`).join("")}</select>` : "—";
	};
	const info = {
		points: `<p class="trpg-wz-budget${cost === null || cost > POINT_BUDGET ? " is-over" : ""}">Pontos: <strong>${cost ?? "?"}</strong> de ${POINT_BUDGET}${cost !== null && cost < POINT_BUDGET ? ` <small>sobram ${POINT_BUDGET - cost}</small>` : ""}</p>`,
		roll: `<p class="trpg-wz-budget">${btn("roll", ui.pool ? "Rolar de novo" : "Rolar 4d6", { cls: ui.pool ? "" : "is-main", icon: "fa-dice" })} ${ui.rolls ? `<small>${ui.rolls.map((r) => `[${r.join(" ")}] = ${dropLowest(r)}`).join(" · ")}</small>` : "<small>Seis vezes, tirando o menor dado de cada.</small>"}</p>${ui.pool && isWeakSet(ui.pool) ? `<p class="trpg-wz-hint">Conjunto fraco: o livro deixa rolar tudo de novo.</p>` : ""}`,
		elite: `<p class="trpg-wz-budget"><small>Distribua ${ELITE.join(", ")}.</small></p>`,
		manual: `<p class="trpg-wz-budget"><small>Digite os valores combinados com o mestre, sem a raça.</small></p>`,
	}[ui.method];
	return `${heading("Habilidades", ui.pool ? "A raça soma os bônus dela depois. Ao escolher um valor já usado, os dois trocam de lugar." : "A raça soma os bônus dela depois.")}
		<div class="trpg-segmented trpg-wz-seg" role="group" aria-label="Como definir os valores">${seg}</div>${info}
		<table class="trpg-wz-table"><thead><tr><th>Habilidade</th><th>Valor</th>${ui.plan.race.id ? "<th>Raça</th><th>Total</th>" : ""}<th>Mod.</th></tr></thead><tbody>
		${ABILITIES.map((k) => `<tr><th scope="row">${ABILITY_NAMES[k]}</th><td>${input(k)}</td>${ui.plan.race.id ? `<td>${final[k] - base[k] ? signed(final[k] - base[k]) : "—"}</td><td><strong>${final[k]}</strong></td>` : ""}<td>${signed(mod(final[k]))}</td></tr>`).join("")}</tbody></table>`;
}

/* ---- Classe ---- */
function classStep(ui, lib) {
	const single = ui.mode === "levelup";
	const index = single ? ui.plan.levels.length - 1 : 0;
	const current = ui.plan.levels[index].class;
	const originOf = (c) => lib.classes.find((x) => x.id === c.variantOf)?.name ?? "";
	const facts = (c) => [c.variantOf ? originOf(c) : "", `${c.hp[0]} PV`, BAB_NAMES[c.bab], c.magic ? `magia ${c.magic.lists.join(" e ")}` : ""].filter(Boolean).join(" · ");
	const have = ui.before ? planState(ui.before, lib).classes : {};
	const card = (target) => (c) => `<button type="button" class="trpg-wz-card${target === c.id ? " is-on" : ""}" data-wz="class" data-id="${esc(c.id)}" aria-pressed="${target === c.id}"><strong>${esc(c.name)}${have[c.id] ? ` <em>${have[c.id]}º → ${have[c.id] + 1}º</em>` : ""}</strong><small>${esc(facts(c))}</small></button>`;
	const basic = lib.classes.filter((c) => !c.prestige && !c.variantOf && !c.ally && ((!c.hidden && !lib.off?.has(c.book)) || have[c.id]));
	const variants = lib.classes.filter((c) => c.variantOf && ((!c.hidden && !lib.off?.has(c.book)) || have[c.id])).sort((a, b) => originOf(a).localeCompare(originOf(b), "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));
	const prestige = single ? prestigeOptions(ui.plan, lib, index) : []; // na criação, prestígio entra por "Misturar classes"
	const kindOf = (id) => { const c = lib.classes.find((x) => x.id === id); return c?.prestige ? "prestige" : c?.variantOf ? "variant" : "basic"; };
	const tabs = [["basic", "Classes", ""], ...(variants.length ? [["variant", "Variantes", variants.length]] : []), ...(prestige.length ? [["prestige", "Prestígio", plural(prestige.filter((o) => o.open).length, "liberada", "liberadas")]] : [])];
	const chosen = ui.classTab ?? kindOf(current);
	const tab = tabs.some(([id]) => id === chosen) ? chosen : "basic";
	const seg = tabs.length > 1 ? `<div class="trpg-segmented trpg-wz-seg" role="group" aria-label="Tipo de classe">${tabs.map(([id, name, n]) => `<button type="button" class="trpg-seg-btn${tab === id ? " active" : ""}" data-wz="classtab" data-id="${id}" aria-pressed="${tab === id}">${name}${n ? ` <small>${n}</small>` : ""}</button>`).join("")}</div>` : "";
	const cards = (target, last = "") => `${seg}${tab === "prestige" ? "" : `<div class="trpg-wz-cards">${(tab === "variant" ? variants : basic).map(card(target)).join("")}${tab === "basic" ? last : ""}</div>`}`;
	const blank = `<button type="button" class="trpg-wz-card is-blank${current === null ? " is-on" : ""}" data-wz="class" data-id="" aria-pressed="${current === null}"><strong>Nível em branco</strong><small>ND +1: conta no nível, sem PV, PM nem habilidades</small></button>`;
	if (single) return `${heading(`${index + 1}º nível`, "Continue na mesma classe ou comece outra.")}${cards(current, blank)}${tab === "prestige" && kindOf(current) !== "prestige" ? "" : classDetail(ui, lib, index)}${tab === "prestige" ? prestigeList(ui, prestige, index) : ""}`;
	const n = ui.plan.levels.length;
	const mixed = new Set(ui.plan.levels.map((l) => l.class)).size > 1;
	const classOption = (l) => (c) => `<option value="${c.id}"${l.class === c.id ? " selected" : ""}>${esc(c.name)}</option>`;
	const missing = (i, id) => { const w = id && lib.classes.find((c) => c.id === id)?.prestige ? prestigeOptions(ui.plan, lib, i, id)[0].warnings : []; return w.length ? `<p class="trpg-wz-why is-warn"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> Falta: ${esc(w.join(", "))}</p>` : ""; };
	const rows = n > 1 && ui.classSet ? `<details class="trpg-wz-levels" data-keep-open="levels"${ui.open?.levels ?? mixed ? " open" : ""}><summary>Misturar classes <small>nível por nível</small></summary><ol>${ui.plan.levels.map((l, i) => `<li><label><span>${i + 1}º</span><select data-wz-class="${i}" data-keep="class-${i}">${[...basic, ...variants].map(classOption(l)).join("")}<option value=""${l.class === null ? " selected" : ""}>Em branco (ND +1)</option>${lib.classes.some((c) => c.prestige) ? `<optgroup label="Prestígio">${lib.classes.filter((c) => c.prestige && ((!c.hidden && !lib.off?.has(c.book)) || c.id === l.class)).map(classOption(l)).join("")}</optgroup>` : ""}</select></label>${missing(i, l.class)}</li>`).join("")}</ol></details>` : "";
	return `${heading("Nível e classe", "Peça ao mestre o nível inicial da campanha.")}
		<div class="trpg-wz-stepper is-level"><span>Nível inicial</span>${btn("count", "−", { data: { by: -1 }, disabled: n <= 1, title: "Diminuir nível" })}<output>${n}</output>${btn("count", "+", { data: { by: 1 }, disabled: n >= MAX_LEVEL, title: "Aumentar nível" })}</div>
		${ui.classSet && tab === "variant" ? classDetail(ui, lib, index) : ""}${cards(mixed || !ui.classSet ? undefined : current)}${rows}${ui.classSet && tab !== "variant" ? classDetail(ui, lib, index) : ""}`;
}
const ADVANCE = { arcana: "magia arcana", divina: "magia divina", qualquer: "magia" };
/** "10 níveis · ataque médio · soma em magia arcana" */
const prestigeFacts = (c) => [`${c.max ?? 10} níveis`, `${c.hp[1]} PV por nível`, BAB_NAMES[c.bab], c.advances?.magic ? `soma em ${[c.advances.magic].flat().map((m) => ADVANCE[m]).join(" e ")}` : ""].filter(Boolean).join(" · ");
/** Classes de prestígio: em linhas, porque cada uma mostra o que falta. */
function prestigeList(ui, options, index) {
	const all = options.toSorted((a, b) => (b.had > 0) - (a.had > 0) || a.cls.name.localeCompare(b.cls.name, "pt-BR"));
	const current = ui.plan.levels[index].class;
	const hidden = all.filter((o) => !o.open && o.cls.id !== current).length;
	const shown = ui.onlyOkClass && hidden ? all.filter((o) => o.open || o.cls.id === current) : all;
	return `<section class="trpg-wz-prestige">
		${all.length > 8 ? `<div class="trpg-wz-tools">${search("Buscar classe de prestígio")}</div>` : ""}
		${hidden ? `<label class="trpg-wz-check"><input type="checkbox" data-wz-onlyokclass${ui.onlyOkClass ? " checked" : ""} /> <span>Esconder as que ainda não posso pegar (${hidden})</span></label>` : ""}
		${shown.length ? `<ul class="trpg-wz-opts">${shown.map((o) => option({ id: o.cls.id, name: `${o.cls.name}${o.had ? ` ${o.had}º → ${o.had + 1}º` : ""}`, summary: o.cls.summary ?? "", warnings: o.warnings, picked: o.cls.id === current }, "class", { meta: prestigeFacts(o.cls) })).join("")}</ul><p class="trpg-wz-empty" data-wz-none hidden>Nada encontrado.</p>` : `<p class="trpg-wz-empty">Nenhuma ainda. Desmarque a caixa para ver o que falta em cada uma.</p>`}</section>`;
}
function classDetail(ui, lib, index) {
	const cls = lib.classes.find((c) => c.id === ui.plan.levels[index].class);
	if (!cls) return `<section class="trpg-wz-detail"><h3>Nível em branco</h3><p>Regra da casa para personagens com ND +1. Conta para ½ nível, perícias, talento (ímpar) e habilidade (par).</p></section>`;
	if (cls.prestige) {
		const { rules, had } = prestigeOptions(ui.plan, lib, index, cls.id)[0];
		const when = (f) => [f.at].flat()[0];
		return `<section class="trpg-wz-detail"><h3>${esc(cls.name)}</h3>${cls.summary ? `<p>${esc(cls.summary)}</p>` : ""}<dl class="trpg-wz-traits">
			<div><dt>Níveis</dt><dd>${esc(prestigeFacts(cls))}</dd></div>
			${rules.length && !had ? `<div><dt>Pré-requisitos</dt><dd><ul class="trpg-wz-rules">${rules.map((r) => `<li class="${r.ok ? "is-ok" : ""}"><i class="fas ${r.ok ? "fa-check" : r.requirement.story ? "fa-comments" : "fa-xmark"}" aria-hidden="true"></i> ${esc(r.text)}</li>`).join("")}</ul></dd></div>` : ""}
			${cls.features.length ? `<div><dt>Habilidades</dt><dd>${esc(cls.features.toSorted((a, b) => when(a) - when(b)).map((f) => `${when(f)}º ${f.name}`).join(", "))}</dd></div>` : ""}</dl></section>`;
	}
	const skills = cls.skills.list.map((id) => SKILL_NAMES[id]).join(", ");
	return `<section class="trpg-wz-detail"><h3>${esc(cls.name)}</h3><dl class="trpg-wz-traits">
		<div><dt>Pontos de vida</dt><dd>${cls.hp[0]} no 1º nível e ${cls.hp[1]} por nível, mais Constituição</dd></div>
		${cls.magic ? `<div><dt>Magias</dt><dd>${esc(cls.magic.lists.join(" e "))}, por ${ABILITY_NAMES[cls.magic.key]}, ${cls.magic.mode === "prepared" ? "preparadas" : "lançadas na hora"}</dd></div>` : ""}
		<div><dt>Perícias</dt><dd>${cls.skills.count} + Inteligência, entre ${esc(skills)}</dd></div>
		<div><dt>Já vem com</dt><dd>${esc(cls.feats.map((f) => f.name ?? f).join(", "))}</dd></div></dl></section>`;
}

/* ---- Escolhas ---- */
function allNeeds(ui, lib) {
	return newLevels(ui).map((index) => ({ index, needs: levelNeeds(ui.plan, lib, index) }));
}
function currentNeed(ui, lib) {
	const all = allNeeds(ui, lib).flatMap((g) => g.needs.map((n) => ({ ...n, index: g.index })));
	return all.find((n) => ui.need && n.index === ui.need.index && n.key === ui.need.key) ?? all.find((n) => n.missing) ?? all[0] ?? null;
}
const pickName = (p, n, lib) => {
	const id = p?.id ?? p;
	const f = lib.feats.find((x) => x.id === id);
	if (f && n.kind !== "deity") return `${f.name}${p.choice ? ` (${SKILL_NAMES[p.choice] ?? lib.deities.find((d) => d.id === p.choice)?.name ?? lib.spells?.find((s) => s.id === p.choice)?.name ?? f.options?.find((o) => o.id === p.choice)?.name ?? p.choice})` : ""}`;
	if (n.kind === "advance") return lib.classes.find((c) => c.id === id)?.name ?? id;
	return SKILL_NAMES[id] ?? ABILITY_NAMES[id] ?? n.source?.choice?.options.find((o) => o.id === id)?.name ?? n.options?.find((o) => o.id === id)?.name ?? lib.deities.find((d) => d.id === id)?.name ?? LANG_NAMES[id] ?? lib.spells?.find((s) => s.id === id)?.name ?? id;
};
function picksStep(ui, lib) {
	if (left0(ui, lib)) return `${heading("Escolhas")}<p class="trpg-wz-empty">Termine habilidades, raça e classe primeiro.</p>`;
	const now = currentNeed(ui, lib);
	if (!now) return `${heading("Escolhas")}<p class="trpg-wz-empty">Este nível não pede nenhuma escolha.</p>`;
	const groups = allNeeds(ui, lib).filter((g) => g.needs.length).map(({ index, needs }) => {
		const cls = lib.classes.find((c) => c.id === ui.plan.levels[index].class);
		return `<li><h4>${index + 1}º nível <small>${esc(cls?.name ?? "Em branco")}</small></h4><ul>${needs.map((n) => {
			const names = getPicks(ui.plan, index, n.key).map((p) => pickName(p, n, lib)).join(", ");
			const on = now.index === index && now.key === n.key;
			return `<li><button type="button" class="trpg-wz-need${on ? " is-on" : ""}${n.missing ? " is-open" : ""}" data-wz="need" data-index="${index}" data-key="${esc(n.key)}"${on ? ' aria-current="true"' : ""}><i class="fas ${n.missing ? "fa-circle-exclamation" : "fa-circle-check"}" aria-hidden="true"></i><span><strong>${esc(needLabel(n, lib))}</strong><small>${esc(names || "Falta escolher")}</small></span></button></li>`;
		}).join("")}</ul></li>`;
	}).join("");
	return `<div class="trpg-wz-split"><nav class="trpg-wz-needs" data-scroll="needs" aria-label="Escolhas por nível"><ol>${groups}</ol></nav><div class="trpg-wz-picker" data-scroll="picker">${picker(ui, lib, now)}</div></div>`;
}
function picker(ui, lib, n) {
	const picks = getPicks(ui.plan, n.index, n.key);
	let options = needOptions(ui.plan, lib, n.index, n);
	const every = options;
	const isFeat = n.kind === "feat";
	const total = options.length;
	const books = n.kind === "spell" || isFeat ? [...new Set(options.map((o) => o.book))].sort((a, b) => (b === "Módulo Básico") - (a === "Módulo Básico") || a.localeCompare(b, "pt-BR")) : [];
	if (books.length > 1 && ui.book) options = options.filter((o) => o.picked || o.own || o.book === ui.book);
	if (options.some((o) => o.own)) options = options.toSorted((a, b) => Boolean(b.own) - Boolean(a.own)); // habilidades do especialista primeiro, seja qual for o livro
	if (isFeat && ui.featType) options = options.filter((o) => o.picked || o.type === ui.featType);
	const early = options.filter((o) => o.firstLevel).length;
	if (n.index === 0 && ui.onlyFirst && early) options = options.filter((o) => o.picked || o.firstLevel);
	const hidden = options.filter((o) => !o.picked && (o.blocked || o.warnings.length)).length;
	const canHide = ["feat", "option", "skill"].includes(n.kind) && hidden > 0;
	if (canHide && ui.onlyOk) options = options.filter((o) => o.picked || (!o.blocked && !o.warnings.length));
	options = [...options.filter((o) => o.picked), ...options.filter((o) => !o.picked)];
	const types = isFeat && !(n.types?.length === 1) ? [...new Set(n.types ?? every.map((o) => o.type).filter((t) => FEAT_TYPES[t]))] : [];
	const meta = (o) => (o.circle !== undefined ? `${o.circle === 0 ? "Nível 0" : `${o.circle}º círculo`}${o.school ? ` · ${o.school}` : ""}` : o.own ? "Especialista" : o.type ? `${o.firstLevel ? "Apenas no 1º nível · " : ""}${FEAT_TYPES[o.type] ?? o.type}` : o.group ?? "");
	const row = (o) => {
		const at = picks.findIndex((p) => (p?.id ?? p) === o.id);
		const extra = o.picked && o.choices ? `<label class="trpg-wz-choice"><span>Qual?</span><select data-wz-choice="${at}" data-keep="choice-${at}"><option value="">— escolha —</option>${o.choices.map((c) => `<option value="${esc(c.id)}"${c.id === o.choice ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>` : "";
		return option({ ...o, name: n.kind === "language" ? LANG_NAMES[o.id] ?? o.name : o.name }, "pick", { meta: meta(o), many: n.count > 1, extra });
	};
	return `<header class="trpg-wz-head"><h2>${esc(needLabel(n, lib))}</h2><p>${esc(n.source?.summary ?? hint(n))} <strong class="trpg-wz-count${n.missing ? "" : " is-done"}">${picks.length} de ${n.count}</strong></p></header>
		${total > 8 ? `<div class="trpg-wz-tools">${search("Buscar pelo nome ou pelo texto")}${types.length ? `<select data-wz-feattype aria-label="Tipo de talento"><option value="">Todos os tipos</option>${types.map((t) => `<option value="${t}"${ui.featType === t ? " selected" : ""}>${FEAT_TYPES[t]}</option>`).join("")}</select>` : ""}${books.length > 1 ? `<select data-wz-book aria-label="Livro"><option value="">Todos os livros</option>${books.map((b) => `<option${ui.book === b ? " selected" : ""}>${esc(b)}</option>`).join("")}</select>` : ""}</div>` : ""}
		${canHide ? `<label class="trpg-wz-check"><input type="checkbox" data-wz-onlyok${ui.onlyOk ? " checked" : ""} /> <span>Esconder o que ainda não posso pegar (${hidden})</span></label>` : ""}
		${n.index === 0 && early ? `<label class="trpg-wz-check"><input type="checkbox" data-wz-onlyfirst${ui.onlyFirst ? " checked" : ""} /> <span>Talentos disponíveis apenas no 1º nível (${early})</span></label>` : ""}
		<ul class="trpg-wz-opts${["skill", "language", "feat-choice"].includes(n.kind) ? " is-compact" : ""}">${options.map(row).join("")}</ul><p class="trpg-wz-empty" data-wz-none hidden>Nada encontrado.</p>`;
}
const hint = (n) => ({ ability: "Todo nível par aumenta uma habilidade.", feats: "Todo nível ímpar dá um talento.", "race-feats:desvantagem": "Cada uma piora algo no personagem e dá um talento a mais.", skills: "Treinada: nível + 3. As outras usam metade do nível.", "race-skills": "Qualquer perícia.", multiclass: "Ao entrar em outra classe, você ganha uma perícia ou um talento dela.", spells: "Magias que você passa a conhecer.", cantrips: "Lançadas à vontade, sem gastar PM.", advance: "A classe de prestígio aumenta a magia de uma classe que você já tem. Vale para todos os níveis dela." })[n.kind === "advance" ? "advance" : n.classId ? "spells" : n.key] ?? "";

/* ---- Identidade ---- */
function identityStep(ui, lib) {
	const s = planState(ui.plan, lib);
	const god = lib.deities.find((d) => d.id === s.deity);
	const race = lib.races.find((r) => r.id === ui.plan.race.id);
	const free = Math.max(0, s.mods.int);
	const chosen = ui.plan.languages ?? [];
	const own = ["common", race?.language].filter(Boolean);
	return `${heading("Identidade")}<div class="trpg-wz-form">
		<label class="trpg-forge-field"><span>Nome</span><input type="text" value="${esc(ui.name)}" data-wz-name data-keep="name" placeholder="Nome do personagem" /></label>
		<label class="trpg-forge-field"><span>Tendência</span><select data-wz-alignment>${ALIGNMENTS.map(([id, name]) => `<option value="${id}"${ui.plan.alignment === id ? " selected" : ""}>${name}</option>`).join("")}</select></label>
		<label class="trpg-forge-field"><span>Divindade</span><select data-wz-deity><option value="">Nenhuma</option>${lib.deities.map((d) => `<option value="${d.id}"${s.deity === d.id ? " selected" : ""}>${esc(d.name)} — ${esc(d.title)}</option>`).join("")}</select></label></div>
		${god ? `<section class="trpg-wz-detail"><h3>${esc(god.name)}</h3><p>${esc(god.title)}. Símbolo: ${esc(god.symbol)}. Arma: ${esc(god.weapon ?? "nenhuma")}. Poderes dos devotos: ${esc(god.powers.map((id) => lib.feats.find((f) => f.id === id)?.name ?? id).join(", "))}.</p></section>` : ""}
		<fieldset class="trpg-wz-group"><legend>Idiomas: ${plural(free, "extra", "extras")} pela Inteligência <span>${chosen.length}/${free}</span></legend><div class="trpg-wz-chips">${LANGUAGES.map((id) => { const fixed = own.includes(id); const on = fixed || chosen.includes(id); return `<button type="button" class="trpg-wz-chip${on ? " is-on" : ""}" data-wz="language" data-id="${id}" aria-pressed="${on}"${fixed || (!on && chosen.length >= free) ? " disabled" : ""}>${LANG_NAMES[id]}</button>`; }).join("")}</div></fieldset>`;
}

/* ---- Compras ---- */
/** Forja dentro da loja: obra-prima, material, bônus e poderes mágicos de uma arma, armadura ou escudo. */
function forgePanel(ui, lib) {
	const f = ui.forge;
	const T = f.kind === "arma" ? lib.forge.armas : lib.forge.armaduras;
	const base = T.base.find((b) => b.id === f.baseId);
	const r = forgeItem(lib.forge, f);
	const cat = f.kind === "armadura" ? armorCategoryKey(base) : null;
	const left = cartTotal(ui.cart, catalogOf(lib), wealthOf(ui, lib), lib).left;
	const entry = cartEntry(forgedId(f), catalogOf(lib), lib);
	const chips = (list, key, why, price) => list.map((x) => { const on = f[key].includes(x.id); const no = why(x); return no && !on ? "" : `<button type="button" class="trpg-wz-chip${on ? " is-on" : ""}" data-wz="forge" data-key="${key}" data-id="${x.id}" aria-pressed="${on}" title="${esc(x.descricao)}">${esc(x.nome)} <small>${price(x)}</small></button>`; }).join("");
	const chosen = [T.materiais.find((m) => m.id === f.materialId), ...T.aprimoramentos.filter((a) => f.aprimoramentos.includes(a.id)), ...T.poderes.filter((p) => f.poderes.includes(p.id))].filter(Boolean);
	return `${heading(`Forjar: ${base.nome}`, "Mesmas regras e preços da Forja da ficha. Item mágico já é sempre obra-prima.")}
		<div class="trpg-wz-forge">
		${base.obraPrima ? "" : `<fieldset class="trpg-wz-group"><legend>Aprimoramentos</legend><div class="trpg-wz-chips">${chips(T.aprimoramentos, "aprimoramentos", (a) => aprimBlock(base, a, f.kind), (a) => money(a.preco)) || "<span>Este item não aceita aprimoramentos.</span>"}</div></fieldset>`}
		<div class="trpg-wz-form"><label class="trpg-forge-field"><span>Material especial</span><select data-wz-material data-keep="material"><option value="">Comum</option>${T.materiais.filter((m) => !materialBlock(base, m, cat)).map((m) => `<option value="${m.id}"${f.materialId === m.id ? " selected" : ""}>${esc(m.nome)}</option>`).join("")}</select></label>
		<label class="trpg-forge-field"><span>Bônus mágico</span><select data-wz-bonus data-keep="bonus">${[0, 1, 2, 3, 4, 5].map((n) => `<option value="${n}"${f.bonus === n ? " selected" : ""}>${n ? `+${n}` : "Nenhum"}</option>`).join("")}</select></label></div>
		<fieldset class="trpg-wz-group"><legend>Poderes mágicos</legend><div class="trpg-wz-chips">${chips(T.poderes, "poderes", (p) => powerBlock(base, p, f.kind), (p) => `+${p.bonus}`)}</div>${needsEnergy(f) ? `<label class="trpg-forge-field"><span>Resistência a energia contra</span><select data-wz-energy data-keep="energy"><option value="">— escolha —</option>${Object.entries(ENERGY).map(([k, l]) => `<option value="${k}"${f.energia === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}</fieldset>
		${chosen.length ? `<dl class="trpg-wz-traits">${chosen.map((x) => `<div><dt>${esc(x.nome)}</dt><dd>${esc(x.descricao)}</dd></div>`).join("")}</dl>` : ""}
		</div>
		<div class="trpg-wz-forge-foot">${r.ok ? `<p><strong>${esc(entry?.name ?? r.nome)}: ${money(r.price)}</strong><small>${esc(r.priceParts.map((p) => `${p.label} ${money(p.valor)}`).join(" + "))}. ${r.price > left ? `Você só tem ${money(Math.max(0, left))}.` : `Sobram ${money(left - r.price)}.`}</small></p>` : `<p class="is-over">${esc(r.errors.join(" "))}</p>`}${btn("forgecancel", "Cancelar")}${btn("forgeadd", "Pôr no carrinho", { cls: "is-main", disabled: !r.ok })}</div>`;
}
function shopStep(ui, lib) {
	if (ui.forge) return forgePanel(ui, lib);
	const catalog = catalogOf(lib);
	const total = wealthOf(ui, lib);
	const t = cartTotal(ui.cart, catalog, total, lib);
	const forged = Object.keys(ui.cart).filter((id) => id.startsWith("forja:")).map((id) => cartEntry(id, catalog, lib)).filter(Boolean);
	const groups = [...new Set(catalog.map((x) => x.group))];
	const magicGroups = new Set(catalog.filter((x) => x.magic).map((x) => x.group));
	const group = ui.shopGroup || groups[0];
	const list = group === "cart" ? [...forged, ...catalog.filter((x) => ui.cart[x.id])] : catalog.filter((x) => x.group === group);
	const n = Object.values(ui.cart).reduce((a, b) => a + b, 0);
	return `${heading("Compras", "O que sobrar vai para a ficha em moedas. Em armas, armaduras e escudos, Forjar abre obra-prima, materiais e magia. Itens mágicos prontos estão no fim das categorias.")}
		<div class="trpg-wz-money${t.over ? " is-over" : ""}"><label><span>Dinheiro</span><input type="number" min="0" value="${total}" data-wz-money data-keep="money" /><span>TO</span></label><span>Gasto <strong>${money(t.spent)}</strong></span><span>${t.over ? "Passou" : "Sobra"} <strong>${money(Math.abs(t.left))}</strong></span></div>
		<div class="trpg-wz-tools">${search("Buscar em toda a loja")}<select data-wz-shopgroup aria-label="Categoria"><option value="cart"${group === "cart" ? " selected" : ""}>Meu carrinho (${n})</option>${[["Itens comuns", false], ["Itens mágicos", true]].map(([label, magic]) => { const l = groups.filter((g) => magicGroups.has(g) === magic); return l.length ? `<optgroup label="${label}">${l.map((g) => `<option${g === group ? " selected" : ""}>${esc(g)}</option>`).join("")}</optgroup>` : ""; }).join("")}</select></div>
		<ul class="trpg-wz-shop" data-wz-all="${ui.shopSearch ? 1 : ""}">${(ui.shopSearch ? catalog : list).map((x) => `<li class="${ui.cart[x.id] ? "is-on" : ""}" data-text="${esc(norm(`${x.name} ${x.group}`))}" title="${esc(x.summary)}"><span class="trpg-wz-shop-name"><strong>${esc(x.name)}</strong><small>${esc([x.info, x.weight ? `${String(x.weight).replace(".", ",")}kg` : ""].filter(Boolean).join(" · "))}</small></span>${/^arma/.test(x.id) ? btn("forgeopen", "Forjar", { data: { id: x.id }, icon: "fa-hammer", cls: "is-small", title: `Obra-prima, material ou magia em ${x.name}` }) : "<span></span>"}<span class="trpg-wz-price">${money(x.price)}</span><span class="trpg-wz-stepper">${btn("cart", "−", { data: { id: x.id, by: -1 }, disabled: !ui.cart[x.id], title: `Tirar ${x.name}` })}<output>${ui.cart[x.id] ?? 0}</output>${btn("cart", "+", { data: { id: x.id, by: 1 }, title: `Comprar ${x.name}` })}</span></li>`).join("")}</ul><p class="trpg-wz-empty" data-wz-none${(ui.shopSearch ? catalog : list).length ? " hidden" : ""}>${group === "cart" ? "O carrinho está vazio." : "Nada encontrado."}</p>`;
}

/* ---- Resumo ---- */
function reviewStep(ui, lib) {
	const issues = Object.entries(stepIssues(ui, lib)).flatMap(([step, list]) => list.map((text) => ({ step, text })));
	const warn = issues.length ? `<section class="trpg-wz-issues"><h3><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> Ainda falta</h3><ul>${issues.slice(0, 8).map((x) => `<li><button type="button" data-wz="step" data-id="${x.step}">${esc(x.text)}</button></li>`).join("")}${issues.length > 8 ? `<li>e mais ${issues.length - 8}</li>` : ""}</ul></section>` : "";
	if (left0(ui, lib)) return `${heading("Resumo")}${warn}`;
	const empty = planState({ ...ui.plan, levels: [], race: { id: "", picks: [], choices: {} } }, lib);
	const { numbers: allNumbers, news } = summarize(ui.before ? planState(ui.before, lib) : { ...empty, abilities: ui.plan.abilities }, planState(ui.plan, lib), lib);
	const numbers = ui.mode === "create" ? allNumbers.filter((n) => !Object.values(ABILITY_NAMES).includes(n.label)) : allNumbers; // as habilidades estão na ficha ao lado
	const kinds = { novo: "Habilidades novas", melhorou: "Melhoraram", talento: "Talentos", "perícia": "Perícias", magia: "Magias" };
	const blocks = Object.entries(kinds).map(([k, title]) => {
		const list = news.filter((x) => x.kind === k);
		if (!list.length) return "";
		return k === "perícia" || k === "magia" ? `<section><h3>${title}</h3><p>${list.map((x) => esc(x.name)).join(", ")}</p></section>` : `<section><h3>${title}</h3><dl class="trpg-wz-traits">${list.map((x) => `<div><dt>${esc(x.name)}</dt><dd>${esc(x.text)}</dd></div>`).join("")}</dl></section>`;
	}).join("");
	const cart = Object.entries(ui.cart).filter(([, n]) => n).map(([id, n]) => `${n > 1 ? `${n}× ` : ""}${cartEntry(id, catalogOf(lib), lib)?.name}`);
	return `${heading(ui.mode === "create" ? ui.name || "Personagem sem nome" : `${ui.name}: ${ui.plan.levels.length}º nível`, ui.mode === "create" ? "Confira antes de criar." : "Confira o que muda antes de confirmar. Dá para desfazer depois.")}${warn}
		<div class="trpg-wz-numbers">${numbers.map((n) => `<div><span>${esc(n.label)}</span><strong>${ui.mode === "create" ? n.after : `${n.before} <i class="fas fa-arrow-right" aria-label="para"></i> ${n.after}`}</strong></div>`).join("")}</div>
		<div class="trpg-wz-news">${blocks}${cart.length ? `<section><h3>Compras</h3><p>${esc(cart.join(", "))}</p></section>` : ""}</div>`;
}

/* ---- Ficha ao lado ---- */
const abilityBoxes = (s) => `<div class="trpg-wz-abs">${ABILITIES.map((k) => `<div title="${ABILITY_NAMES[k]} ${s.abilities[k]}"><span>${ABBR[k]}</span><strong>${s.abilities[k]}</strong><small>${signed(s.mods[k])}</small></div>`).join("")}</div>`;
function side(ui, lib) {
	if (left0(ui, lib)) {
		// Só mostra o que já foi decidido
		const race = lib.races.find((r) => r.id === ui.plan.race.id);
		const got = planState({ ...ui.plan, levels: [] }, lib);
		const known = [race?.name, ui.classSet ? lib.classes.find((c) => c.id === ui.plan.levels[0].class)?.name : ""].filter(Boolean).join(" · ");
		return `<h3>${esc(ui.name || "Seu personagem")}</h3>${known ? `<p class="trpg-wz-line">${esc(known)}</p>` : ""}${ui.abilitiesSet ? abilityBoxes(got) : ""}<p class="trpg-wz-hint">${ui.abilitiesSet || known ? "PV, CA e resistências aparecem quando habilidades, raça e classe estiverem definidas." : "A ficha aparece aqui conforme você escolhe."}</p>`;
	}
	const v = previewSheet(ui.plan, lib);
	const s = v.state;
	const feats = s.feats.map((f) => pickName(f, {}, lib));
	const line = ui.plan.ally ? `${v.race}, ${ui.plan.levels.length}º nível` : [v.race, v.classes.map((c) => `${c.name} ${c.n}`).join(" / "), v.blanks ? `ND +${v.blanks}` : ""].filter(Boolean).join(" · ");
	const stat = (label, value) => `<div><span>${label}</span><strong>${value}</strong></div>`;
	return `<h3>${esc(ui.name || "Seu personagem")}</h3><p class="trpg-wz-line">${esc(line)}</p>
		${abilityBoxes(s)}
		<div class="trpg-wz-stats">${stat("PV", v.hp)}${v.mp.map((m) => stat(v.mp.length > 1 ? `PM ${esc(m.name)}` : "PM", m.value)).join("")}${stat("BBA", signed(v.bab))}${stat("CA", v.ac)}${Object.entries(v.saves).map(([k, x]) => stat(k, signed(x))).join("")}${stat("Desloc.", `${String(v.speed).replace(".", ",")}m`)}</div>
		<h4>Perícias treinadas</h4><p>${s.skills.length ? esc(s.skills.map((id) => SKILL_NAMES[id]).join(", ")) : "Nenhuma ainda."}</p>
		<h4>Talentos</h4><p>${feats.length ? esc(feats.join(", ")) : "Nenhum ainda."}</p>`;
}

/* -------------------------------------------- */
/*  Montagem e eventos                          */
/* -------------------------------------------- */

const BODY = { race: raceStep, abilities: abilityStep, class: classStep, picks: picksStep, identity: identityStep, shop: shopStep, review: reviewStep };

export function renderWizard(ui, lib) {
	const steps = stepsOf(ui.mode, ui.plan);
	const issues = stepIssues(ui, lib);
	const at = steps.findIndex(([id]) => id === ui.step);
	const last = at === steps.length - 1;
	const blocked = Object.values(issues).some((l) => l.length);
	const finish = { create: "Criar personagem", levelup: "Confirmar nível", complete: "Gravar escolhas" }[ui.mode];
	const lucky = ui.lucky?.plan === ui.plan, canSurprise = ui.mode === "create" && !ui.plan.ally && (lucky || ["abilities", "race", "class"].includes(ui.step));
	const canSuggest = ["picks", "review"].includes(ui.step) && issues.picks.length > 0;
	return `<nav class="trpg-wz-steps" aria-label="Passos"><ol>${steps.map(([id, name], i) => `<li><button type="button" data-wz="step" data-id="${id}" class="${id === ui.step ? "is-on" : ""}${ui.seen?.[id] && issues[id].length ? " has-issue" : ui.seen?.[id] ? " is-done" : ""}"${id === ui.step ? ' aria-current="step"' : ""}><b>${ui.seen?.[id] && !issues[id].length && id !== ui.step ? '<i class="fas fa-check" aria-label="pronto"></i>' : i + 1}</b><span>${name}</span></button></li>`).join("")}</ol></nav>
		<div class="trpg-wz-body"><main class="trpg-wz-main is-${ui.step}" data-scroll="main">${BODY[ui.step](ui, lib)}</main><aside class="trpg-wz-side" data-scroll="side" aria-label="Ficha até agora">${side(ui, lib)}</aside></div>
		<footer class="trpg-wz-foot">${btn("back", "Voltar", { disabled: at === 0, icon: "fa-arrow-left" })}<span class="trpg-wz-foot-msg">${issues[ui.step].length ? esc(ui.step === "picks" ? `${plural(issues.picks.length, "escolha pendente", "escolhas pendentes")}` : issues[ui.step][0]) : ""}</span>
		${lucky ? btn("unsurprise", "Desfazer sorteio", { icon: "fa-rotate-left", disabled: ui.busy }) : ""}${canSurprise ? btn("surprise", ui.busy ? "Sorteando…" : lucky ? "Sortear de novo" : "Me surpreenda", { icon: "fa-dice", disabled: ui.busy, title: "Sorteia o que você ainda não escolheu e mostra o resumo. Dá para trocar tudo depois" }) : ""}
		${canSuggest ? btn("suggest", "Sugerir o que falta", { icon: "fa-wand-magic-sparkles", title: "Preenche só o que está vazio; você pode trocar depois" }) : ""}
		${last ? btn("finish", finish, { cls: "is-main", icon: "fa-check", disabled: blocked || ui.busy }) : btn("next", "Continuar", { cls: "is-main" })}</footer>`;
}

/**
 * Liga a tela. `onRoll` devolve seis listas de quatro dados; `onFinish` recebe { plan, name, cart, money }.
 * @returns {{ui: object, draw: Function}}
 */
/** Raça ou classe arrastada do compêndio: entra como se a pessoa tivesse clicado nela. */
export function withPick(ui, lib, pick) {
	const open = (list, id) => list.some((x) => x.id === id && !x.ally && !x.hidden && !lib.off?.has(x.book)); // livro desligado pelo mestre não entra
	if (ui.plan.ally || ui.mode === "complete") return ui;
	if (pick?.race && ui.mode === "create" && open(lib.races, pick.race)) ui = { ...ui, plan: setRace(ui.plan, lib, pick.race) };
	if (pick?.class && open(lib.classes, pick.class)) ui = { ...ui, plan: setLevelClass(ui.plan, lib, ui.plan.levels.length - 1, pick.class), classSet: true };
	return ui;
}
export function bindWizard(root, { lib, mode, plan, name, pick = null, start = {}, onRoll, onFinish }) {
	let ui = { ...withPick(wizardState({ mode, plan, lib, name }), lib, pick), seen: {}, open: {}, ...start };
	root.classList.add("trpg-wz");
	const go = (patch, { top = false } = {}) => { ui = { ...ui, ...patch }; draw(top); };
	const setPlan = (p, patch = {}, o = undefined) => go({ plan: p, ...patch }, o);
	const assign = (pool, slots) => setPlan(setAbilities(ui.plan, lib, Object.fromEntries(ABILITIES.map((k) => [k, pool[slots[k]]]))), { pool, slots, abilitiesSet: true });
	const inOrder = () => Object.fromEntries(ABILITIES.map((k, i) => [k, i]));

	function draw(top = false) {
		const scroll = Object.fromEntries([...root.querySelectorAll("[data-scroll]")].map((el) => [el.dataset.scroll, el.scrollTop]));
		const active = root.ownerDocument.activeElement;
		const keep = root.contains(active) ? { key: active.dataset.keep, wz: active.dataset.wz, id: active.dataset.id, by: active.dataset.by, need: active.dataset.key, index: active.dataset.index, pos: active.type === "text" || active.type === "search" ? active.selectionStart : null } : null;
		const filter = root.querySelector("[data-wz-filter]")?.value ?? "";
		ui.seen = { ...ui.seen, [ui.step]: true };
		root.dataset.step = ui.step;
		root.innerHTML = renderWizard(ui, lib);
		for (const el of root.querySelectorAll("[data-scroll]")) if (!top || el.dataset.scroll === "side" || el.dataset.scroll === "needs") el.scrollTop = scroll[el.dataset.scroll] ?? 0;
		const box = root.querySelector("[data-wz-filter]");
		if (box && !top && filter) { box.value = filter; applyFilter(filter); }
		const chosen = root.querySelector(".trpg-wz-need.is-on");
		if (chosen && top) chosen.scrollIntoView({ block: "nearest" });
		if (!keep) return;
		const q = (v) => CSS.escape(v);
		const again = keep.key ? root.querySelector(`[data-keep="${q(keep.key)}"]`) : keep.wz ? root.querySelector(`[data-wz="${q(keep.wz)}"]${keep.id !== undefined ? `[data-id="${q(keep.id)}"]` : ""}${keep.by !== undefined ? `[data-by="${q(keep.by)}"]` : ""}${keep.need !== undefined ? `[data-key="${q(keep.need)}"][data-index="${q(keep.index)}"]` : ""}`) : null;
		again?.focus({ preventScroll: true });
		if (keep.pos !== null && again?.setSelectionRange) try { again.setSelectionRange(keep.pos, keep.pos); } catch { /* campo sem cursor */ }
	}

	function applyFilter(text) {
		const words = norm(text).split(/\s+/).filter(Boolean);
		let shown = 0;
		for (const li of root.querySelectorAll("[data-text]")) { const ok = words.every((w) => li.dataset.text.includes(w)); li.hidden = !ok; if (ok) shown++; }
		const none = root.querySelector("[data-wz-none]");
		if (none) none.hidden = shown > 0;
	}

	const steps = stepsOf(mode, ui.plan).map(([id]) => id);
	const move = (by) => go({ step: steps[Math.max(0, Math.min(steps.length - 1, steps.indexOf(ui.step) + by))], need: null, forge: null, shopSearch: "" }, { top: true });

	root.addEventListener("click", async (ev) => {
		const b = ev.target.closest("[data-wz]");
		if (!b || b.disabled || !root.contains(b)) return;
		ev.preventDefault();
		const { id } = b.dataset;
		const by = Number(b.dataset.by) || 0;
		switch (b.dataset.wz) {
			case "step": return go({ step: id, need: null, forge: null, shopSearch: "" }, { top: true });
			case "next": return move(1);
			case "back": return move(-1);
			case "race": return go({ plan: setRace(ui.plan, lib, id) }, { top: longList(lib.races.filter((r) => !r.ally)) });
			case "racepick": return setPlan(toggleRacePick(ui.plan, lib, id));
			case "method": {
				ui.method = id;
				if (id === "elite") return assign(ELITE, inOrder());
				if (id === "roll" && ui.rolls) return assign(ui.rolls.map(dropLowest), inOrder());
				if (id === "points" && pointCost(ui.plan.abilities) === null) return setPlan(setAbilities(ui.plan, lib, Object.fromEntries(ABILITIES.map((k) => [k, 10]))), { pool: null });
				return go({ pool: null, ...(id === "roll" ? { abilitiesSet: false } : {}) });
			}
			case "roll": {
				const rolls = await onRoll();
				ui.rolls = rolls;
				return assign(rolls.map(dropLowest), inOrder());
			}
			case "point": return setPlan(setAbilities(ui.plan, lib, { ...ui.plan.abilities, [id]: ui.plan.abilities[id] + by }), { abilitiesSet: true });
			case "count": return setPlan(setLevelCount(ui.plan, lib, ui.plan.levels.length + by));
			case "class": {
				if (mode === "levelup") return setPlan(setLevelClass(ui.plan, lib, ui.plan.levels.length - 1, id || null));
				return setPlan(ui.plan.levels.reduce((p, _l, i) => setLevelClass(p, lib, i, id), ui.plan), { classSet: true }, { top: Boolean(lib.classes.find((c) => c.id === id)?.variantOf) });
			}
			case "classtab": return go({ classTab: id });
			case "need": return go({ need: { index: Number(b.dataset.index), key: b.dataset.key }, featType: "" }, { top: true });
			case "pick": {
				const n = currentNeed(ui, lib);
				const next = togglePick(ui.plan, lib, n.index, n.key, id);
				const after = levelNeeds(next, lib, n.index).find((x) => x.key === n.key);
				// Completou agora: vai para a próxima pendência (se o talento não pede mais nada)
				const done = n.missing > 0 && after && !after.missing;
				const following = done ? openNeeds(next, lib).find((x) => newLevels(ui).includes(x.index) && (x.index > n.index || (x.index === n.index && x.key !== n.key))) ?? openNeeds(next, lib).find((x) => newLevels(ui).includes(x.index)) : null;
				ui.plan = next;
				return following ? go({ need: { index: following.index, key: following.key }, featType: "" }, { top: true }) : go({ need: { index: n.index, key: n.key } });
			}
			case "language": {
				const have = ui.plan.languages ?? [];
				return setPlan({ ...ui.plan, languages: have.includes(id) ? have.filter((x) => x !== id) : [...have, id] });
			}
			case "cart": { const n = Math.max(0, (ui.cart[id] ?? 0) + by); const { [id]: _old, ...rest } = ui.cart; return go({ cart: n ? { ...ui.cart, [id]: n } : rest }); }
			case "forgeopen": return go({ forge: { kind: id.slice(0, id.indexOf(":")), baseId: id.slice(id.indexOf(":") + 1), materialId: "", bonus: 0, aprimoramentos: [], poderes: [] }, shopSearch: "" }, { top: true });
			case "forge": { const list = ui.forge[b.dataset.key]; return go({ forge: { ...ui.forge, [b.dataset.key]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] } }); }
			case "forgecancel": return go({ forge: null }, { top: true });
			case "forgeadd": { const key = forgedId(ui.forge); return go({ forge: null, shopGroup: "cart", cart: { ...ui.cart, [key]: (ui.cart[key] ?? 0) + 1 } }, { top: true }); }
			case "suggest": return setPlan(suggestAll(ui.plan, lib, mode === "levelup" ? ui.plan.levels.length - 1 : null), { need: null });
			case "surprise": {
				if (ui.busy) return;
				const before = ui.lucky?.plan === ui.plan ? ui.lucky.before : { ...ui, lucky: null }; // de novo: parte do que ele tinha antes do sorteio
				go({ busy: true });
				await new Promise((r) => setTimeout(r, 30)); // a tela mostra "Sorteando…" antes do cálculo
				try { const out = surpriseMe(before, lib); go({ ...out, busy: false, step: "review", need: null, forge: null, seen: Object.fromEntries(steps.map((x) => [x, true])), lucky: { plan: out.plan, before } }, { top: true }); }
				catch (err) { console.error("TRPG | sorteio", err); go({ busy: false }); }
				return;
			}
			case "unsurprise": return go({ ...ui.lucky.before, busy: false, lucky: null }, { top: true });
			case "finish": {
				if (ui.busy) return;
				go({ busy: true });
				try { await onFinish({ plan: ui.plan, name: ui.name.trim(), cart: ui.cart, money: mode === "create" ? wealthOf(ui, lib) : 0 }); } finally { if (root.isConnected) go({ busy: false }); }
			}
		}
	});

	root.addEventListener("change", (ev) => {
		const el = ev.target;
		const d = el.dataset;
		ev.stopPropagation(); // a janela não é um formulário do Foundry
		if (d.wzAbility) return setPlan(setAbilities(ui.plan, lib, { ...ui.plan.abilities, [d.wzAbility]: Math.max(1, Math.min(30, Math.trunc(Number(el.value)) || 10)) }), { abilitiesSet: true });
		if (d.wzSlot) { const other = ABILITIES.find((k) => ui.slots[k] === Number(el.value)); return assign(ui.pool, { ...ui.slots, [other]: ui.slots[d.wzSlot], [d.wzSlot]: Number(el.value) }); }
		if (d.wzClass !== undefined) return setPlan(setLevelClass(ui.plan, lib, Number(d.wzClass), el.value || null));
		if (d.wzChoice !== undefined) { const n = currentNeed(ui, lib); return setPlan(setPickChoice(ui.plan, lib, n.index, n.key, Number(d.wzChoice), el.value), { need: { index: n.index, key: n.key } }); }
		if (d.wzOnlyfirst !== undefined) return go({ onlyFirst: el.checked });
		if (d.wzOnlyokclass !== undefined) return go({ onlyOkClass: el.checked });
		if (d.wzOnlyok !== undefined) return go({ onlyOk: el.checked });
		if (d.wzFeattype !== undefined) return go({ featType: el.value });
		if (d.wzBook !== undefined) return go({ book: el.value });
		if (d.wzShopgroup !== undefined) return go({ shopGroup: el.value, shopSearch: "" }, { top: true });
		if (d.wzMaterial !== undefined) return go({ forge: { ...ui.forge, materialId: el.value } });
		if (d.wzEnergy !== undefined) return go({ forge: { ...ui.forge, energia: el.value } });
		if (d.wzBonus !== undefined) return go({ forge: { ...ui.forge, bonus: Number(el.value) } });
		if (d.wzMoney !== undefined) return go({ money: Math.max(0, Number(el.value) || 0) });
		if (d.wzAlignment !== undefined) return setPlan({ ...ui.plan, alignment: el.value });
		if (d.wzDeity !== undefined) return setPlan(setDeity(ui.plan, lib, el.value));
		if (d.wzName !== undefined) return go({ name: el.value });
	});
	root.addEventListener("input", (ev) => {
		const el = ev.target;
		if (el.dataset.wzName !== undefined) ui.name = el.value;
		if (el.dataset.wzFilter === undefined) return;
		// Na loja, buscar procura em todas as categorias
		if (ui.step === "shop" && !!ui.shopSearch !== !!el.value) go({ shopSearch: el.value });
		applyFilter(el.value);
	});
	root.addEventListener("toggle", (ev) => { if (ev.target.dataset?.keepOpen) ui.open[ev.target.dataset.keepOpen] = ev.target.open; }, true);
	draw(true);
	/** Outra raça ou classe arrastada com o assistente já aberto: soma ao que a pessoa escolheu. */
	const take = (p) => { const next = withPick(ui, lib, p); if (next === ui) return false; ui = { ...next, need: null, step: p.race && ui.mode === "create" ? "race" : p.class ? "class" : ui.step }; draw(true); return true; };
	return { get ui() { return ui; }, draw, take };
}
