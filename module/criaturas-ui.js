/** Janela do Bestiário: só HTML e DOM (a janela real e o preview usam as mesmas funções). Desenho da janela Perigos. */
import { ABILITY, TREASURE, attackText, findCreatures } from "./criaturas.js";
import { addFoe, bindEncounter } from "./encontro-ui.js";
import { SKILL_NAMES } from "./livros.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);
const metres = (n) => `${String(n).replace(".", ",")}m`;
export const TYPES = { animal: "Animal", construto: "Construto", espirito: "Espírito", humanoid: "Humanoide", monstro: "Monstro", mortoVivo: "Morto-vivo" };
const SIZE = { tiny: "Mínimo", sm: "Pequeno", med: "Médio", lg: "Grande", huge: "Enorme", grg: "Descomunal", colossal: "Colossal" };
const BANDS = [["", "Todos os ND"], ["0-1", "ND até 1"], ["2-4", "ND 2 a 4"], ["5-9", "ND 5 a 9"], ["10-99", "ND 10 ou mais"]];
export const newState = () => ({ tab: "list", q: "", type: "", band: "", book: "", id: "", count: 1, foes: [], out: new Set() });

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
	const line = (l) => l.map(attackText).map(esc).join(" <i>e</i> ");
	const one = c.attacks.filter((a) => !a.multi && !a.ranged), many = c.attacks.filter((a) => a.multi && !a.ranged), far = c.attacks.filter((a) => a.ranged);
	const sp = c.spells ? [...new Set(c.spells.list)].map(spellName).concat((c.spells.free ?? []).map((id) => `${spellName(id)} (à vontade)`)).join(", ") : "";
	return `<h3>${esc(c.name)}</h3><p class="trpg-bt-line"><b>ND ${esc(c.crLabel)}</b> ${TYPES[c.type]} ${c.level}, ${SIZE[c.size]}${c.reach ? ` (${esc(c.reach)})` : ""}, ${esc(c.align)}</p>
		<div class="trpg-bt-nums">${[["CA", c.ac], ["PV", c.hp], ["Fort", signed(c.saves.fortitude)], ["Ref", signed(c.saves.reflex)], ["Von", signed(c.saves.will)], ["Inic.", signed(c.init)], ["Perc.", signed(c.perception)]].map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join("")}</div>
		<dl class="trpg-hz-facts">
			${fact("Ataque", line(one))}${fact("Ataque múltiplo", line(many))}${fact("À distância", far.map(attackText).map(esc).join(" <i>ou</i> "))}
			${fact("Deslocamento", move)}${fact("Defesas", esc(guard))}${fact("Sentidos", esc(c.senses))}
			${fact("Habilidades", Object.keys(ABILITY).map((k) => `${k[0].toUpperCase()}${k.slice(1)} ${c.abilities[k] ?? "–"}`).join(", "))}
			${fact("Perícias", Object.entries(c.skills).map(([k, v]) => `${esc(SKILL_NAMES[k])} ${signed(v)}`).join(", "))}${fact("Magias", sp ? `${esc(sp)}${c.spells.pm ? `. ${c.spells.pm} PM` : ""}` : "")}
			${fact("Equipamento", esc(c.gear))}${fact("Tesouro", TREASURE[c.treasure])}
			${c.specials.map((x) => fact(esc(x.name), `<span class="trpg-bt-text">${esc(x.text)}</span>`)).join("")}
		</dl><p class="trpg-hz-source">${esc(c.bookName ?? "Módulo Básico")}${c.page ? `, p. ${c.page}` : ""}. Arraste o nome da lista para o mapa, ou use os botões. A ficha fica só com o mestre.</p>`;
}
const footer = (s, ctx) => `<footer><label class="trpg-bt-count">Quantas <input type="number" min="1" max="30" value="${s.count}" data-bt-count></label><button type="button" data-bt-add><i class="fas fa-plus" aria-hidden="true"></i> Pôr no encontro</button><button type="button" data-bt-open><i class="fas fa-id-card" aria-hidden="true"></i> Abrir ficha</button><button type="button" class="is-main" data-bt-place${ctx.scene ? "" : ' disabled title="Abra uma cena primeiro"'}><i class="fas fa-location-dot" aria-hidden="true"></i> Pôr no mapa</button></footer>`;
const panel = (list, s, ctx) => { const c = current(list, s); return c ? `<div class="trpg-bt-scroll">${creatureHTML(c, ctx.spellName)}</div>${footer(s, ctx)}` : `<div class="trpg-bt-scroll"><p class="trpg-hz-empty">Mude a busca ou os filtros.</p></div>`; };

