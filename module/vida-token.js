/** Vida no token: barra automática e o que cada pessoa enxerga dela. Puro, sem Foundry. */
export const HP_MODES = { bar: "Barra e palavra", word: "Só a palavra", exact: "Barra e PV exatos", none: "Nada" };

/** Estado em uma palavra. PV temporários não entram: são um escudo, não cura. */
export function healthWord({ value, max, tempmax = 0, state = "" } = {}) {
	const now = Number(value) || 0, top = (Number(max) || 0) + (Number(tempmax) || 0);
	if (state === "morto") return "Morto";
	if (top <= 0) return "";
	if (now <= 0) return "Caído";
	const part = now / top;
	return part >= 1 ? "Ileso" : part > 0.5 ? "Ferido" : part > 0.25 ? "Muito ferido" : "Quase caindo";
}

/** full = mestre ou quem pode ver a ficha; hero = personagem do grupo; hidden = o mestre escondeu esta criatura. */
export function hpView({ mode, full, hero, hidden }) {
	if (full) return { bar: true, word: false, number: true };
	if (hero) return { bar: true, word: false, number: false };
	if (hidden || mode === "none") return { bar: false, word: false, number: false };
	if (mode === "exact") return { bar: true, word: false, number: true };
	return { bar: mode !== "word", word: true, number: false };
}
