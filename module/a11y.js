/**
 * Acessibilidade das janelas do sistema (fichas, Forja, Acervo, Resumo do grupo):
 * - links usados como botão (<a> sem href com ação) entram na ordem do Tab, são anunciados como botão e
 *   respondem a Enter/Espaço;
 * - controles só com ícone ganham nome para o leitor de tela (o texto da dica).
 * Idempotente: pode rodar a cada render.
 */
// Tudo que é clicável mas não é controle nativo: links sem href, rolagens (.rollable em div/span/h4/img) e
// elementos com data-action (ex.: retrato). Botões, campos e o próprio formulário ficam de fora.
const CLICKABLE = [
	"a:not([href])", ".rollable", "[data-action]:not(button):not(input):not(select):not(textarea):not(form):not(option)",
	".item-control", ".effect-control",
].join(", ");

export function enhanceA11y(root) {
	if (!root?.querySelectorAll) return;
	for (const el of root.querySelectorAll(CLICKABLE)) {
		if (el.dataset.trpgA11y || el.closest("button") || ["BUTTON", "INPUT", "SELECT", "TEXTAREA", "LABEL", "SUMMARY"].includes(el.tagName)) continue;
		el.dataset.trpgA11y = "1";
		if (el.tagName === "A" && el.hasAttribute("href")) continue; // link de verdade
		if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
		if (!el.hasAttribute("role")) el.setAttribute("role", "button");
		el.addEventListener("keydown", (ev) => {
			if (ev.key !== "Enter" && ev.key !== " ") return;
			if (ev.target !== el) return;
			ev.preventDefault();
			el.click();
		});
	}
	// Ícone sem texto: o leitor de tela lê a dica; sem dica, um nome pelo ícone
	for (const el of root.querySelectorAll("button, a[role='button'], [role='button']")) {
		if (el.hasAttribute("aria-label")) continue;
		const text = (el.textContent ?? "").trim();
		if (text) continue;
		const tip = el.getAttribute("title") || el.dataset.tooltip || iconName(el);
		if (tip) el.setAttribute("aria-label", tip);
	}
}

/** Nome pelo ícone Font Awesome (lixeira = Apagar…). */
const ICON_NAMES = [
	["fa-trash", "Apagar"], ["fa-edit", "Editar"], ["fa-pen", "Editar"], ["fa-plus", "Adicionar"], ["fa-minus", "Diminuir"],
	["fa-dice", "Rolar"], ["fa-rotate", "Recuperar"], ["fa-redo", "Recuperar"], ["fa-sync", "Recuperar"], ["fa-check", "Marcar"],
	["fa-xmark", "Remover"], ["fa-times", "Remover"], ["fa-chevron", "Mostrar ou esconder"], ["fa-caret", "Mostrar ou esconder"],
	["fa-gear", "Configurar"], ["fa-cog", "Configurar"], ["fa-eye", "Mostrar"], ["fa-bolt", "Usar"], ["fa-hand", "Equipar"],
	["fa-shield", "Equipar"], ["fa-star", "Favoritar"], ["fa-book", "Abrir"], ["fa-image", "Trocar imagem"],
];
function iconName(el) {
	if (el.tagName === "IMG") return el.getAttribute("alt") || el.getAttribute("title") || "Imagem";
	const cls = [...el.querySelectorAll("i, span")].map((i) => i.className).join(" ") + " " + (el.className || "");
	return ICON_NAMES.find(([k]) => cls.includes(k))?.[1] ?? "";
}

/** Fator do ajuste "Tamanho de fonte" deste computador (1, 1.15 ou 1.3). */
export function scaleFactor() {
	const v = typeof document !== "undefined" ? document.body?.dataset?.trpgScale : "";
	return v === "xlarge" ? 1.3 : v === "large" ? 1.15 : 1;
}

/** Na primeira abertura, a janela cresce junto com o texto (sem passar da tela). */
export function widenForScale(app) {
	const f = scaleFactor();
	const w = Number(app?.position?.width);
	if (f <= 1 || !Number.isFinite(w) || w <= 0 || typeof window === "undefined") return; // "auto": deixa o Foundry decidir
	const width = Math.min(window.innerWidth - 20, Math.round(w * f));
	const h = Number(app.position.height);
	const height = Number.isFinite(h) ? Math.min(window.innerHeight - 20, Math.round(h * f)) : app.position.height;
	app.setPosition({ width, height });
}
