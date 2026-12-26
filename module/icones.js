/* Trocar ícone: catálogo (data/icones.json), busca e o que é gravado. A janela fica em apps/icon-picker.js. */
import { plain } from "./filtros.js";

const EXTENSIONS = ["webp", "png", "jpg", "jpeg", "gif", "svg", "avif", "apng", "bmp"];
const DEFAULTS = new Set(["", "icons/svg/item-bag.svg", "icons/svg/mystery-man.svg"]);

/** Ícones [caminho, palavras]. Com busca, procura em todos os grupos; sem busca, mostra o grupo. */
export function searchIcons(catalog, { q = "", group = "" } = {}) {
	const terms = plain(q).split(/\s+/).filter(Boolean);
	if (!terms.length) return catalog.groups.find((g) => g.id === group)?.icons ?? [];
	// Primeiro os do grupo com esse nome ("fogo" → grupo Fogo), depois os que têm a palavra, por fim os que só estão no grupo
	const ranked = [[], [], []];
	for (const g of catalog.groups) {
		const label = plain(g.label).split(/\s+/);
		for (const icon of g.icons) {
			const words = (icon.plain ??= plain(icon[1]).split(/[\s,-]+/));
			const inWords = (t) => words.some((w) => w.startsWith(t));
			const inLabel = (t) => t.length > 2 && label.some((w) => w.startsWith(t));
			if (!terms.every((t) => inWords(t) || inLabel(t))) continue;
			ranked[terms.every(inWords) ? (terms.some(inLabel) ? 0 : 1) : 2].push(icon);
		}
	}
	return ranked.flat();
}

/** Grupo que abre primeiro para este item ou personagem. */
export function groupFor(doc) {
	if (doc.documentName === "Actor") return "criaturas";
	return { weapon: "armas", equipment: "roupas", consumable: "pocoes", spell: "fogo", loot: "tesouros", tool: "objetos", backpack: "objetos" }[doc.type] ?? "golpes";
}

/** Endereço colado pelo jogador → {path} ou {error} com o que fazer. O Foundry só grava caminho com extensão de imagem. */
export function checkImagePath(text) {
	const raw = String(text ?? "").trim();
	if (!raw) return { error: "Cole o endereço de uma imagem ou GIF." };
	if (/^data:/i.test(raw)) return { error: "Isso é a imagem inteira em texto. Use o endereço dela na internet ou no Foundry." };
	if (/^([a-z]:[\\/]|file:)/i.test(raw)) return { error: "Esse arquivo está só no seu computador. Peça ao mestre para enviá-lo ao Foundry ou use um endereço da internet." };
	if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) return { error: "O endereço precisa começar com http:// ou https://." };
	const file = raw.split(/[?#]/)[0];
	if (!EXTENSIONS.some((x) => file.toLowerCase().endsWith(`.${x}`))) return { error: "O endereço precisa terminar em .webp, .png, .jpg, .gif ou .svg." };
	return { path: /^https?:/i.test(raw) ? raw : raw.replace(/^\/+/, "") };
}

/** Imagens que a ficha já usa (retrato e itens), sem repetir. */
export function usedIcons(actor) {
	if (!actor) return [];
	return [...new Set([actor.img, ...[...actor.items].map((i) => i.img)])].filter((p) => p && !DEFAULTS.has(p));
}

/** O que gravar. Retrato: a imagem do mapa acompanha enquanto for a mesma (ou a padrão); uma própria fica como está. */
export function iconUpdate(doc, path) {
	const update = { img: path };
	const token = doc.documentName === "Actor" ? doc.prototypeToken?.texture?.src : undefined;
	if (token !== undefined && (token === doc.img || DEFAULTS.has(token ?? ""))) update["prototypeToken.texture.src"] = path;
	return update;
}
