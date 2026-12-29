/** Bloco "Notas do mestre" da aba História: só HTML e DOM. */
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const day = (t) => new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
export const newNotes = () => ({ list: null, draft: "", editing: "", editText: "", asking: "" });

/** players: nomes de quem joga com a ficha. */
export function notesHTML(s, players = []) {
	const who = players.join(" e ") || "ninguém";
	const row = (n) => s.editing === n.id ? `<li class="is-editing" data-gm-id="${esc(n.id)}"><textarea aria-label="Mudar a nota">${esc(s.editText)}</textarea><div><button type="button" data-gm="save">${icon("fa-check")} Salvar</button><button type="button" data-gm="cancel">Cancelar</button></div></li>`
		: `<li data-gm-id="${esc(n.id)}"><p>${esc(n.text).replace(/\n/g, "<br>")}</p><div>${n.shown ? `<span>${icon("fa-eye")} Revelada em ${day(n.shown)}</span>` : s.asking === n.id ? `<span>Mostrar a ${esc(who)}? Não dá para desfazer.</span><button type="button" class="is-main" data-gm="reveal">Revelar</button><button type="button" data-gm="cancel">Não</button>`
			: `<button type="button" data-gm="ask"${players.length ? "" : ' disabled title="Nenhum jogador controla esta ficha"'}>${icon("fa-eye")} Revelar ao jogador</button>`}${s.asking === n.id ? "" : `<button type="button" class="is-icon" data-gm="edit" title="Mudar" aria-label="Mudar a nota">${icon("fa-pen")}</button><button type="button" class="is-icon" data-gm="drop" title="Apagar" aria-label="Apagar a nota">${icon("fa-trash")}</button>`}</div></li>`;
	return `<section class="trpg-gmnotes"><div class="trpg-section-bar">Notas do mestre <small>só você vê; o jogador não acha nem no código da página</small></div>
		<div class="trpg-gmnotes-new"><textarea data-gm-draft rows="1" placeholder="Ex.: a espada dele é amaldiçoada" aria-label="Nova nota do mestre">${esc(s.draft)}</textarea><button type="button" data-gm="add"${s.draft.trim() ? "" : " disabled"}>${icon("fa-plus")} Anotar</button></div>
		${s.list === null ? '<p class="trpg-gmnotes-empty">Abrindo…</p>' : s.list.length ? `<ul>${s.list.map(row).join("")}</ul>` : '<p class="trpg-gmnotes-empty">Nada anotado sobre este personagem.</p>'}</section>`;
}
/** on: { read(), add(text), edit(id, text), drop(id, ev), reveal(id), fail(err) }, todos devolvem a lista nova. */
export function bindNotes(box, s, players, on) {
	const $ = (q) => box.querySelector(q), draw = (focus) => { box.innerHTML = notesHTML(s, players()); if (focus) $(focus)?.focus(); };
	const run = async (fn, focus) => { for (const b of box.querySelectorAll("button")) b.disabled = true; try { const l = await fn(); if (Array.isArray(l)) s.list = l; } catch (err) { on.fail(err); } if (box.isConnected) draw(focus); };
	const write = () => run(async () => { const l = await on.add(s.draft); s.draft = ""; return l; }, "[data-gm-draft]");
	const save = (id) => run(async () => { const l = await on.edit(id, s.editText); s.editing = ""; return l; }, `[data-gm-id="${id}"] [data-gm=edit]`);
	box.addEventListener("input", (ev) => { ev.stopPropagation(); if ("gmDraft" in ev.target.dataset) { s.draft = ev.target.value; $("[data-gm=add]").disabled = !s.draft.trim(); } else if (ev.target.closest(".is-editing")) s.editText = ev.target.value; });
	box.addEventListener("change", (ev) => ev.stopPropagation()); // nada daqui pertence ao formulário da ficha
	box.addEventListener("keydown", (ev) => {
		const id = ev.target.closest("[data-gm-id]")?.dataset.gmId;
		if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ev.target.matches("textarea")) { ev.preventDefault(); void (id ? save(id) : s.draft.trim() && write()); }
		if (ev.key === "Escape" && (s.editing || s.asking)) { ev.preventDefault(); ev.stopPropagation(); s.editing = s.asking = ""; draw(id ? `[data-gm-id="${id}"] button` : ""); }
	});
	box.addEventListener("click", (ev) => {
		const b = ev.target.closest("[data-gm]"); if (!b) return; ev.preventDefault(); const id = b.closest("[data-gm-id]")?.dataset.gmId, at = `[data-gm-id="${id}"]`;
		switch (b.dataset.gm) {
			case "add": return void write();
			case "ask": s.asking = id; s.editing = ""; return draw(`${at} [data-gm=cancel]`);
			case "cancel": s.asking = s.editing = ""; return draw(`${at} button`);
			case "edit": s.editing = id; s.asking = ""; s.editText = s.list.find((n) => n.id === id).text; return draw(`${at} textarea`);
			case "save": return void save(id);
			case "drop": return void run(() => on.drop(id, ev), "[data-gm-draft]");
			case "reveal": return void run(async () => { s.asking = ""; return on.reveal(id); }, `${at} [data-gm=edit]`);
		}
	});
	draw();
	// Busca de novo a cada redesenho da ficha, mas só mexe na tela se algo mudou: quem está digitando não perde o cursor
	void (async () => { try { const l = await on.read(); if (JSON.stringify(l) === JSON.stringify(s.list)) return; const at = document.activeElement?.matches?.("[data-gm-draft]") && box.contains(document.activeElement); s.list = l; if (box.isConnected) draw(at ? "[data-gm-draft]" : ""); } catch (err) { s.list ??= []; on.fail(err); if (box.isConnected) draw(); } })();
}
