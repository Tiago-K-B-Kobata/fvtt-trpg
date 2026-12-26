/** Tela da conversão de ficha feita à mão. Só DOM: a janela real e o preview usam a mesma função. */
import { numberChanges, sheetNumbers } from "./converter.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const andList = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l.at(-1)}` : l[0] ?? "");

/** Dados do template a partir do resultado de convert(). */
export function converterContext(result, lib) {
	if (result.problem) return { problem: result.problem, groups: [], notes: [] };
	const count = {};
	for (const l of result.plan.levels) { const name = l.class ? lib.classes.find((c) => c.id === l.class).name : l.other; count[name] = (count[name] ?? 0) + 1; }
	const race = lib.races.find((r) => r.id === result.plan.race.id)?.name;
	const group = (kind, title, hint) => { const rows = result.rows.filter((r) => r.kind === kind); return rows.length ? [{ title, hint, rows }] : []; };
	return {
		summary: [race, ...Object.entries(count).map(([n, v]) => `${n} ${v}`)].filter(Boolean).join(", "),
		groups: [
			...group("fix", "Diferente do livro", "Marque o que deve ficar igual ao livro. Desmarcado, continua como a mesa combinou."),
			...group("auto", "Automatizar", "Estes talentos e habilidades passam a funcionar sozinhos. Se você já somou o bônus à mão em outro campo, desmarque ou apague o bônus antigo."),
		],
		notes: [
			...(race ? [] : ["Raça: o nome não está nos livros. Os valores da ficha continuam iguais."]),
			...(result.outside.length ? [`${andList(result.outside)}: fora dos livros. Os níveis contam, mas o assistente não sobe ${result.outside.length > 1 ? "nessas classes" : "nessa classe"}.`] : []),
			...(result.unknown.length ? [`Sem par nos livros (${result.unknown.length}): ${result.unknown.join(", ")}.`] : []),
		],
	};
}

/**
 * Liga a tela. `preview(ids)` devolve as fichas calculadas { before, after }; `onConfirm(ids)` grava; `onCancel` fecha.
 */
export function bindConverter(root, { preview, onConfirm, onCancel }) {
	const chosen = () => [...root.querySelectorAll("[data-row]:checked")].map((el) => el.dataset.row);
	const box = root.querySelector("[data-numbers]");
	const count = root.querySelector("[data-conv=numbers]");
	const draw = () => {
		if (!box) return;
		const { before, after } = preview(chosen());
		const list = numberChanges(sheetNumbers(before), sheetNumbers(after));
		box.innerHTML = `<h3>Números da ficha</h3>${list.length ? `<table><thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead><tbody>${list.map((n) => `<tr><th scope="row">${esc(n.label)}</th><td>${n.before}</td><td><strong>${n.after}</strong></td></tr>`).join("")}</tbody></table>` : `<p class="trpg-conv-hint">Nenhum número muda.</p>`}`;
		count.hidden = !list.length;
		count.textContent = `${list.length} ${list.length === 1 ? "número muda" : "números mudam"} na ficha: ver`;
	};
	root.addEventListener("change", (ev) => { ev.stopPropagation(); if (ev.target.matches("[data-row]")) draw(); });
	root.addEventListener("click", async (ev) => {
		const b = ev.target.closest("[data-conv]");
		if (!b) return;
		ev.preventDefault();
		if (b.dataset.conv === "cancel") return onCancel();
		if (b.dataset.conv === "numbers") return box.scrollIntoView({ block: "end", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
		b.disabled = true;
		try { await onConfirm(chosen()); } finally { if (b.isConnected) b.disabled = false; }
	});
	draw();
}
