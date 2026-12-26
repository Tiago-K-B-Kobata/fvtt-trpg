/** Tela "Importar do Roll20". Só DOM: a janela real e o preview usam a mesma função. */
import { buildSheet, propose } from "./roll20.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const SECTIONS = [["talento", "Talentos"], ["habilidade", "Habilidades de classe"], ["raca", "Raça"], ["magia", "Magias"], ["arma", "Armas e proteções"], ["item", "Itens"], ["pericia", "Ofícios e conhecimentos"], ["extra", "O livro também dá"]];
const HINTS = { extra: "Sua classe, raça ou nível dá isto, mas a ficha do Roll20 não citava. Desmarque o que não quiser." };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function choices(r) {
	const opt = (value, label) => `<option value="${esc(value)}"${value === r.pick ? " selected" : ""}>${esc(label)}</option>`;
	const near = r.options.length ? `<optgroup label="${r.section === "pericia" ? "No sistema" : "Parecidos no livro"}">${r.options.map((o) => opt(o.id, o.name)).join("")}</optgroup>` : "";
	const plain = r.section === "pericia" ? "Não trazer" : r.section === "arma" || r.section === "item" ? "Item próprio" : "Só o texto";
	return `<select data-pick="${esc(r.id)}" aria-label="${esc(r.name)}: o que usar">${opt("", plain)}${r.section === "pericia" ? "" : opt("skip", "Não trazer")}${near}</select>`;
}
const rowHTML = (r) => (r.section === "extra"
	? `<li><label class="trpg-r20-extra"><input type="checkbox" data-pick="${esc(r.id)}" value="${esc(r.id)}"${r.pick ? " checked" : ""}> <span>${esc(r.name)}</span></label></li>`
	: `<li class="${r.check ? "is-check" : ""}"><span class="trpg-r20-name"><b>${esc(r.name)}</b>${r.check && !r.pick && r.options[0] ? `<small>Parecido: ${esc(r.options.slice(0, 2).map((o) => o.name).join(", "))}</small>` : r.note && r.pick === "skip" ? `<small>${esc(r.note)}</small>` : r.from ? `<small>de "${esc(r.from)}"</small>` : r.text?.trim() ? `<small title="${esc(r.text.slice(0, 600))}">${esc(r.text.replace(/\s+/g, " ").slice(0, 90))}${r.text.length > 90 ? "…" : ""}</small>` : ""}</span>${choices(r)}</li>`);

function sectionHTML(id, title, rows, open) {
	const book = rows.filter((r) => r.pick && r.pick !== "skip").length;
	const text = rows.filter((r) => !r.pick).length;
	const count = id === "extra" ? `${book} de ${rows.length}` : [book ? `${book} do livro` : "", text ? (id === "pericia" ? `${text} sem par` : id === "arma" || id === "item" ? plural(text, "próprio", "próprios") : `${text} só texto`) : "", rows.length - book - text ? `${rows.length - book - text} não ${rows.length - book - text === 1 ? "vem" : "vêm"}` : ""].filter(Boolean).join(", ");
	return `<details class="trpg-r20-group" data-group="${id}"${open ? " open" : ""}><summary><span>${title}</span><small>${count}</small></summary>${HINTS[id] ? `<p class="trpg-r20-hint">${HINTS[id]}</p>` : ""}<ul>${rows.map(rowHTML).join("")}</ul></details>`;
}

