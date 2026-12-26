/**
 * Telas dos perigos: a janela do mestre e a faixa da aba Combate (veneno, doença e dano de habilidade). Só HTML e DOM:
 * a janela real (module/apps/perigos.js), a ficha e o preview usam as mesmas funções.
 */
import { ABILITY_PT, lossText } from "./dano-habilidade.js";
import { ROUTES, effectText, fallDice, hazardStatus } from "./perigos.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const SAVE = { fortitude: "Fortitude", reflex: "Reflexos", will: "Vontade" };
const TYPE = { slashing: "corte", piercing: "perfuração", bludgeoning: "esmagamento", fire: "fogo", acid: "ácido", cold: "frio", lightning: "eletricidade" };

export const TABS = [["traps", "Armadilhas", "fa-land-mine-on"], ["poisons", "Venenos", "fa-flask"], ["diseases", "Doenças", "fa-virus"], ["environment", "Ambiente", "fa-mountain-sun"], ["active", "Agindo agora", "fa-heart-pulse"]];
export const newState = () => ({ tab: "traps", q: "", ids: {}, option: "", height: 3, water: false, heavy: false });

const found = (book, s) => (book[s.tab] ?? []).filter((x) => { const q = plain(s.q); return !q || plain(`${x.name} ${x.summary} ${ROUTES[x.route] ?? ""}`).includes(q); });
/** O item aberto: o escolhido nesta aba ou, se a busca o escondeu, o primeiro da lista. */
export const chosen = (book, s) => { const l = found(book, s); return l.find((x) => x.id === s.ids[s.tab]) ?? l[0] ?? null; };

