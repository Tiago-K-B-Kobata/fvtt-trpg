/** Janela "Cópias das fichas". Só HTML: a janela real e o preview usam a mesma função. */
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const sheetsOf = (n) => `${n} ${n === 1 ? "ficha" : "fichas"}`;
const WHY = { update: (s) => `Antes de atualizar${s.version ? ` (versão ${s.version})` : ""}`, restore: () => "Antes de voltar uma ficha", manual: () => "Guardada pelo mestre" };

function reportHTML(r) {
	const quiet = r.compared ? `Nenhum número mudou ${r.compared === 1 ? "na ficha comparada" : `nas ${r.compared} fichas comparadas`}.` : "Da próxima atualização em diante, os números que mudarem aparecem aqui.";
	return `<section class="trpg-copies-report">
		<p class="trpg-copies-lead">O sistema foi atualizado da versão ${esc(r.from)} para a ${esc(r.to)}. Antes disso, ${r.total === 1 ? "a ficha foi copiada" : `as ${r.total} fichas foram copiadas`}.</p>
		${r.failed.length ? `<p class="trpg-copies-problem" role="alert">${icon("fa-triangle-exclamation")} Não deu para converter: ${esc(r.failed.join(", "))}. ${r.failed.length === 1 ? "Essa ficha continua como estava" : "Essas fichas continuam como estavam"}.</p>` : ""}
		${r.sheets.length ? `<h3>Números que mudaram</h3><ul>${r.sheets.map((s) => `<li><strong>${esc(s.name)}</strong><span>${s.changes.map((c) => `<span class="trpg-copies-change">${esc(c.label)} ${esc(c.before)} ${icon("fa-arrow-right")} <b>${esc(c.after)}</b></span>`).join("")}</span></li>`).join("")}</ul>` : `<p class="trpg-copies-hint">${quiet}</p>`}
	</section>`;
}

/** @param {{report?: object, sets: {id, at, reason, version, copies: {id, name, img}[]}[]}} v */
export function copiesHTML({ report = null, sets = [] }) {
	const set = (s, i) => `<details class="trpg-copies-set"${i ? "" : " open"}><summary><span><strong>${new Date(s.at).toLocaleString("pt-BR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</strong><small>${esc(WHY[s.reason]?.(s) ?? "")}, ${sheetsOf(s.copies.length)}</small></span><button type="button" data-copy-drop="${esc(s.id)}" title="Apagar estas cópias" aria-label="Apagar estas cópias">${icon("fa-trash")}</button></summary>
		<ul>${s.copies.map((c) => `<li><img src="${esc(c.img)}" alt=""><span>${esc(c.name)}</span><button type="button" data-copy-restore="${esc(c.id)}">${icon("fa-rotate-left")} Voltar a esta</button></li>`).join("")}</ul></details>`;
	return `<div class="trpg-copies">${report ? reportHTML(report) : ""}
		<h3>Cópias guardadas</h3>
		${sets.length ? sets.map(set).join("") : `<p class="trpg-copies-hint">Nenhuma cópia ainda. O sistema guarda uma sozinho antes de cada atualização, e você pode guardar quando quiser.</p>`}
	</div>
	<footer class="trpg-conv-foot"><button type="button" data-copy-now>${icon("fa-copy")} Guardar cópia agora</button><button type="button" class="is-main" data-copy-close>Fechar</button></footer>`;
}