/** on: { open(creature), place(creature, count), drag(creature, event) } · ctx(): { scene, spellName } */
export function bindBestiary(root, list, s, ctx, on) {
	const $ = (q) => root.querySelector(q);
	const books = [...new Set(list.map(bookOf))];
	const options = (l, v) => l.map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${t}</option>`).join("");
	root.innerHTML = `<nav class="trpg-hz-tabs" role="tablist" aria-label="Bestiário"><button type="button" role="tab" data-bt-tab="list"><i class="fas fa-dragon" aria-hidden="true"></i> Criaturas</button><button type="button" role="tab" data-bt-tab="fight"><i class="fas fa-star" aria-hidden="true"></i> Encontro e XP <b data-bt-n></b></button></nav><div class="trpg-en-root"></div><div class="trpg-hz-body"><div class="trpg-hz-side"><input type="search" data-bt-search value="${esc(s.q)}" placeholder="Buscar criatura" aria-label="Buscar criatura">
		<div class="trpg-bt-filters"><select data-bt-type aria-label="Tipo">${options([["", "Todos os tipos"], ...Object.entries(TYPES)], s.type)}</select><select data-bt-band aria-label="Nível de desafio">${options(BANDS, s.band)}</select>${books.length > 1 ? `<select data-bt-book aria-label="Livro">${options([["", "Todos os livros"], ...books.map((b) => [esc(b), esc(b)])], s.book)}</select>` : ""}</div>
		<ul class="trpg-hz-list"></ul></div><section class="trpg-hz-panel"></section></div>`;
	const draw = (keep = false) => { const y = $(".trpg-hz-list").scrollTop; $(".trpg-hz-list").innerHTML = rows(list, s); if (keep) $(".trpg-hz-list").scrollTop = y; $(".trpg-hz-panel").innerHTML = panel(list, s, ctx()); };
	const fight = bindEncounter($(".trpg-en-root"), s, ctx, on);
	const tabs = () => {
		for (const b of root.querySelectorAll("[data-bt-tab]")) b.setAttribute("aria-selected", String(b.dataset.btTab === s.tab));
		const n = s.foes.reduce((t, f) => t + (Number(f.count) || 0), 0);
		$("[data-bt-n]").textContent = n || ""; $("[data-bt-n]").hidden = !n;
		$(".trpg-en-root").hidden = s.tab !== "fight"; $(".trpg-hz-body").hidden = s.tab !== "list";
	};
	const busy = async (b, fn) => { b.disabled = true; try { await fn(); } finally { b.disabled = false; } };
	root.addEventListener("click", (ev) => {
		const b = ev.target.closest("button");
		if (!b) return;
		if (b.dataset.btTab) { s.tab = b.dataset.btTab; if (s.tab === "fight") fight.draw(); tabs(); }
		else if ("btAdd" in b.dataset) { addFoe(s, current(list, s), s.count); fight.draw(); tabs(); b.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i> No encontro'; }
		else if (b.closest(".trpg-en-root")) setTimeout(tabs);
		else if (b.dataset.btPick) { s.id = b.dataset.btPick; draw(true); $(`[data-bt-pick="${s.id}"]`).focus(); }
		else if ("btOpen" in b.dataset) void busy(b, () => on.open(current(list, s)));
		else if ("btPlace" in b.dataset) void busy(b, () => on.place(current(list, s), s.count));
	});
	root.addEventListener("input", (ev) => {
		const d = ev.target.dataset;
		if ("btSearch" in d) { s.q = ev.target.value; draw(); }
		if ("btCount" in d) s.count = Math.max(1, Math.min(30, Math.floor(Number(ev.target.value)) || 1));
	});
	root.addEventListener("change", (ev) => { const d = ev.target.dataset; if ("btType" in d) { s.type = ev.target.value; draw(); } if ("btBand" in d) { s.band = ev.target.value; draw(); } if ("btBook" in d) { s.book = ev.target.value; draw(); } });
	root.addEventListener("dragstart", (ev) => { const id = ev.target.closest?.("[data-bt-pick]")?.dataset.btPick; if (id) on.drag(list.find((c) => c.id === id), ev); });
	draw(); tabs();
	$('[aria-current="true"]')?.scrollIntoView({ block: "center" });
	return { refresh: () => { draw(true); if (!$(".trpg-en-root").contains(document.activeElement)) fight.draw(); tabs(); } };
}