const damageText = (list) => list.map(([f, t]) => `${f}${TYPE[t] ? ` de ${TYPE[t]}` : ""}`).join(" + ");
const facts = (list) => `<dl class="trpg-hz-facts">${list.filter(([, v]) => v !== "" && v !== undefined && v !== null).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
const saveText = (s) => (s ? `${s.times > 1 ? `${s.times} testes de ` : ""}${SAVE[s.type]} CD ${s.dc}` : "Nenhum");

function detailOf(tab, x, s) {
	if (tab === "traps") return facts([["ND", x.nd], ["Teste", saveText(x.save)], ["Quem passa", x.save ? (x.save.effect === "half" ? "Sofre metade" : "Escapa") : ""], ["Dano", x.damage ? damageText(x.damage) : x.dot ? `${x.dot.formula} por rodada, ${x.dot.turns} rodadas` : "Nenhum"], ["Achar", `Percepção CD ${x.detect}`], ["Desarmar", `Ladinagem CD ${x.disarm}`]]);
	if (tab === "poisons") return facts([["Entra por", ROUTES[x.route]], ["Teste", `Fortitude CD ${x.dc}`], ["Quem falha", effectText(x.fail)], ["Quem passa", x.pass ? effectText(x.pass) : "Não sofre nada"], ["Quando", x.repeat ? `${x.repeat.times} vezes, uma por ${x.repeat.unit}${x.delay ? `, começando em 1 ${x.repeat.unit}` : ""}` : "Na hora"], ["Preço", `${x.price.toLocaleString("pt-BR")} TO`]]);
	if (tab === "diseases") return facts([["Entra por", ROUTES[x.route]], ["Teste", `Fortitude CD ${x.dc}, um por dia`], ["Quem falha", effectText(x.fail)], ["Cura", x.cure ? `${x.cure} sucessos seguidos` : "Só com magia"], ["Mágica", x.magic ? "Sim" : ""]]);
	return facts([["Teste", x.save ? `${SAVE[x.save.type]} CD ${x.save.dc}${x.save.step ? ` (+${x.save.step} por teste anterior)` : ""}` : "Nenhum"], ["De quanto em quanto", x.every && !(x.save && x.options) ? `Por ${x.every}` : ""]]);
}

function controls(x, s) {
	if (x.fall) {
		const dice = fallDice(s.height, s);
		return `<div class="trpg-hz-form"><label>Altura <span><input type="number" min="0" step="1.5" data-hz-height value="${esc(s.height)}"> m</span></label>
			<label class="is-check"><input type="checkbox" data-hz-water${s.water ? " checked" : ""}> Caiu na água (6m a menos)</label>
			<label class="is-check"><input type="checkbox" data-hz-heavy${s.heavy ? " checked" : ""}> Objeto muito pesado que cai em alguém</label>
			<p data-hz-fall>${dice ? `Dano: <b>${dice}</b>` : "Sem dano"}</p></div>`;
	}
	if (!x.options) return "";
	const on = x.options.some((o) => o.id === s.option) ? s.option : x.options[0].id;
	return `<fieldset class="trpg-hz-options"><legend>Situação</legend>${x.options.map((o) => `<label><input type="radio" name="hz-option" value="${esc(o.id)}"${o.id === on ? " checked" : ""}> ${esc(o.label)}${o.damage ? ` <b>${esc(damageText(o.damage))}</b>` : ""}</label>`).join("")}</fieldset>`;
}

const ACTION = { traps: ["fa-burst", "Disparar"], poisons: ["fa-flask", "Envenenar"], diseases: ["fa-virus", "Contagiar"], environment: ["fa-dice-d20", "Testar"] };
/** "Disparar em Brom", "Disparar em 3 alvos" */
export function goLabel(tab, targets, x) {
	const verb = x?.fall || (tab === "environment" && x && !x.save) ? "Causar dano" : ACTION[tab]?.[1] ?? "";
	const at = /^(Disparar|Causar)/.test(verb) ? " em" : "";
	return targets.length ? `${verb}${at} ${targets.length === 1 ? targets[0] : `${targets.length} alvos`}` : verb;
}

export function listHTML(book, s) {
	const l = found(book, s);
	const now = chosen(book, s);
	const tag = (x) => (s.tab === "traps" ? `ND ${x.nd}` : x.dc ? `CD ${x.dc}` : x.save ? `CD ${x.save.dc}` : "");
	return l.length ? l.map((x) => `<li><button type="button" data-hz-pick="${esc(x.id)}"${x === now ? ` aria-current="true"` : ""}><span>${esc(x.name)}${x.magic ? ` <em title="Mágica">${icon("fa-wand-sparkles")}</em>` : ""}</span><small>${esc(tag(x))}</small></button></li>`).join("") : `<li class="trpg-hz-none">Nada com “${esc(s.q)}”.</li>`;
}

export function panelHTML(book, s, targets) {
	const x = chosen(book, s);
	if (!x) return "";
	return `<h3>${esc(x.name)}</h3><p class="trpg-hz-text">${s.tab === "poisons" ? "" : esc(x.summary)}</p>${detailOf(s.tab, x, s)}${s.tab === "environment" ? controls(x, s) : ""}
		<p class="trpg-hz-source">${esc(book.bookName)}, p. ${x.page}</p>
		<footer>
			<p class="trpg-hz-targets" data-hz-targets>${targetsText(targets)}</p>
			<div class="trpg-hz-buttons">${s.tab === "poisons" ? `<button type="button" data-hz-flask title="Põe um frasco deste veneno no inventário dos alvos marcados"${targets.length ? "" : " disabled"}>${icon("fa-box-open")} Dar um frasco</button>` : ""}${s.tab === "environment" && x.save ? `<button type="button" data-hz-leave title="Os testes voltam para a CD inicial"${targets.length ? "" : " disabled"}>Saíram do perigo</button>` : ""}
			<button type="button" class="is-main" data-hz-go${targets.length ? "" : " disabled"}>${icon(ACTION[s.tab][0])} <span>${esc(goLabel(s.tab, targets, x))}</span></button></div>
		</footer>`;
}
const targetsText = (targets) => (targets.length ? `Alvos: ${esc(targets.join(", "))}` : "Marque os alvos no mapa (tecla T) para usar.");

export function activeHTML(active) {
	if (!active.length) return `<p class="trpg-hz-empty">Ninguém está envenenado, doente ou com dano de habilidade.</p>`;
	return `<ul class="trpg-hz-active">${active.map((a) => `<li><header><img src="${esc(a.img)}" alt=""><strong>${esc(a.name)}</strong></header>${ailmentRows({ ...a, editable: true, gm: true })}</li>`).join("")}</ul>`;
}

/** @param {object} book @param {object} s estado @param {{targets: string[], active: object[]}} ctx */
export function hazardsHTML(book, s, { targets = [], active = [] } = {}) {
	const tabs = TABS.map(([id, label, ic]) => `<button type="button" role="tab" data-hz-tab="${id}" aria-selected="${id === s.tab}">${icon(ic)} ${label}${id === "active" && active.length ? ` <b>${active.length}</b>` : ""}</button>`).join("");
	return `<nav class="trpg-hz-tabs" role="tablist" aria-label="Tipo de perigo">${tabs}</nav>
		${s.tab === "active" ? `<div class="trpg-hz-body is-single">${activeHTML(active)}</div>` : `<div class="trpg-hz-body">
			<div class="trpg-hz-side"><input type="search" data-hz-search value="${esc(s.q)}" placeholder="Buscar" aria-label="Buscar"><ul class="trpg-hz-list">${listHTML(book, s)}</ul></div>
			<section class="trpg-hz-panel">${panelHTML(book, s, targets)}</section>
		</div>`}`;
}

/** Liga a janela. on: { targets(), active(), go(x, s), flask(x), leave(x), hazard(act, uuid), ability(uuid) } */
export function bindHazards(root, book, s, on) {
	const draw = () => { root.innerHTML = hazardsHTML(book, s, { targets: on.targets(), active: on.active() }); };
	const panel = () => { const p = root.querySelector(".trpg-hz-panel"); if (p) p.innerHTML = panelHTML(book, s, on.targets()); };
	const busy = async (b, fn) => { b.disabled = true; try { await fn(); } finally { if (b.isConnected) b.disabled = false; } };
	root.addEventListener("click", (ev) => {
		const b = ev.target.closest("button");
		if (!b || !root.contains(b)) return;
		const d = b.dataset;
		const x = chosen(book, s);
		if (d.hzTab) { s.tab = d.hzTab; s.q = ""; s.option = ""; draw(); root.querySelector(`[data-hz-tab="${s.tab}"]`)?.focus(); }
		else if (d.hzPick) { s.ids[s.tab] = d.hzPick; s.option = ""; for (const o of root.querySelectorAll("[data-hz-pick]")) o.toggleAttribute("aria-current", o === b); b.setAttribute("aria-current", "true"); panel(); root.querySelector(".trpg-hz-panel").scrollTop = 0; }
		else if ("hzGo" in d) void busy(b, () => on.go(x, s));
		else if ("hzFlask" in d) void busy(b, () => on.flask(x));
		else if ("hzLeave" in d) void busy(b, () => on.leave(x));
		else if (d.hzAct) void busy(b, () => on.hazard(d.hzAct, d.hzUuid));
		else if (d.hzAbility) void busy(b, () => on.ability(d.hzAbility));
	});
	root.addEventListener("input", (ev) => {
		const t = ev.target;
		if ("hzSearch" in t.dataset) { s.q = t.value; root.querySelector(".trpg-hz-list").innerHTML = listHTML(book, s); panel(); }
		if ("hzHeight" in t.dataset) s.height = Math.max(0, Number(t.value) || 0);
		if ("hzWater" in t.dataset) s.water = t.checked;
		if ("hzHeavy" in t.dataset) s.heavy = t.checked;
		if (t.name === "hz-option") s.option = t.value;
		const out = root.querySelector("[data-hz-fall]");
		if (out) { const f = fallDice(s.height, s); out.innerHTML = f ? `Dano: <b>${f}</b>` : "Sem dano"; }
	});
	draw();
	return { draw, refresh: () => { if (s.tab === "active") draw(); else { const n = on.targets(); const p = root.querySelector(".trpg-hz-panel footer"); if (p) { const tmp = document.createElement("div"); tmp.innerHTML = panelHTML(book, s, n); p.replaceWith(tmp.querySelector("footer") ?? ""); } const badge = root.querySelector('[data-hz-tab="active"]'); const count = on.active().length; if (badge) { badge.querySelector("b")?.remove(); if (count) badge.insertAdjacentHTML("beforeend", ` <b>${count}</b>`); } } } };
}

/* ---- Na ficha ---- */

/** Linhas de veneno, doença e dano de habilidade. @param {{uuid, damage, loss, hazards: {uuid, h}[], editable, gm}} v */
function ailmentRows({ uuid, damage = {}, loss = {}, hazards = [], editable = false, gm = false }) {
	const hurt = lossText(damage);
	const gone = lossText(loss);
	const row = (ic, title, text, tools = "") => `<div class="trpg-ail"><span class="trpg-ail-icon">${icon(ic)}</span><span class="trpg-ail-text"><strong>${esc(title)}</strong><small>${esc(text)}</small></span>${tools && editable ? `<span class="trpg-ail-tools">${tools}</span>` : ""}</div>`;
	const act = (name, id, label, title, main = false) => `<button type="button" data-hz-act="${name}" data-hz-uuid="${esc(id)}" title="${esc(title)}"${main ? ` class="is-main"` : ""}>${label}</button>`;
	return hazards.map(({ uuid: id, h }) => row(h.kind === "doenca" ? "fa-virus" : "fa-flask", h.name, `${hazardStatus(h)}${h.care ? ". Tratado: +5 no próximo teste" : ""}`,
		`${h.care ? "" : act("treat", id, "Tratar", `Perícia Cura CD ${h.dc}: se passar, +5 no próximo teste`)}${gm ? act("drop", id, "Tirar", "Acaba com este veneno ou doença") : ""}${act("test", id, "Testar", h.kind === "doenca" ? "O teste do dia (o descanso completo já faz sozinho)" : "Faz o próximo teste agora", true)}`)).join("")
		+ (hurt || gone ? row("fa-heart-crack", [hurt, gone ? `${gone} para sempre` : ""].filter(Boolean).join("; "), hurt ? "Volta 1 ponto por dia de descanso, em cada uma" : "Só magia cura", `<button type="button" data-hz-ability="${esc(uuid)}">Ajustar</button>`) : "");
}

/** Faixa da aba Combate; "" quando não há nada. */
export function ailmentsHTML(v) {
	const rows = ailmentRows(v);
	return rows ? `<section class="trpg-panel trpg-ailments" aria-label="Venenos, doenças e dano de habilidade">${rows}</section>` : "";
}

/** Janela "Dano de habilidade": o que falta em cada uma. @param {object[]} rows {id, value, damage, loss} */
export const abilityDamageHTML = (rows) => `<div class="trpg-abdmg"><p>Pontos perdidos agora. Os PV e as condições de quem chega a 0 mudam sozinhos.</p>
	<div class="trpg-abdmg-grid" role="group"><span></span><span>Dano</span><span title="Só magia cura">Permanente</span>
	${rows.map((r) => `<strong>${ABILITY_PT[r.id]} <small>${r.value}</small></strong><input type="number" min="0" max="${r.value}" name="damage.${r.id}" value="${r.damage}" aria-label="${ABILITY_PT[r.id]}: dano"><input type="number" min="0" max="${r.value}" name="loss.${r.id}" value="${r.loss}" aria-label="${ABILITY_PT[r.id]}: dano permanente">`).join("")}</div></div>`;
