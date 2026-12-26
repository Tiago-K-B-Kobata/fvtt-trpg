/** Aba "Encontro" da janela Bestiário: inimigos, quem participa, XP, tesouro e pôr no mapa. */
import { crOf, encounter } from "./encontro.js";
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n) => Math.round(n).toLocaleString("pt-BR");
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const SAY = { "fácil": "Fácil para este grupo", "na medida": "Na medida para este grupo", "difícil": "Difícil para este grupo", mortal: "Pode matar este grupo" };

export function summaryHTML(s, party, table) {
	const e = encounter(s.foes, party.filter((p) => !s.out.has(p.uuid)), table);
	const cut = e.rows.filter((r) => r.cut < 100);
	return `<p>${e.danger ? `<strong class="trpg-en-danger" data-danger="${e.danger}">${SAY[e.danger]}</strong> <small>(estimativa: o livro só compara um inimigo por vez)</small>` : "Junte inimigos e marque quem participa."}</p>
		<p>${e.each || e.total ? `<b>${fmt(e.each)} XP</b> para cada um, ${fmt(e.total)} no total.` : s.foes.length ? "Este encontro não rende XP." : ""}${cut.length ? ` ${esc(cut.map((r) => r.name || "Inimigo").join(", "))}: ${cut.every((r) => !r.cut) ? "fraco demais, sem XP" : "XP reduzido"}.` : ""}</p>`;
}
export function encounterHTML(s, { party, table, scene }) {
	const here = party.filter((p) => !s.out.has(p.uuid));
	const e = encounter(s.foes, here, table);
	return `<div class="trpg-en"><section><h3>Inimigos e desafios</h3>
		<div class="trpg-loot-from"><button type="button" data-en-load="combat">${icon("fa-hand-fist")} Do combate</button><button type="button" data-en-load="targets">${icon("fa-bullseye")} Marcados (T)</button><button type="button" data-en-load="new">${icon("fa-plus")} Outro</button></div>
		${s.foes.length ? `<ul class="trpg-en-foes">${s.foes.map((f, i) => `<li data-en-foe="${i}"><input type="text" data-f="name" value="${esc(f.name)}" title="${esc(f.name)}" placeholder="Inimigo ou desafio" aria-label="Nome">
			<label>ND <input type="text" inputmode="decimal" data-f="cr" value="${esc(f.cr)}"></label><label>${icon("fa-xmark")} <input type="number" min="1" max="99" data-f="count" value="${esc(f.count)}" aria-label="Quantos"></label><label title="Seu ajuste para este inimigo: 100% é o normal">XP <input type="number" min="0" max="1000" step="10" data-f="pct" value="${esc(f.pct ?? 100)}"> %</label>
			<output data-en-xp>${fmt(e.rows[i].xp)} XP</output><button type="button" data-en-drop title="Tirar" aria-label="Tirar ${esc(f.name)}">${icon("fa-trash")}</button></li>`).join("")}</ul>` : `<p class="trpg-hz-empty">Escolha criaturas na aba Criaturas e clique em “Pôr no encontro”, ou traga do combate. Desafio sem luta também rende XP: use “Outro” e dê um ND.</p>`}
	</section><section><h3>Quem participou</h3>
		${party.length ? `<ul class="trpg-en-party">${party.map((p) => `<li><label><input type="checkbox" data-en-in="${esc(p.uuid)}"${s.out.has(p.uuid) ? "" : " checked"}> <span>${esc(p.name)}</span> <small>${p.level}º nível</small></label></li>`).join("")}</ul>` : `<p class="trpg-hz-empty">Nenhum personagem de jogador neste mundo ainda.</p>`}</section></div>
	<footer class="trpg-en-foot"><div data-en-summary>${summaryHTML(s, party, table)}</div><div class="trpg-en-acts"><button type="button" data-en-place${scene && s.foes.some((f) => f.id) ? "" : " disabled"} title="Só as criaturas escolhidas no Bestiário">${icon("fa-location-dot")} Pôr no mapa</button><button type="button" data-en-loot${s.foes.length ? "" : " disabled"}>${icon("fa-gem")} Sortear tesouro</button><button type="button" class="is-main" data-en-give${e.each ? "" : " disabled"}>${icon("fa-star")} Dar XP</button></div></footer>`;
}

/** on: { load(kind), give(each, uuids), loot(foes), placeAll(foes) } */
export function bindEncounter(root, s, ctx, on) {
	const draw = () => { root.innerHTML = encounterHTML(s, ctx()); };
	const busy = async (b, fn) => { b.disabled = true; try { await fn(); } finally { if (b.isConnected) b.disabled = false; } };
	const live = () => { const { party, table } = ctx(); const e = encounter(s.foes, party.filter((p) => !s.out.has(p.uuid)), table); root.querySelector("[data-en-summary]").innerHTML = summaryHTML(s, party, table); root.querySelectorAll("[data-en-xp]").forEach((o, i) => { o.textContent = `${fmt(e.rows[i].xp)} XP`; }); root.querySelector("[data-en-give]").disabled = !e.each; };
	root.addEventListener("click", (ev) => {
		const b = ev.target.closest("button");
		if (!b) return;
		const d = b.dataset;
		if (d.enLoad) { if (d.enLoad === "new") s.foes.push({ name: "", cr: 1, count: 1, pct: 100 }); else { const l = on.load(d.enLoad); if (l?.length) s.foes = l; } draw(); if (d.enLoad === "new") [...root.querySelectorAll('[data-f="name"]')].at(-1).focus(); }
		else if ("enDrop" in d) { s.foes.splice(Number(b.closest("[data-en-foe]").dataset.enFoe), 1); draw(); }
		else if ("enPlace" in d) void busy(b, () => on.placeAll(s.foes.filter((f) => f.id)));
		else if ("enLoot" in d) on.loot(s.foes);
		else if ("enGive" in d) void busy(b, async () => { const { party, table } = ctx(); const here = party.filter((p) => !s.out.has(p.uuid)); if (await on.give(encounter(s.foes, here, table), here)) { s.foes = []; draw(); } });
	});
	root.addEventListener("input", (ev) => {
		const t = ev.target;
		if (t.dataset.f) { s.foes[Number(t.closest("[data-en-foe]").dataset.enFoe)][t.dataset.f] = t.value; live(); }
		if (t.dataset.enIn) { t.checked ? s.out.delete(t.dataset.enIn) : s.out.add(t.dataset.enIn); live(); }
	});
	draw();
	return { draw };
}
/** Põe uma criatura do Bestiário no encontro; repetida soma. */
export function addFoe(s, c, count = 1) {
	const same = s.foes.find((f) => f.id === c.id);
	if (same) same.count = Number(same.count) + count; else s.foes.push({ id: c.id, name: c.name, cr: c.crLabel, count, pct: 100, kind: c.treasure });
}
export { crOf };
