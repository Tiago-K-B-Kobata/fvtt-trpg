/** Bloco "Diário" da aba História. Só DOM: a ficha e o preview usam a mesma função. */
import { textOf } from "./diario.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const ICONS = { note: "fa-feather-pointed", level: "fa-arrow-up", xp: "fa-star", money: "fa-coins", item: "fa-box-open", fall: "fa-heart-crack", dead: "fa-skull", up: "fa-heart-pulse", fight: "fa-khanda", rest: "fa-campground", ally: "fa-paw" };
const FILTERS = { "": ["Tudo"], note: ["Minhas notas", "note"], fight: ["Combate", "fight", "fall", "dead", "up"], gear: ["Itens e dinheiro", "item", "money"], level: ["Nível e XP", "level", "xp"] };
export const FIRST = 6;

const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
function dayName(t, now) {
	const days = Math.round((midnight(now) - midnight(t)) / 86400000);
	if (days === 0) return "Hoje";
	if (days === 1) return "Ontem";
	const d = new Date(t);
	return d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}

/**
 * @param {{entries: object[], editable?: boolean, shown?: number, kind?: string, draft?: string, editing?: string, now?: number, key?: string}} v
 * `editing` = id da linha aberta para corrigir; `key` = sufixo dos ids do HTML (o foco volta ao campo quando a ficha se redesenha).
 */
export function diaryHTML({ entries, editable = false, shown = FIRST, kind = "", draft = "", editing = "", editText = null, now = Date.now(), key = "", auto = true }) {
	if (!entries.length && !editable) return "";
	const [, ...kinds] = FILTERS[kind] ?? FILTERS[""];
	const list = kinds.length ? entries.filter((e) => kinds.includes(e.k)) : entries;
	const row = (e) => {
		const time = new Date(e.t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
		if (editable && e.id === editing) return `<li class="trpg-diary-row is-editing" data-diary-id="${esc(e.id)}">${icon(ICONS[e.k])}<textarea id="diary-edit-${esc(key)}" rows="2" maxlength="2000" aria-label="Corrigir linha do diário">${esc(editText ?? textOf(e))}</textarea><span class="trpg-diary-tools"><button type="button" data-diary="save">Salvar</button><button type="button" data-diary="cancel" title="Cancelar" aria-label="Cancelar">${icon("fa-xmark")}</button></span></li>`;
		return `<li class="trpg-diary-row is-${esc(e.k)}" data-diary-id="${esc(e.id)}">${icon(ICONS[e.k] ?? "fa-circle")}<p>${esc(textOf(e))}</p>${editable ? `<span class="trpg-diary-tools"><button type="button" data-diary="edit" title="Corrigir" aria-label="Corrigir esta linha">${icon("fa-pencil")}</button><button type="button" data-diary="erase" title="Apagar" aria-label="Apagar esta linha">${icon("fa-trash")}</button></span>` : "<span></span>"}<time datetime="${new Date(e.t).toISOString()}">${time}</time></li>`;
	};
	const days = [];
	for (const e of list.slice(0, shown)) { const d = dayName(e.t, now); if (days.at(-1)?.d !== d) days.push({ d, rows: [] }); days.at(-1).rows.push(row(e)); }
	const rest = list.length - shown;
	return `<section class="trpg-panel trpg-diary" aria-label="Diário">
		<div class="trpg-section-bar"><span>Diário</span>${entries.length > FIRST ? `<select data-diary-kind aria-label="Mostrar no diário">${Object.entries(FILTERS).map(([id, [name]]) => `<option value="${id}"${id === kind ? " selected" : ""}>${name}</option>`).join("")}</select>` : ""}</div>
		${editable ? `<div class="trpg-diary-new"><textarea id="diary-new-${esc(key)}" rows="1" maxlength="2000" placeholder="O que aconteceu? (Ctrl+Enter anota)" aria-label="Escrever no diário">${esc(draft)}</textarea><button type="button" data-diary="write"${draft.trim() ? "" : " disabled"}>${icon("fa-feather-pointed")} Anotar</button></div>` : ""}
		${days.map(({ d, rows }) => `<h4>${d}</h4><ul>${rows.join("")}</ul>`).join("")}
		${!list.length ? `<p class="trpg-diary-empty">${entries.length ? "Nada deste tipo ainda." : auto ? "Nível, XP, dinheiro, itens e combates entram aqui sozinhos." : "Escreva aqui o que aconteceu nas aventuras."}</p>` : ""}
		${rest > 0 ? `<button type="button" class="trpg-diary-more" data-diary="more">Mostrar mais antigos (${rest})</button>` : ""}
	</section>`;
}

/**
 * Liga o bloco. `state` ({ shown, kind, draft, editing, editText }) é guardado por quem chama, para sobreviver ao redesenho da ficha.
 * @param {HTMLElement} box @param {object} state
 * @param {{write: (t: string) => any, rewrite: (id: string, t: string) => any, erase: (id: string, ev: Event) => any, redraw: () => void}} on
 */
export function bindDiary(box, state, on) {
	if (!box) return;
	const $ = (s) => box.querySelector(s);
	const write = async () => {
		const text = state.draft ?? "";
		if (!text.trim()) return;
		state.draft = "";
		try { await on.write(text); } catch (err) { state.draft = text; throw err; }
	};
	const save = async (id) => { const text = $(".is-editing textarea").value; state.editing = ""; if (!(await on.rewrite(id, text))) on.redraw(); };
	box.addEventListener("input", (ev) => {
		if (ev.target.closest(".is-editing")) state.editText = ev.target.value; // a ficha pode se redesenhar no meio
		if (!ev.target.closest(".trpg-diary-new")) return;
		state.draft = ev.target.value;
		$("[data-diary=write]").disabled = !state.draft.trim();
	});
	// Nada daqui pertence ao formulário da ficha
	box.addEventListener("change", (ev) => {
		ev.stopPropagation();
		if (ev.target.matches("[data-diary-kind]")) { Object.assign(state, { kind: ev.target.value, shown: FIRST }); on.redraw(); }
	});
	box.addEventListener("keydown", (ev) => {
		const id = ev.target.closest("[data-diary-id]")?.dataset.diaryId;
		if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ev.target.matches("textarea")) { ev.preventDefault(); void (id ? save(id) : write()); }
		if (ev.key === "Escape" && state.editing) { ev.preventDefault(); ev.stopPropagation(); state.editing = ""; on.redraw(); }
	});
	box.addEventListener("click", async (ev) => {
		const b = ev.target.closest("[data-diary]");
		if (!b) return;
		ev.preventDefault();
		const id = b.closest("[data-diary-id]")?.dataset.diaryId;
		const act = b.dataset.diary;
		if (act === "write") return write();
		if (act === "save") return save(id);
		if (act === "erase") return on.erase(id, ev);
		if (act === "more") state.shown = (state.shown ?? FIRST) + 24;
		if (act === "edit") Object.assign(state, { editing: id, editText: null });
		if (act === "cancel") state.editing = "";
		on.redraw();
		if (act === "edit") $(".is-editing textarea")?.focus();
	});
}
