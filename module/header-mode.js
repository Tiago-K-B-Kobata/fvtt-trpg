/**
 * Cabeçalho compacto da ficha de ator.
 *
 * Modos (guardados por jogador no navegador, valem para todas as fichas):
 *  - "auto"    (padrão): compacta quando a janela fica baixa (< AUTO_MAX_HEIGHT px), como
 *               num notebook 1366×768 ou com zoom do Windows.
 *  - "compact" / "full": escolha explícita feita no botão ▴/▾ do cabeçalho.
 * Se o jogador escolher exatamente o que o modo automático já faria, volta a "auto".
 *
 * Sem dependência de `game`: também é importado pelo preview (trpg-preview/server.mjs).
 */
const STORAGE_KEY = "trpg.headerMode";
export const AUTO_MAX_HEIGHT = 720;

const observers = new WeakMap();

function readMode() {
	try {
		const m = globalThis.localStorage?.getItem(STORAGE_KEY);
		return m === "compact" || m === "full" ? m : "auto";
	} catch {
		return "auto";
	}
}

function writeMode(mode) {
	try {
		if (mode === "auto") globalThis.localStorage?.removeItem(STORAGE_KEY);
		else globalThis.localStorage?.setItem(STORAGE_KEY, mode);
	} catch {
		/* armazenamento indisponível: vale só nesta sessão */
	}
}

function autoIsCompact(appElement) {
	return appElement.getBoundingClientRect().height < AUTO_MAX_HEIGHT;
}

function apply(appElement) {
	const root = appElement.querySelector(".trpg-actor-root");
	if (!root) return;
	const mode = readMode();
	const compact = mode === "compact" || (mode === "auto" && autoIsCompact(appElement));
	root.classList.toggle("trpg-header-compact", compact);
	root.dataset.headerMode = mode;
	const btn = root.querySelector("[data-header-toggle]");
	if (btn) {
		const label = compact ? "Expandir cabeçalho" : "Recolher cabeçalho";
		btn.setAttribute("aria-pressed", String(compact));
		btn.setAttribute("aria-label", label);
		btn.title = `${label}${mode === "auto" ? " (automático pelo tamanho da janela)" : ""}`;
		const icon = btn.querySelector("i");
		if (icon) icon.className = `fas ${compact ? "fa-angles-down" : "fa-angles-up"}`;
	}
}

/**
 * Liga o modo de cabeçalho a uma janela de ficha. Pode ser chamado a cada render:
 * o observador de tamanho é criado uma única vez por elemento de janela.
 * @param {HTMLElement} appElement  elemento raiz da aplicação (this.element)
 */
export function bindHeaderMode(appElement) {
	if (!appElement) return;
	apply(appElement);

	const btn = appElement.querySelector(".trpg-actor-root [data-header-toggle]");
	btn?.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		const root = appElement.querySelector(".trpg-actor-root");
		const nowCompact = root?.classList.contains("trpg-header-compact");
		const wanted = nowCompact ? "full" : "compact";
		const autoWould = autoIsCompact(appElement) ? "compact" : "full";
		writeMode(wanted === autoWould ? "auto" : wanted);
		apply(appElement);
	});

	if (!observers.has(appElement) && typeof ResizeObserver !== "undefined") {
		let last = -1;
		const ro = new ResizeObserver(() => {
			const h = Math.round(appElement.getBoundingClientRect().height);
			if (h === last) return;
			last = h;
			if (readMode() === "auto") apply(appElement);
		});
		ro.observe(appElement);
		observers.set(appElement, ro);
	}
}
