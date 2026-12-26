/* Busca e filtros das listas da ficha (Talentos, Perícias, Grimório). */

/** Texto sem acento, sem maiúscula e sem espaço nas pontas: "Ação " → "acao". */
export const plain = (s) =>
	String(s ?? "")
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.trim();

/** A linha aparece? `q` procura no nome e nas tags; `tag` precisa ser a tag inteira. */
export function matchesFilter({ name, tags = [] }, { q = "", tag = "" }) {
	const query = plain(q);
	const chosen = plain(tag);
	const list = tags.map(plain);
	return (!query || plain(name).includes(query) || list.some((t) => t.includes(query))) && (!chosen || list.includes(chosen));
}

/** [["Combate"], ["combate", "Racial"]] → [{name: "Combate", count: 2}, {name: "Racial", count: 1}] em ordem alfabética. */
export function countTags(lists) {
	const found = new Map();
	for (const list of lists) {
		for (const key of new Set(list.map(plain))) {
			if (!key) continue;
			const entry = found.get(key) ?? { name: list.find((t) => plain(t) === key), count: 0 };
			entry.count++;
			found.set(key, entry);
		}
	}
	return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Abre ou fecha uma seção sem gravar como escolha do jogador (a ficha lembra só o que ele clica). */
function quietToggle(details, open) {
	if (details.open === open) return;
	details.dataset.trpgInit = open ? "1" : "0";
	details.open = open;
}

/** Enquanto filtra: seções com resultado abrem e as vazias somem. Sem filtro: tudo volta como estava. */
export function filterSections(sections, filtering, rowSelector) {
	let shown = 0;
	for (const det of sections) {
		const visible = det.querySelectorAll(`${rowSelector}:not([hidden])`).length;
		shown += visible;
		if (filtering) {
			det.dataset.trpgBefore ??= det.open ? "1" : "0";
			det.hidden = !visible;
			if (visible) quietToggle(det, true);
		} else if (det.dataset.trpgBefore !== undefined) {
			const before = det.dataset.trpgBefore === "1";
			delete det.dataset.trpgBefore;
			det.hidden = false;
			quietToggle(det, before);
		}
	}
	return shown;
}

/** Busca e tags da aba Talentos. `state` {q, tag} fica com a ficha para o filtro não sumir quando ela se redesenha. */
export function bindFeatFilter(root, state = {}) {
	const search = root.querySelector("[data-feat-search]");
	const chips = [...root.querySelectorAll("[data-feat-tag]")];
	if (!search && !chips.length) return;
	const tab = root.querySelector(".tab.features") ?? root;
	const none = tab.querySelector("[data-feat-none]");
	if (!chips.some((c) => c.dataset.featTag && plain(c.dataset.featTag) === plain(state.tag))) state.tag = "";
	if (search && state.q) search.value = state.q;
	const apply = () => {
		const filtering = Boolean(plain(state.q) || state.tag);
		for (const li of tab.querySelectorAll(".item-list .item")) {
			li.hidden = filtering && !matchesFilter({ name: li.querySelector(".item-name h4")?.textContent, tags: (li.dataset.tags || "").split("|") }, state);
		}
		for (const chip of chips) {
			const on = plain(chip.dataset.featTag) === plain(state.tag);
			chip.classList.toggle("active", on);
			chip.setAttribute("aria-pressed", String(on));
		}
		const shown = filterSections(tab.querySelectorAll("details.trpg-feat-accordion"), filtering, ".item-list .item");
		if (none) none.hidden = !filtering || shown > 0;
	};
	search?.addEventListener("input", () => {
		state.q = search.value;
		apply();
	});
	for (const chip of chips) {
		chip.addEventListener("click", (ev) => {
			ev.preventDefault();
			state.tag = plain(chip.dataset.featTag) === plain(state.tag) ? "" : chip.dataset.featTag;
			apply();
		});
	}
	apply();
}

/** Busca e "Só treinadas" da aba Perícias. `state` {q, trained}. */
export function bindSkillFilter(root, state = {}) {
	const search = root.querySelector("[data-skill-search]");
	const trained = root.querySelector("[data-skill-trained-only]");
	if (!search && !trained) return;
	if (search && state.q) search.value = state.q;
	const apply = () => {
		trained?.classList.toggle("active", Boolean(state.trained));
		trained?.setAttribute("aria-pressed", String(Boolean(state.trained)));
		for (const li of root.querySelectorAll(".skills-list .skill")) {
			li.hidden = !(matchesFilter({ name: li.querySelector(".skill-name")?.textContent }, { q: state.q }) && (!state.trained || li.classList.contains("proficient")));
		}
		filterSections(root.querySelectorAll("details.trpg-skill-accordion"), Boolean(plain(state.q) || state.trained), ".skill");
	};
	search?.addEventListener("input", () => {
		state.q = search.value;
		apply();
	});
	trained?.addEventListener("click", (ev) => {
		ev.preventDefault();
		state.trained = !state.trained;
		apply();
	});
	apply();
}
