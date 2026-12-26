/** Janela "Aparência e falas" e a aplicação na ficha. HTML e DOM; a ficha de verdade e o preview usam as mesmas funções. */
import { BLOCKS, FACES, FONTS, FRAMES, LINES, SIMPLE, accentVars, hiddenBlocks, isVideo, swatches } from "./aparencia.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const TABS = { cor: ["Cor e estilo", "fa-palette"], retratos: ["Retratos", "fa-image-portrait"], falas: ["Falas", "fa-comment"], blocos: ["Organizar", "fa-table-columns"] };
const WHERE = { grimorio: '[data-tab="spellbook"]', efeitos: '[data-tab="effects"]', historia: '[data-tab="biography"]', negativos: ".trpg-neg-levels-card", manobras: ".trpg-maneuvers-panel", condicionais: ".trpg-conditionals-panel", proprias: ".trpg-custom-rolls-panel" };

/** Põe cor, letra, moldura e fundo na janela da ficha e esconde os blocos. Chamar a cada desenho. */
export function applyLook(sheet, look, { caster = true } = {}) {
	if (!sheet) return;
	const vars = accentVars(look?.color);
	for (const k of ["accent", "strong", "on", "soft", "glow"]) for (const m of ["l", "d"]) { const v = vars[`--look-${m}-${k}`]; v ? sheet.style.setProperty(`--look-${m}-${k}`, v) : sheet.style.removeProperty(`--look-${m}-${k}`); }
	sheet.classList.toggle("trpg-look", Boolean(look?.color && vars["--look-l-accent"]));
	sheet.dataset.lookFont = look?.font in FONTS ? look.font : "";
	sheet.dataset.lookFrame = look?.frame in FRAMES ? look.frame : "";
	const paper = String(look?.paper ?? "");
	sheet.classList.toggle("has-paper", Boolean(paper));
	paper ? sheet.style.setProperty("--look-paper", `url("${paper.replace(/["()\\\s]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`)}")`) : sheet.style.removeProperty("--look-paper");
	const hide = new Set(hiddenBlocks(look, caster));
	for (const [id, sel] of Object.entries(WHERE)) for (const el of sheet.querySelectorAll(sel)) el.classList.toggle("trpg-look-off", hide.has(id));
	// Aba escondida aberta: volta para a primeira
	const open = sheet.querySelector('nav [data-tab].active.trpg-look-off, .tabs [data-tab].active.trpg-look-off');
	if (open) sheet.querySelector('[data-action="tab"][data-tab="attributes"]')?.click();
	animatePortrait(sheet.querySelector("img.profile"));
}
/** Retrato em vídeo (webm, mp4): troca a imagem por um vídeo mudo em repetição. GIF e webp animado já funcionam. */
export function animatePortrait(img) {
	const src = img?.getAttribute("src");
	if (!isVideo(src)) return;
	const v = document.createElement("video");
	Object.assign(v, { src, muted: true, loop: true, autoplay: !matchMedia("(prefers-reduced-motion: reduce)").matches, playsInline: true });
	v.className = img.className; v.title = img.title; v.setAttribute("aria-label", img.alt); if (img.dataset.edit) v.dataset.edit = img.dataset.edit;
	img.replaceWith(v);
}

const pick = (path, value, label, kind, hint = "") => `<div class="trpg-lk-file">${kind === "imagevideo" && value ? (isVideo(value) ? `<video src="${esc(value)}" muted autoplay loop playsinline></video>` : `<img src="${esc(value)}" alt="">`) : `<span class="trpg-lk-none">${icon(kind === "audio" ? "fa-volume-high" : "fa-image")}</span>`}
	<label><span>${label}</span><input type="text" data-look="${path}" value="${esc(value)}" placeholder="Nenhum arquivo"></label><button type="button" data-look-pick="${path}" data-kind="${kind}" title="Escolher arquivo" aria-label="Escolher ${esc(label)}">${icon("fa-folder-open")}</button>${hint ? `<small>${hint}</small>` : ""}</div>`;
