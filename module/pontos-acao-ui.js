/** Faixa "Ponto de ação" no alto de "No seu turno": quantos tem e, ao abrir, no que gastar. Só DOM. */
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;

/**
 * @param {{points: number|null, options: object[], effects: {id,name}[], actions: string[], isGM: boolean, editable: boolean, open?: boolean}} v
 * @returns {string} vazio quando a ficha não usa pontos
 */
export function pointsHTML(v) {
	if (v?.points === null || v?.points === undefined) return "";
	const label = `${v.points} ${v.points === 1 ? "ponto" : "pontos"} de ação`;
	if (!v.editable) return `<p class="trpg-ap-none">${icon("fa-star")} ${label}</p>`;
	const pick = (o) => {
		if (o.id === "save" && v.effects.length > 1) return `<select data-ap-pick="effect" aria-label="Contra qual efeito">${v.effects.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join("")}</select>`;
		if (o.id === "action" && v.actions.length > 1) return `<select data-ap-pick="action" aria-label="Qual ação"><option value="std">Padrão</option><option value="move">Movimento</option></select>`;
		return "";
	};
	const row = (o) => { const { why } = o; return `<li class="${why ? "is-off" : ""}"><span class="trpg-ap-icon">${icon(o.icon)}</span><span class="trpg-ap-text"><strong>${esc(o.name)}</strong><small>${esc(why || o.text)}</small></span>${why ? "" : pick(o)}<button type="button" data-ap="${o.id}"${why ? " disabled" : ""} aria-label="Gastar 1 ponto: ${esc(o.name)}">Gastar</button></li>`; };
	return `<details class="trpg-ap"${v.open ? " open" : ""}><summary>${icon("fa-star")} <strong>${label}</strong><span class="trpg-ap-more">${v.points ? "Usar" : "Ver"}</span></summary>
		${v.points ? `<ul>${v.options.map(row).join("")}</ul>` : `<p class="trpg-ap-empty">Acabaram. O mestre dá mais por heroísmo, boa interpretação ou quando torce as regras contra você.</p>`}
		${v.isGM ? `<div class="trpg-ap-gm"><span>Mestre</span><button type="button" data-ap-give="-1"${v.points ? "" : " disabled"}>Tirar 1</button><button type="button" data-ap-give="1">Dar 1</button></div>` : ""}</details>`;
}

/**
 * Liga a faixa. `read()` devolve os dados atuais (relidos ao abrir: a última jogada muda sem redesenhar a ficha).
 */
export function bindPoints(box, { read, spend, give, onToggle }) {
	if (!box) return;
	box.addEventListener("click", async (ev) => {
		const b = ev.target.closest("[data-ap], [data-ap-give], .trpg-ap > summary");
		if (!b) return;
		ev.preventDefault();
		if (b.matches("summary")) {
			const open = !b.parentElement.open;
			onToggle?.(open);
			box.innerHTML = pointsHTML({ ...read(), open });
			return box.querySelector("summary")?.focus();
		}
		b.disabled = true;
		const li = b.closest("li");
		const choice = Object.fromEntries([...(li?.querySelectorAll("[data-ap-pick]") ?? [])].map((s) => [s.dataset.apPick, s.value]));
		if (b.dataset.ap) { if (await spend(b.dataset.ap, choice)) onToggle?.(false); else if (b.isConnected) b.disabled = false; } else await give(Number(b.dataset.apGive));
		if (box.isConnected) box.innerHTML = pointsHTML({ ...read(), open: !b.dataset.ap });
	});
	box.addEventListener("change", (ev) => ev.stopPropagation()); // as listas daqui não são campos da ficha
}
