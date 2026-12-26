/** Janela "Consulta rápida": busca e filtro. HTML e DOM; a janela real e o preview usam as mesmas funções. */
import { GROUPS, search } from "./consulta.js";
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function lookupList(q, group) {
	const hit = search(q, group);
	if (!hit.length) return `<p class="trpg-hz-empty">Nada com “${esc(q)}”. Tente uma palavra só, como “flanco” ou “morte”.</p>`;
	const head = (g) => (q || group ? "" : `<h3>${GROUPS[g]}</h3>`);
	return hit.map((e, i) => `${hit[i - 1]?.group === e.group ? "" : head(e.group)}<div class="trpg-cq-item"><strong>${esc(e.name)}</strong>${q && !group ? ` <small>${GROUPS[e.group]}</small>` : ""}<p>${esc(e.text)}${e.page ? ` <small>p. ${e.page}</small>` : ""}</p></div>`).join("");
}
export function bindLookup(root, q = "") {
	let group = "";
	root.innerHTML = `<div class="trpg-cq-top"><input type="search" value="${esc(q)}" placeholder="O que você quer saber? Flanco, agarrar, CA…" aria-label="Buscar regra"><select aria-label="Assunto"><option value="">Tudo</option>${Object.entries(GROUPS).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></div><div class="trpg-cq-list" aria-live="polite"></div>`;
	const box = root.querySelector("input"), list = root.querySelector(".trpg-cq-list");
	const draw = () => { list.innerHTML = lookupList(box.value.trim(), group); list.scrollTop = 0; };
	box.addEventListener("input", draw);
	root.querySelector("select").addEventListener("change", (ev) => { group = ev.target.value; draw(); });
	draw(); box.focus();
}
