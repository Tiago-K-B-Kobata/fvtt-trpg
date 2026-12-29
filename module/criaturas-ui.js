/** Janela do Bestiário: só HTML e DOM (a janela real e o preview usam as mesmas funções). Desenho da janela Perigos. */
import { ABILITY, TREASURE, attackText, findCreatures } from "./criaturas.js";
import { addFoe, bindEncounter } from "./encontro-ui.js";
import { bindGenerator, newGen } from "./gerador-ui.js";
import { SKILL_NAMES } from "./livros.js";
import { pools } from "./gerador.js";
import { modelsFor } from "./modelos.js";
import { stepCr, tuned } from "./variacoes.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);
const metres = (n) => `${String(n).replace(".", ",")}m`;
export const TYPES = { animal: "Animal", construto: "Construto", espirito: "Espírito", humanoid: "Humanoide", monstro: "Monstro", mortoVivo: "Morto-vivo" };
const SIZE = { tiny: "Mínimo", sm: "Pequeno", med: "Médio", lg: "Grande", huge: "Enorme", grg: "Descomunal", colossal: "Colossal" };
const BANDS = [["", "Todos os ND"], ["0-1", "ND até 1"], ["2-4", "ND 2 a 4"], ["5-9", "ND 5 a 9"], ["10-99", "ND 10 ou mais"]];
export const newState = () => ({ tab: "list", q: "", type: "", band: "", book: "", id: "", count: 1, foes: [], out: new Set(), gen: newGen(), tune: null, made: {} });

const bookOf = (c) => c.bookName ?? (c.group === "Da casa" || String(c.id).startsWith("casa-") ? "Da casa" : "Módulo Básico");
export const listOf = (list, s) => { const [min, max] = s.band ? s.band.split("-") : [0, 99]; return findCreatures(s.book ? list.filter((c) => bookOf(c) === s.book) : list, { q: s.q, type: s.type, min, max }); };
const current = (list, s) => { const l = listOf(list, s); return l.find((c) => c.id === s.id) ?? l[0] ?? null; };
const rows = (list, s) => { const at = current(list, s); return listOf(list, s).map((c) => `<li><button type="button" draggable="true" data-bt-pick="${esc(c.id)}"${c === at ? ' aria-current="true"' : ""}><span>${esc(c.name)}</span><small>ND ${esc(c.crLabel)}</small></button></li>`).join("") || `<li class="trpg-hz-none">Nenhuma criatura com esses filtros.</li>`; };

