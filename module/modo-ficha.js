/**
 * Modo jogar / modo editar da ficha.
 * Jogando, o que monta o personagem (nome, valores-base, máximos, bônus fixos) vira texto e os botões de apagar somem;
 * PV, PM, usos, moedas, condições e anotações continuam livres. A escolha é de cada jogador, por ficha, no próprio navegador.
 */
const LOCKED = [
	/^name$/,
	/^system\.abilities\.\w+\.value$/,
	/^system\.attributes\.(hp|mp)\.(max|formula)$/,
	/^system\.attributes\.(bab\.total|spellcasting)$/,
	/^system\.details\.(race|alignment|level|cr|type|environment|source)/,
	/^system\.traits\.size$/,
	/^flags\.trpg\.(deity|rd|re|babBonus|mpClass|fastHeal|rm)$/,
	/^system\.bonuses\./,
	/^system\.resources\.\w+\.(label|max)$/,
	/^flags\.trpg\.extraResources\.\w+\.(name|max)$/,
];
export const isLockedField = (name) => LOCKED.some((r) => r.test(name ?? ""));

/** @returns {"play"|"edit"} */
export function sheetMode({ empty = false, stored = null, locked = false, isGM = false } = {}) {
	if (locked && !isGM) return "play";
	return stored === "edit" || stored === "play" ? stored : empty ? "edit" : "play";
}

const key = (uuid) => `trpg.modo.${uuid}`;
export function readSheetMode(uuid) {
	try { return globalThis.localStorage?.getItem(key(uuid)) ?? null; } catch { return null; }
}
export function writeSheetMode(uuid, mode) {
	try { globalThis.localStorage?.setItem(key(uuid), mode); } catch { /* sem armazenamento: vale até fechar a ficha */ }
}

const HINT = "Toque em Editar, no alto da ficha, para mudar";

/** Aplica o modo no HTML da ficha (chamado a cada desenho). Campo travado sai do caminho do teclado e avisa onde destravar. */
export function applySheetMode(html, mode) {
	const root = html.querySelector(".trpg-actor-root");
	if (!root) return;
	root.classList.toggle("is-playing", mode === "play");
	if (mode !== "play") return;
	const flash = () => {
		const btn = root.querySelector("[data-sheet-mode]");
		if (!btn) return;
		btn.classList.remove("is-calling");
		void btn.offsetWidth; // reinicia a animação
		btn.classList.add("is-calling");
	};
	for (const el of root.querySelectorAll("input[name], select[name], .skill-cust-bonus, .skill-ability-select")) {
		if (el.name && !isLockedField(el.name)) continue;
		el.classList.add("trpg-locked");
		if (el.matches("select, [type=checkbox]")) el.disabled = true;
		else el.readOnly = true;
		el.classList.toggle("is-empty", /^[-0]?$/.test(el.value));
		el.tabIndex = -1;
		el.title = el.title ? `${el.title}. ${HINT}` : HINT;
		el.addEventListener("click", flash);
	}
}

/** Quem só pode ver a ficha não vê o que não funcionaria para ele: rolar é do dono; mudar, de quem pode editar. */
export function applyViewer(html, { owner = true, editable = true } = {}) {
	const root = html.querySelector(".trpg-actor-root");
	root?.classList.toggle("is-viewer", !owner);
	root?.classList.toggle("is-readonly", !editable);
	if (owner && editable) return;
	const off = [...(owner ? [] : [".trpg-qroll-btn", "[data-maneuver-roll]", "[data-custom-roll]", "[data-roll-initiative]"]), "[data-condition-toggle]"];
	for (const b of root?.querySelectorAll(off.join(",")) ?? []) { b.disabled = true; b.tabIndex = -1; }
}

/** Nome comprido: diminui a letra até caber, em vez de cortar com reticências. */
export function fitName(html) {
	const el = html.querySelector(".charname input");
	if (!el?.clientWidth) return;
	el.style.removeProperty("font-size");
	for (let size = parseFloat(getComputedStyle(el).fontSize); size > 15 && el.scrollWidth > el.clientWidth; size--) el.style.setProperty("font-size", `${size - 1}px`, "important");
}