/** @param {{p: object, numbers: object[], off: Set<string>, open: Set<string>, avatar?: string, races: object[], classes: object[], confirm: string}} v */
export function roll20HTML({ p, numbers, off, open, avatar = "", races, classes, confirm }) {
	const check = p.rows.filter((r) => r.check);
	const opt = (value, label, now) => `<option value="${esc(value)}"${value === now ? " selected" : ""}>${esc(label)}</option>`;
	return `<div class="trpg-r20">
		<div class="trpg-r20-top">${/^https:/.test(avatar) ? `<img src="${esc(avatar)}" alt="">` : ""}
			<div class="trpg-r20-who">
				<label><span>Nome</span><input type="text" data-r20="name" value="${esc(p.name)}"></label>
				<label><span>Raça</span><select data-r20="race">${opt("", p.race.id ? "Fora dos livros" : `${p.race.said || "Sem raça"} (fora dos livros)`, p.race.id)}${races.map((r) => opt(r.id, r.name, p.race.id)).join("")}</select></label>
				<div class="trpg-r20-classes" role="group" aria-label="Classes"><span>Classes e níveis</span>${p.classes.map((c, i) => `<div><select data-class="${i}" aria-label="Classe ${i + 1}">${opt("", `${c.said ?? c.name} (fora dos livros)`, c.id)}${opt("em-branco", "Nível em branco (ND +1)", c.id)}${classes.map((x) => opt(x.id, x.name, c.id)).join("")}</select><input type="number" min="1" max="20" data-levels="${i}" value="${c.levels}" aria-label="Níveis de ${esc(c.name)}"></div>`).join("") || `<em>Nenhuma classe escrita na ficha.</em>`}</div>
			</div>
		</div>
		${p.warning ? `<p class="trpg-r20-warning" role="status">${icon("fa-triangle-exclamation")} ${esc(p.warning)}</p>` : ""}
		${check.length ? `<section class="trpg-r20-check"><h3>Confira ${plural(check.length, "nome", "nomes")}</h3><p class="trpg-r20-hint">São parecidos com algo do livro, mas não iguais. O que é do livro funciona sozinho na ficha; o resto fica com o seu texto.</p><ul>${check.map(rowHTML).join("")}</ul></section>` : `<p class="trpg-r20-ok">${icon("fa-check")} Todos os nomes foram reconhecidos ou não têm nada parecido no livro.</p>`}
		<section class="trpg-r20-all"><h3>Tudo o que vem</h3>${SECTIONS.map(([id, title]) => { const rows = p.rows.filter((r) => r.section === id && !r.check); return rows.length ? sectionHTML(id, title, rows, open.has(id)) : ""; }).join("")}</section>
		<section class="trpg-r20-numbers"><h3>Números</h3>${numbers.length ? `<p class="trpg-r20-hint">Marcado, fica igual ao Roll20. Desmarcado, vale a conta do livro.</p><table><thead><tr><th scope="col">Campo</th><th scope="col">Roll20</th><th scope="col">Livro</th></tr></thead><tbody>${numbers.map((n) => `<tr class="${off.has(n.id) ? "is-off" : ""}"><th scope="row"><label><input type="checkbox" data-number="${esc(n.id)}"${off.has(n.id) ? "" : " checked"}> ${esc(n.label)}</label></th><td>${n.roll20}</td><td>${n.book}</td></tr>`).join("")}</tbody></table>` : `<p class="trpg-r20-ok">${icon("fa-check")} Os números do Roll20 e os do livro são os mesmos.</p>`}</section>
	</div>
	<footer class="trpg-conv-foot"><button type="button" data-r20="cancel">Cancelar</button><button type="button" class="is-main" data-r20="ok">${icon("fa-file-import")} ${esc(confirm)}</button></footer>`;
}

/**
 * Liga a tela.
 * @param {HTMLElement} root
 * @param {{sheet, lib, draft, xp?: number[], confirm?: string, onConfirm: (data: object) => Promise<any>, onCancel: () => void}} o
 */
