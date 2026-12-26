/* Janela "Trocar ícone" (desenho e cliques). Quem abre e grava: apps/icon-picker.js. */
import { plain } from "./filtros.js";
import { checkImagePath, searchIcons } from "./icones.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const PAGE = 240;
const USED = "ficha";

/**
 * @param {HTMLElement} root
 * @param {object} o
 * @param {object} o.catalog        data/icones.json
 * @param {string} o.current        ícone de agora
 * @param {string[]} o.used         ícones já usados na ficha
 * @param {string} o.group          grupo que abre primeiro
 * @param {boolean} o.canBrowse     o jogador pode procurar arquivos no Foundry
 * @param {(set: (path: string) => void) => void} o.onBrowse
 * @param {(path: string) => void} o.onPick
 */
export function bindIconPicker(root, { catalog, current, used = [], group, canBrowse = false, onBrowse, onPick }) {
	const groups = [...(used.length ? [{ id: USED, label: "Já na ficha", icons: used.map((p) => [p, ""]) }] : []), ...catalog.groups];
	const state = { q: "", group: groups.some((g) => g.id === group) ? group : groups[0].id, shown: PAGE, path: "" };
	root.innerHTML = `
		<div class="trpg-ico-top">
			<div class="trpg-search-box"><i class="fas fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-ico-search placeholder="Buscar: espada, fogo azul, lobo" aria-label="Buscar ícone" /></div>
			<label class="trpg-ico-select">Grupo <select data-ico-select>${groups.map((g) => `<option value="${g.id}">${esc(g.label)}</option>`).join("")}</select></label>
		</div>
		<div class="trpg-ico-body">
			<nav class="trpg-ico-groups" aria-label="Grupos de ícones">${groups.map((g) => `<button type="button" data-ico-group="${g.id}"><span>${esc(g.label)}</span> <small>${g.icons.length}</small></button>`).join("")}</nav>
			<div class="trpg-ico-list" data-ico-list></div>
		</div>
		<div class="trpg-ico-foot">
			<div class="trpg-ico-paste">
				<label><span>Imagem ou GIF da internet ou do Foundry</span><input type="text" data-ico-path placeholder="https://… ou pasta/imagem.webp" autocomplete="off" spellcheck="false" /></label>
				${canBrowse ? '<button type="button" class="trpg-filter-chip" data-ico-browse><i class="fas fa-folder-open" aria-hidden="true"></i> Procurar arquivo</button>' : ""}
			</div>
			<div class="trpg-ico-choice">
				<figure><img src="${esc(current)}" alt="" /><figcaption>Agora</figcaption></figure>
				<i class="fas fa-arrow-right" aria-hidden="true"></i>
				<figure data-ico-new><img alt="" hidden /><figcaption>Novo</figcaption></figure>
				<p data-ico-msg role="status">Escolha um ícone na lista.</p>
				<button type="button" class="trpg-ico-use" data-ico-use disabled>Usar este ícone</button>
			</div>
		</div>`;
	const $ = (s) => root.querySelector(s);
	const list = $("[data-ico-list]");
	const input = $("[data-ico-path]");
	const preview = $("[data-ico-new] img");

	const choose = (path, message = "") => {
		state.path = path;
		preview.hidden = !path;
		if (path) preview.src = path;
		$("[data-ico-use]").disabled = !path || path === current;
		$("[data-ico-msg]").textContent = path && path === current ? "Esse já é o ícone de agora." : message;
		$("[data-ico-msg]").classList.toggle("is-error", !path && Boolean(message));
		for (const b of list.querySelectorAll("[data-ico]")) b.setAttribute("aria-pressed", String(b.dataset.ico === path));
	};
	const draw = () => {
		const searching = Boolean(plain(state.q));
		const icons = searching ? searchIcons(catalog, state) : groups.find((g) => g.id === state.group).icons;
		for (const b of root.querySelectorAll("[data-ico-group]")) {
			const on = !searching && b.dataset.icoGroup === state.group;
			b.classList.toggle("is-on", on);
			b.setAttribute("aria-pressed", String(on));
		}
		$("[data-ico-select]").value = state.group;
		const tile = ([path, words]) => {
			const name = words || decodeURIComponent(path.split("/").pop().replace(/\.\w+(\?.*)?$/, ""));
			return `<button type="button" data-ico="${esc(path)}" title="${esc(name)}" aria-label="${esc(name)}" aria-pressed="${path === state.path}"><img src="${esc(path)}" alt="" loading="lazy" /></button>`;
		};
		list.innerHTML = icons.length
			? `<div class="trpg-ico-grid">${icons.slice(0, state.shown).map(tile).join("")}</div>${icons.length > state.shown ? `<button type="button" class="trpg-filter-chip trpg-ico-more" data-ico-more>Mostrar mais ${Math.min(PAGE, icons.length - state.shown)} de ${icons.length - state.shown}</button>` : ""}`
			: `<p class="trpg-list-none">Nenhum ícone com "${esc(state.q)}". Tente uma palavra mais simples, como "espada" ou "fogo".</p>`;
	};
	const paste = (text) => {
		if (!text.trim()) return choose("", "");
		const { path, error } = checkImagePath(text);
		if (error) return choose("", error);
		choose("", "");
		$("[data-ico-msg]").textContent = "Abrindo a imagem…";
		const probe = new Image();
		const still = () => checkImagePath(input.value).path === path;
		probe.onload = () => still() && choose(path, "Imagem encontrada.");
		probe.onerror = () => still() && choose("", "Não abriu nenhuma imagem nesse endereço. Confira se ele está completo.");
		probe.src = path;
	};

	// Ícone que não existe neste Foundry (versão diferente) some da lista em vez de aparecer quebrado
	list.addEventListener("error", (ev) => ev.target.closest?.("[data-ico]")?.remove(), true);
	list.addEventListener("click", (ev) => {
		if (ev.target.closest("[data-ico-more]")) {
			state.shown += PAGE;
			return draw();
		}
		const tile = ev.target.closest("[data-ico]");
		if (!tile) return;
		input.value = "";
		choose(tile.dataset.ico, tile.title);
	});
	list.addEventListener("dblclick", (ev) => {
		if (ev.target.closest("[data-ico]") && state.path && state.path !== current) onPick(state.path);
	});
	const setGroup = (id) => {
		Object.assign(state, { q: "", group: id, shown: PAGE });
		$("[data-ico-search]").value = "";
		draw();
		list.scrollTop = 0;
	};
	for (const b of root.querySelectorAll("[data-ico-group]")) b.addEventListener("click", () => setGroup(b.dataset.icoGroup));
	$("[data-ico-select]").addEventListener("change", (ev) => setGroup(ev.target.value));
	$("[data-ico-search]").addEventListener("input", (ev) => {
		Object.assign(state, { q: ev.target.value, shown: PAGE });
		draw();
		list.scrollTop = 0;
	});
	let wait;
	input.addEventListener("input", () => {
		clearTimeout(wait);
		wait = setTimeout(() => paste(input.value), 250);
	});
	$("[data-ico-browse]")?.addEventListener("click", () =>
		onBrowse((path) => {
			input.value = path;
			paste(path);
		})
	);
	$("[data-ico-use]").addEventListener("click", () => state.path && onPick(state.path));
	draw();
	$("[data-ico-search]").focus();
}