/** Um bloco de criatura, na ordem do livro. */
export function creatureHTML(c, spellName = (id) => id) {
	if (!c) return "";
	const fact = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : "");
	const move = [c.speed.walk ? metres(c.speed.walk) : "", ...[["fly", "voo"], ["swim", "natação"], ["climb", "escalar"]].map(([k, l]) => (c.speed[k] ? `${l} ${metres(c.speed[k])}` : ""))].filter(Boolean).join(", ");
	const guard = [c.rd && `RD ${c.rd}`, c.re && `resistência a ${c.re}`, c.immune && `imune a ${c.immune}`, c.weak && `vulnerável a ${c.weak}`, c.fastHeal && `cura acelerada ${c.fastHeal}`, c.rm && `resistência a magia +${c.rm}`, c.incorporeal && "incorpóreo"].filter(Boolean).join("; ");
	const line = (l, how = "e") => l.map(attackText).map(esc).join(` <i>${how}</i> `);
	const one = c.attacks.filter((a) => !a.multi && !a.ranged), many = c.attacks.filter((a) => a.multi && !a.ranged), far = c.attacks.filter((a) => a.ranged);
	const sp = c.spells ? [...new Set(c.spells.list)].map(spellName).concat((c.spells.free ?? []).map((id) => `${spellName(id)} (à vontade)`)).join(", ") : "";
	return `<div class="trpg-bt-title"><h3>${esc(c.name)}</h3><button type="button" data-bt-reveal title="Escolher o que o grupo sabe desta criatura"><i class="fas fa-eye" aria-hidden="true"></i> Revelar ao grupo</button></div><p class="trpg-bt-line"><b>ND ${esc(c.crLabel)}</b> ${TYPES[c.type]} ${c.level}, ${SIZE[c.size]}${c.reach ? ` (${esc(c.reach)})` : ""}, ${esc(c.align)}</p>
		<div class="trpg-bt-nums">${[["CA", c.ac], ["PV", c.hp], ["Fort", signed(c.saves.fortitude)], ["Ref", signed(c.saves.reflex)], ["Von", signed(c.saves.will)], ["Inic.", signed(c.init)], ["Perc.", signed(c.perception)]].map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join("")}</div>
		<dl class="trpg-hz-facts">
			${fact("Ataque", line(one, "ou"))}${fact("Ataque múltiplo", line(many))}${fact("À distância", far.map(attackText).map(esc).join(" <i>ou</i> "))}
			${fact("Deslocamento", move)}${fact("Defesas", esc(guard))}${fact("Sentidos", esc(c.senses))}
			${fact("Habilidades", Object.keys(ABILITY).map((k) => `${k[0].toUpperCase()}${k.slice(1)} ${c.abilities[k] ?? "–"}`).join(", "))}
			${fact("Perícias", Object.entries(c.skills).map(([k, v]) => `${esc(SKILL_NAMES[k])} ${signed(v)}`).join(", "))}${fact("Magias", sp ? `${esc(sp)}${c.spells.pm ? `. ${c.spells.pm} PM` : ""}` : "")}
			${fact("Equipamento", esc(c.gear))}${fact("Tesouro", TREASURE[c.treasure])}
			${c.classed ? `${fact("Talentos de classe", esc(c.classed.feats.join(", ")))}${fact("Habilidades de classe", esc(c.classed.features.join(", ")))}${fact("Magias de classe", esc(c.classed.spells.map(spellName).join(", ")))}${fact("Confirme com a mesa", esc(c.classed.checks.join("; ")))}` : ""}
			${c.specials.map((x) => fact(esc(x.name), `<span class="trpg-bt-text">${esc(x.text)}</span>`)).join("")}
		</dl><p class="trpg-hz-source">${c.model ? `Modelo ${esc(c.model.name)}: ${esc(c.model.src)}${c.model.page ? `, p. ${c.model.page}` : ""}. ` : ""}${c.varied ? "Ajustada a partir de " : ""}${esc(c.bookName ?? "Módulo Básico")}${c.page ? `, p. ${c.page}` : ""}. Arraste o nome da lista para o mapa, ou use os botões. A ficha fica só com o mestre.</p>`;
}
const NO_TUNE = { power: 0, model: "", energy: "fire", class: "", levels: 1, seed: 1 };
/** A criatura que está no painel: a do livro ou a ajustada. O ajuste vale só para ela; escolher outra volta ao normal. */
const shown = (list, s, lib) => {
	const c = current(list, s); if (!c || s.tune?.of !== c.id || !(s.tune.power || s.tune.class || s.tune.model)) return c;
	const key = JSON.stringify(s.tune); if (s.tunedKey !== key) { s.tunedKey = key; s.tunedNow = tuned(c, lib, s.tune); }
	return (s.made[s.tunedNow.id] = s.tunedNow);
};
function tuneHTML(c, s, lib) {
	const t = s.tune?.of === c.id ? s.tune : NO_TUNE, on = t.power || t.class || t.model, fits = modelsFor(c.type).filter((m) => m.id !== "atroz" && m.id !== "fera-rei" || (c.abilities.int ?? 0) <= 2);
	const step = (p, label) => `<button type="button" data-bt-power="${p}" aria-pressed="${t.power === p}"${p && !stepCr(c, p) ? ' disabled title="Não há para onde ir"' : ""}>${label}</button>`;
	return `<details class="trpg-bt-tune"${on || s.tuneOpen ? " open" : ""}><summary>Ajustar esta criatura</summary><div class="trpg-bt-tunes"><div class="trpg-bt-steps" role="group" aria-label="Poder">${step(-1, "Mais fraca")}${step(0, "Normal")}${step(1, "Mais forte")}</div>
		${fits.length ? `<label><span>Modelo</span><select data-bt-model><option value="">Nenhum</option>${fits.toSorted((a, b) => a.name.localeCompare(b.name)).map((m) => `<option value="${m.id}"${m.id === t.model ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>${t.model === "meio-dragao" ? `<label><span>Sopro de</span><select data-bt-energy>${[["acid", "Ácido"], ["lightning", "Eletricidade"], ["fire", "Fogo"], ["cold", "Frio"], ["thunder", "Sônico"]].map(([k, l]) => `<option value="${k}"${k === t.energy ? " selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}` : ""}
		${lib ? `<label><span>Classe</span><select data-bt-class><option value="">Nenhuma</option>${pools(lib).classes.toSorted((a, b) => a.name.localeCompare(b.name)).map((k) => `<option value="${esc(k.id)}"${k.id === t.class ? " selected" : ""}>${esc(k.name)}</option>`).join("")}</select></label>${t.class ? `<label><span>Níveis</span><input type="number" min="1" max="20" value="${esc(t.levels)}" data-bt-levels></label><button type="button" data-bt-reroll title="Sortear outros talentos e magias"><i class="fas fa-dice" aria-hidden="true"></i> Sortear de novo</button>` : ""}` : ""}</div>
		<p class="trpg-hz-text">Os modelos são regra dos livros. Poder e níveis de classe são sugestão do sistema: a conta segue como as criaturas dos livros crescem com o ND.</p></details>`;
}
const footer = (s, ctx) => `<footer><label class="trpg-bt-count">Quantas <input type="number" min="1" max="30" value="${s.count}" data-bt-count></label><button type="button" data-bt-add><i class="fas fa-plus" aria-hidden="true"></i> Pôr no encontro</button><button type="button" data-bt-open><i class="fas fa-id-card" aria-hidden="true"></i> Abrir ficha</button><button type="button" class="is-main" data-bt-place${ctx.scene ? "" : ' disabled title="Abra uma cena primeiro"'}><i class="fas fa-location-dot" aria-hidden="true"></i> Pôr no mapa</button></footer>`;
const panel = (list, s, ctx, lib) => { const c = shown(list, s, lib); return c ? `<div class="trpg-bt-scroll">${creatureHTML(c, ctx.spellName).replace('<dl class="trpg-hz-facts">', () => `${tuneHTML(current(list, s), s, lib)}<dl class="trpg-hz-facts">`)}</div>${footer(s, ctx)}` : `<div class="trpg-bt-scroll"><p class="trpg-hz-empty">Mude a busca ou os filtros.</p></div>`; };

/** on: { open(creature), place(creature, count), drag(creature, event) } · ctx(): { scene, spellName } */
export function bindBestiary(root, list, s, ctx, on) {
	const $ = (q) => root.querySelector(q);
	const books = [...new Set(list.map(bookOf))];
	const options = (l, v) => l.map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${t}</option>`).join("");
	root.innerHTML = `<nav class="trpg-hz-tabs" role="tablist" aria-label="Bestiário"><button type="button" role="tab" data-bt-tab="list"><i class="fas fa-dragon" aria-hidden="true"></i> Criaturas</button><button type="button" role="tab" data-bt-tab="fight"><i class="fas fa-star" aria-hidden="true"></i> Encontro e XP <b data-bt-n></b></button>${on.npc ? '<button type="button" role="tab" data-bt-tab="npc"><i class="fas fa-user-plus" aria-hidden="true"></i> Gerar NPC</button>' : ""}</nav><div class="trpg-en-root"></div><div class="trpg-gn"></div><div class="trpg-hz-body trpg-bt-list"><div class="trpg-hz-side"><input type="search" data-bt-search value="${esc(s.q)}" placeholder="Buscar criatura" aria-label="Buscar criatura">
		<div class="trpg-bt-filters"><select data-bt-type aria-label="Tipo">${options([["", "Todos os tipos"], ...Object.entries(TYPES)], s.type)}</select><select data-bt-band aria-label="Nível de desafio">${options(BANDS, s.band)}</select>${books.length > 1 ? `<select data-bt-book aria-label="Livro">${options([["", "Todos os livros"], ...books.map((b) => [esc(b), esc(b)])], s.book)}</select>` : ""}</div>
		<ul class="trpg-hz-list"></ul></div><section class="trpg-hz-panel"></section></div>`;
	const draw = (keep = false) => { const y = $(".trpg-bt-list .trpg-hz-list").scrollTop; $(".trpg-bt-list .trpg-hz-list").innerHTML = rows(list, s); if (keep) $(".trpg-bt-list .trpg-hz-list").scrollTop = y; $(".trpg-bt-list .trpg-hz-panel").innerHTML = panel(list, s, ctx(), on.npc?.lib); };
	const tune = (patch, focus) => { const c = current(list, s), y = $(".trpg-bt-list .trpg-bt-scroll").scrollTop; s.tune = { ...NO_TUNE, ...(s.tune?.of === c.id ? s.tune : {}), of: c.id, ...patch }; s.tuneOpen = true; draw(true); $(".trpg-bt-list .trpg-bt-scroll").scrollTop = y; $(focus)?.focus({ preventScroll: true }); };
	const chosen = () => shown(list, s, on.npc?.lib);
	const fight = bindEncounter($(".trpg-en-root"), s, ctx, on);
	const gen = on.npc ? bindGenerator($(".trpg-gn"), on.npc.lib, s.gen, ctx, { ...on.npc, create: async (list, o) => { await on.npc.create(list, o); if (o.fight) { for (const n of list) if (n.uuid) s.foes.push({ name: n.name, cr: n.cr, count: 1, pct: 100, kind: "nenhum" }); fight.draw(); tabs(); } } }) : null;
	const tabs = () => {
		for (const b of root.querySelectorAll("[data-bt-tab]")) b.setAttribute("aria-selected", String(b.dataset.btTab === s.tab));
		const n = s.foes.reduce((t, f) => t + (Number(f.count) || 0), 0);
		$("[data-bt-n]").textContent = n || ""; $("[data-bt-n]").hidden = !n;
		$(".trpg-en-root").hidden = s.tab !== "fight"; $(".trpg-bt-list").hidden = s.tab !== "list"; $(".trpg-gn").hidden = s.tab !== "npc";
	};
	const busy = async (b, fn) => { b.disabled = true; try { await fn(); } finally { b.disabled = false; } };
	root.addEventListener("click", (ev) => {
		const b = ev.target.closest("button");
		if (!b) return;
		if (b.dataset.btTab) { s.tab = b.dataset.btTab; if (s.tab === "fight") fight.draw(); tabs(); }
		else if ("btAdd" in b.dataset) { addFoe(s, chosen(), s.count); fight.draw(); tabs(); b.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i> No encontro'; }
		else if (b.closest(".trpg-en-root")) setTimeout(tabs);
		else if (b.dataset.btPick) { s.id = b.dataset.btPick; draw(true); $(`[data-bt-pick="${s.id}"]`).focus(); }
		else if ("btReveal" in b.dataset) void busy(b, () => on.reveal(chosen()));
		else if ("btOpen" in b.dataset) void busy(b, () => on.open(chosen()));
		else if ("btPlace" in b.dataset) void busy(b, () => on.place(chosen(), s.count));
		else if (b.dataset.btPower) tune({ power: Number(b.dataset.btPower) }, `[data-bt-power="${b.dataset.btPower}"]`);
		else if ("btReroll" in b.dataset) tune({ seed: s.tune.seed + 1 }, "[data-bt-reroll]");
	});
	root.addEventListener("input", (ev) => {
		const d = ev.target.dataset;
		if ("btSearch" in d) { s.q = ev.target.value; draw(); }
		if ("btCount" in d) s.count = Math.max(1, Math.min(30, Math.floor(Number(ev.target.value)) || 1));
	});
	root.addEventListener("toggle", (ev) => { if (ev.target.classList?.contains("trpg-bt-tune")) s.tuneOpen = ev.target.open; }, true);
	root.addEventListener("change", (ev) => { const d = ev.target.dataset; if ("btClass" in d) return tune({ class: ev.target.value }, "[data-bt-class]"); if ("btModel" in d) return tune({ model: ev.target.value }, "[data-bt-model]"); if ("btEnergy" in d) return tune({ energy: ev.target.value }, "[data-bt-energy]"); if ("btLevels" in d) return tune({ levels: Math.max(1, Math.min(20, Math.trunc(Number(ev.target.value)) || 1)) }, "[data-bt-levels]"); if ("btType" in d) { s.type = ev.target.value; draw(); } if ("btBand" in d) { s.band = ev.target.value; draw(); } if ("btBook" in d) { s.book = ev.target.value; draw(); } });
	root.addEventListener("dragstart", (ev) => { const id = ev.target.closest?.("[data-bt-pick]")?.dataset.btPick; if (id) on.drag(id === current(list, s)?.id ? chosen() : list.find((c) => c.id === id), ev); }); // a escolhida vai com os ajustes
	draw(); tabs();
	$('[aria-current="true"]')?.scrollIntoView({ block: "center" });
	return { refresh: () => { draw(true); gen?.refresh(); if (!$(".trpg-en-root").contains(document.activeElement)) fight.draw(); tabs(); } };
}
