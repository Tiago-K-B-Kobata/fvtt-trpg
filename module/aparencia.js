/**
 * Aparência e RP de cada personagem (flags.trpg.look): cor, letra, moldura, fundo, blocos escondidos, retratos por
 * estado e falas. Regras puras; a janela fica em aparencia-ui.js. Testado em trpg-preview/test/aparencia.test.mjs.
 */
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/* ---- Cor com leitura garantida ---- */
const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? "").trim()); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
const hexOf = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
const lum = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** Aproxima do preto (claro) ou do branco (escuro) até dar para ler sobre o fundo. */
function readable(hex, bg, toward, min = 4.6) {
	let c = rgb(hex);
	const goal = toward === "dark" ? 0 : 255;
	for (let i = 0; i < 40 && contrast(hexOf(c), bg) < min; i++) c = c.map((v) => v + (goal - v) * 0.07);
	return hexOf(c);
}
const mix = (hex, goal, k) => hexOf(rgb(hex).map((v) => v + (goal - v) * k));
const alpha = (hex, a) => `rgba(${rgb(hex).join(", ")}, ${a})`;
/** As variáveis da ficha para uma cor, no claro e no escuro. {} se a cor não serve. */
export function accentVars(color) {
	if (!rgb(color)) return {};
	const out = {};
	for (const [k, bg, toward] of [["l", "#eae2d3", "dark"], ["d", "#282c3a", "light"]]) {
		const a = readable(color, bg, toward);
		out[`--look-${k}-accent`] = a;
		out[`--look-${k}-strong`] = mix(a, toward === "dark" ? 0 : 255, 0.2);
		out[`--look-${k}-on`] = contrast(a, "#ffffff") >= contrast(a, "#131318") ? "#ffffff" : "#131318";
		out[`--look-${k}-soft`] = alpha(a, k === "l" ? 0.13 : 0.17);
		out[`--look-${k}-glow`] = alpha(a, 0.38);
	}
	return out;
}
export const CLASS_COLORS = { barbaro: "#a8421a", bardo: "#8a2f7c", clerigo: "#8a6a12", druida: "#3f6b2a", feiticeiro: "#b0235f", guerreiro: "#4a5a70", ladino: "#4b4a78", mago: "#2a4fa0", monge: "#b3640f", paladino: "#1f5fa8", ranger: "#2f6b4f", samurai: "#a31621", swashbuckler: "#0f6f7c" };
export const GOD_COLORS = { allihanna: "#3f6b2a", azgher: "#a87a0c", glorienn: "#1c7f78", "grande oceano": "#1766a6", hyninn: "#6a5a86", kallyadranoch: "#8f1d1d", keenn: "#b3261e", khalmyr: "#2c5c94", lena: "#c2417a", "lin-wu": "#b0371b", marah: "#c4527b", megalokk: "#4f6a1c", nimb: "#7b3fa6", ragnar: "#6d2b2b", sszzaas: "#4c7a18", "tanna-toh": "#7a5230", tauron: "#9a4f16", tenebra: "#463a86", thyatis: "#c0561a", valkaria: "#2b7ab8", wynna: "#6a42b8" };
export const FONTS = { "": "Do sistema", antiga: "Antiga", manuscrita: "Manuscrita", simples: "Simples" };
export const FRAMES = { "": "Lisa", dupla: "Dupla", ouro: "Dourada", pedra: "Pedra", runas: "Mágica" };

/* ---- Blocos da ficha ---- */
export const BLOCKS = { grimorio: "Aba Grimório", efeitos: "Aba Efeitos", historia: "Aba História", negativos: "Níveis negativos", manobras: "Manobras", condicionais: "Condicionais", proprias: "Rolagens próprias" };
/** Modo simples: esconde o que quem está começando não usa toda hora. Nada se perde, é só a tela. */
export const SIMPLE = ["efeitos", "negativos", "condicionais", "proprias"];
export const hiddenBlocks = (look, caster = true) => [...new Set([...(look?.hide ?? []).filter((b) => b in BLOCKS), ...(look?.simple ? SIMPLE : []), ...(look?.simple && !caster ? ["grimorio"] : [])])];

/* ---- Retratos ---- */
export const FACES = { normal: "Normal", ferido: "Ferido (metade dos PV)", caido: "Caído (0 PV ou menos)" };
export const faceState = (hp) => (Number(hp?.value) <= 0 ? "caido" : Number(hp?.value) <= Number(hp?.max) / 2 ? "ferido" : "normal");
/** Imagem que deve aparecer agora, ou "" se não muda. Sem retrato do estado, usa o de antes dele. */
export function faceFor(look, hp, now) {
	const f = look?.faces ?? {};
	if (!f.normal || !(f.ferido || f.caido)) return "";
	const s = faceState(hp);
	const want = s === "caido" ? f.caido || f.ferido : s === "ferido" ? f.ferido || f.normal : f.normal;
	return want && want !== now ? want : "";
}
export const isVideo = (src) => /\.(webm|mp4|m4v|ogv)(\?.*)?$/i.test(String(src ?? ""));

/* ---- Falas ---- */
export const LINES = { critico: "Acerto crítico", falha: "Erro crítico (1 no dado)", caiu: "Quando cai", voltou: "Quando volta à luta", nivel: "Ao subir de nível" };
/** Uma das falas (uma por linha), sorteada; não repete a última se houver outra. */
export function pickLine(text, last = "", rnd = Math.random) {
	const all = String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
	const list = all.length > 1 ? all.filter((l) => l !== last) : all;
	return list.length ? list[Math.floor(rnd() * list.length)] : "";
}

/** Sugestões de cor da janela: a da classe, a da divindade e as outras. */
export function swatches({ classes = [], deity = "" } = {}) {
	const mine = classes.map((c) => [c.name, CLASS_COLORS[plain(c.name)]]).filter(([, c]) => c);
	const god = GOD_COLORS[plain(deity)] ?? GOD_COLORS[plain(deity).replace(/[\s-]+/g, "-")];
	return [["Padrão", ""], ...mine, ...(god ? [[deity, god]] : []), ["Vinho", "#7d1f3f"], ["Mar", "#17607c"], ["Mata", "#2f6b3a"], ["Âmbar", "#96610a"], ["Noite", "#463a86"], ["Ferro", "#4a5a70"]].filter(([, c], i, l) => l.findIndex(([, x]) => x === c) === i);
}