export function bindRoll20(root, { sheet, lib, draft, xp = [], confirm = "Criar ficha", onConfirm, onCancel }) {
	const state = { picks: {}, classes: null, raceId: null, off: new Set(), open: new Set(), name: null };
	let p;
	const build = () => buildSheet(sheet, p, lib, { draft, xp, keep: state.off.size ? now.numbers.filter((n) => !state.off.has(n.id)).map((n) => n.id) : null });
	let now;
	const compute = () => {
		p = propose(sheet, lib, { picks: state.picks, classes: state.classes, raceId: state.raceId });
		if (state.name !== null) p.name = state.name;
		// O que já foi respondido continua no lugar, para a lista não pular debaixo do mouse
		for (const r of p.rows) if (r.touched && state.asked?.has(r.id)) r.check = true;
		state.asked ??= new Set(p.rows.filter((r) => r.check).map((r) => r.id));
		now = buildSheet(sheet, p, lib, { draft, xp });
	};
	const draw = () => {
		const top = root.querySelector(".trpg-r20")?.scrollTop ?? 0;
		const el = document.activeElement;
		const key = root.contains(el) ? Object.entries(el.dataset ?? {}).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`)[0] : null;
		root.innerHTML = roll20HTML({ p, numbers: now.numbers, off: state.off, open: state.open, avatar: sheet.avatar, races: lib.races.filter((r) => !r.ally), classes: lib.classes.filter((c) => !c.ally && !c.prestige), confirm });
		root.querySelector(".trpg-r20").scrollTop = top;
		root.querySelector(".trpg-r20-top > img")?.addEventListener("error", (ev) => { ev.target.remove(); sheet.avatar = ""; }); // retrato que não abre mais
		if (key) root.querySelector(key)?.focus({ preventScroll: true });
	};
	const redo = () => { compute(); draw(); };
	const full = { talento: () => lib.feats, magia: () => lib.spells };
	const more = (el) => {
		const r = p.rows.find((x) => x.id === el.dataset.pick);
		if (!r || el.dataset.full || !full[r.section]) return;
		el.dataset.full = "1";
		const g = document.createElement("optgroup");
		g.label = "Todos do livro";
		for (const x of full[r.section]()) if (!r.options.some((o) => o.id === x.id)) g.append(new Option(x.name, x.id));
		el.append(g);
	};
	// A lista inteira do livro só entra quando a pessoa vai escolher
	for (const type of ["focusin", "pointerdown"]) root.addEventListener(type, (ev) => ev.target.matches?.("select[data-pick]") && more(ev.target));
	root.addEventListener("toggle", (ev) => { const id = ev.target.dataset?.group; if (id) state.open[ev.target.open ? "add" : "delete"](id); }, true);
	root.addEventListener("change", (ev) => {
		ev.stopPropagation();
		const el = ev.target;
		const d = el.dataset;
		if (d.number !== undefined) { state.off[el.checked ? "delete" : "add"](d.number); el.closest("tr").classList.toggle("is-off", !el.checked); return; }
		if (d.r20 === "name") { state.name = p.name = el.value.trim() || sheet.name; return; }
		if (d.pick !== undefined) state.picks[d.pick] = el.type === "checkbox" ? (el.checked ? el.value : "") : el.value;
		else if (d.r20 === "race") state.raceId = el.value;
		else if (d.class !== undefined || d.levels !== undefined) {
			const i = Number(d.class ?? d.levels);
			const c = { ...p.classes[i] };
			if (d.levels !== undefined) c.levels = Math.max(1, Math.min(20, Math.trunc(Number(el.value)) || 1));
			else { c.id = el.value; c.name = c.id === "em-branco" ? "Nível em branco (ND +1)" : lib.classes.find((x) => x.id === c.id)?.name ?? c.said; }
			state.classes = p.classes.map((x, k) => (k === i ? c : x));
		} else return;
		redo();
	});
	root.addEventListener("click", async (ev) => {
		const b = ev.target.closest("button[data-r20]");
		if (!b) return;
		ev.preventDefault();
		if (b.dataset.r20 === "cancel") return onCancel();
		b.disabled = true;
		try { await onConfirm(build().data); } finally { if (b.isConnected) b.disabled = false; }
	});
	redo();
	return { get proposal() { return p; }, get numbers() { return now.numbers; }, build };
}