const choice = (path, list, now) => `<div class="trpg-lk-choice" role="radiogroup">${Object.entries(list).map(([k, t]) => `<label data-${path}="${k}"><input type="radio" name="look-${path}" data-look="${path}" value="${k}"${(now ?? "") === k ? " checked" : ""}> <span>${t}</span></label>`).join("")}</div>`;
const PANES = {
	cor: (look, c) => `<h3>Cor da ficha</h3><p>A cor é ajustada sozinha para o texto continuar legível no claro e no escuro.</p>
		<div class="trpg-lk-colors">${swatches(c).map(([n, col]) => `<button type="button" data-look-color="${col}" aria-pressed="${(look.color ?? "") === col}"><i${col ? ` style="background:${col}"` : ' class="is-none"'}></i>${esc(n)}</button>`).join("")}<label class="trpg-lk-own"><input type="color" data-look="color" value="${esc(look.color || "#a31621")}"> Outra cor</label></div>
		<h3>Letra do nome</h3>${choice("font", FONTS, look.font)}<h3>Moldura do retrato</h3>${choice("frame", FRAMES, look.frame)}<h3>Imagem de fundo</h3>${pick("paper", look.paper, "Fundo da ficha", "image", "Aparece bem clara, atrás do texto.")}`,
	retratos: (look, c) => `<h3>Retrato muda com os PV</h3><p>Imagem, GIF ou vídeo (webm, mp4). Escolha o normal e pelo menos mais um. O token no mapa muda junto se você quiser.</p>
		${Object.entries(FACES).map(([k, t]) => pick(`faces.${k}`, look.faces?.[k] ?? (k === "normal" ? c.img : ""), t, "imagevideo")).join("")}<label class="trpg-lk-check"><input type="checkbox" data-look="faceToken"${look.faceToken ? " checked" : ""}> Trocar também o token no mapa</label>`,
	falas: (look) => `<h3>Falas do personagem</h3><p>Uma por linha. Quando acontece, uma delas aparece no chat, sorteada. Em branco, fica quieto. Cada arma, magia e poder também pode ter fala, imagem e som: na janela do item, aba Detalhes.</p>
		${Object.entries(LINES).map(([k, t]) => `<label class="trpg-lk-line"><span>${t}</span><textarea rows="2" data-look="lines.${k}">${esc(look.lines?.[k])}</textarea></label>`).join("")}`,
	blocos: (look) => `<h3>O que aparece na ficha</h3><label class="trpg-lk-check is-big"><input type="checkbox" data-look="simple"${look.simple ? " checked" : ""}> <span><strong>Modo simples</strong> Para quem está começando: esconde ${SIMPLE.map((b) => BLOCKS[b].replace(/^Aba /, "a aba ").toLowerCase().replace("a aba e", "a aba E")).join(", ")}. Nada se perde.</span></label>
		<ul class="trpg-lk-blocks">${Object.entries(BLOCKS).map(([k, t]) => { const forced = look.simple && SIMPLE.includes(k); return `<li><label class="trpg-lk-check"><input type="checkbox" data-look-block="${k}"${look.hide?.includes(k) || forced ? "" : " checked"}${forced ? " disabled" : ""}> ${t}${forced ? " <small>escondido pelo modo simples</small>" : ""}</label></li>`; }).join("")}</ul><p>Dentro de cada aba, você também pode recolher os blocos clicando no título deles; a ficha lembra.</p>`,
};
export const lookHTML = (tab, look, c) => `<nav class="trpg-hz-tabs" role="tablist" aria-label="Aparência">${Object.entries(TABS).map(([k, [t, i]]) => `<button type="button" role="tab" data-look-tab="${k}" aria-selected="${k === tab}">${icon(i)} ${t}</button>`).join("")}</nav><div class="trpg-lk-pane">${PANES[tab](look, c)}</div><footer class="trpg-lk-foot"><span>Vale na hora. Veja na ficha aberta ao lado.</span><button type="button" data-look-reset>${icon("fa-rotate-left")} Voltar ao padrão</button></footer>`;

/** ctx(): { look, img, classes, deity } · on: { set(caminho, valor), pick(tipo, atual) → caminho|null, reset() } */
export function bindLook(root, ctx, on, tab = "cor") {
	const draw = () => { const y = root.querySelector(".trpg-lk-pane")?.scrollTop ?? 0; const c = ctx(); root.innerHTML = lookHTML(tab, c.look ?? {}, c); root.querySelector(".trpg-lk-pane").scrollTop = y; };
	const set = async (path, value, focus) => { await on.set(path, value); draw(); if (focus) root.querySelector(focus)?.focus(); };
	root.addEventListener("click", async (ev) => {
		const b = ev.target.closest("button"); if (!b) return; const d = b.dataset;
		if (d.lookTab) { tab = d.lookTab; draw(); root.querySelector(`[data-look-tab="${tab}"]`).focus(); }
		else if (d.lookColor !== undefined) await set("color", d.lookColor, `[data-look-color="${d.lookColor}"]`);
		else if (d.lookPick) { const now = root.querySelector(`[data-look="${d.lookPick}"]`).value; const src = await on.pick(d.kind, now); if (src) await set(d.lookPick, src, `[data-look-pick="${d.lookPick}"]`); }
		else if ("lookReset" in d) { if (await on.reset()) draw(); }
	});
	root.addEventListener("change", async (ev) => {
		const t = ev.target; const d = t.dataset;
		if (d.lookBlock) { const hide = new Set(ctx().look?.hide ?? []); t.checked ? hide.delete(d.lookBlock) : hide.add(d.lookBlock); await set("hide", [...hide], `[data-look-block="${d.lookBlock}"]`); }
		else if (d.look) await set(d.look, t.type === "checkbox" ? t.checked : t.value.trim(), t.type === "radio" ? `[data-look="${d.look}"][value="${t.value}"]` : `[data-look="${d.look}"]`);
	});
	draw();
	return { refresh: () => { if (!root.contains(document.activeElement)) draw(); } };
}
