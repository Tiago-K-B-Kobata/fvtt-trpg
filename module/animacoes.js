/**
 * Animações leves do sistema, em HTML e CSS por cima do mapa (sem módulo): projétil, impacto, área e cura.
 * Cada computador decide quanto quer ver: Completo, Equilibrado ou Leve (nada no mapa). Respeita "reduzir movimento".
 */
export const KINDS = { fire: "fogo", cold: "frio", acid: "acido", lightning: "raio", thunder: "som", necrotic: "trevas", radiant: "luz", healing: "cura", temphp: "cura", slashing: "corte", piercing: "furo", bludgeoning: "pancada", poison: "acido", force: "magia", psychic: "magia" };
export const kindOf = (types = []) => types.map((t) => KINDS[t]).find(Boolean) ?? "pancada";
const ENERGY = new Set(["fogo", "frio", "acido", "raio", "som", "trevas", "luz", "magia"]);

/**
 * O que mostrar para um golpe ou magia. Puro.
 * @param {{kind:string, ranged:boolean, from:?{x,y}, to:{x,y,size?}[], level?:string}} o
 * @returns {{type:string, kind:string, at?:object, from?:object, to?:object, delay:number, size?:number}[]}
 */
export function planFx({ kind, ranged, from = null, to = [], level = "completo", crit = false }) {
	if (level === "leve" || !to.length) return [];
	const out = [];
	const fly = from && kind !== "cura" && (ranged || (ENERGY.has(kind) && to.some((t) => Math.hypot(t.x - from.x, t.y - from.y) > (t.size ?? 100) * 1.6)));
	for (const t of to.slice(0, level === "completo" ? 12 : 4)) {
		const wait = fly ? Math.min(600, 160 + Math.hypot(t.x - from.x, t.y - from.y) * 0.55) : 0;
		if (fly && level === "completo") out.push({ type: "voo", kind, from, to: t, delay: 0, time: wait });
		out.push({ type: "impacto", kind, at: t, delay: level === "completo" ? wait : 0, size: (t.size ?? 100) * (crit ? 1.9 : 1.35), crit });
	}
	return out;
}

/** Desenha sobre a página. Cada peça some sozinha; nunca recebe clique. */
export function playFx(list, root = document.body) {
	if (!list.length) return 0;
	let layer = document.getElementById("trpg-fx");
	if (!layer) { layer = document.createElement("div"); layer.id = "trpg-fx"; layer.setAttribute("aria-hidden", "true"); root.append(layer); }
	if (layer.childElementCount > 60) return 0; // muita coisa ao mesmo tempo: pula em vez de travar
	for (const f of list) {
		const el = document.createElement("i");
		el.className = `trpg-fx-${f.type} is-${f.kind}${f.crit ? " is-crit" : ""}`;
		const at = f.at ?? f.from;
		el.style.left = `${at.x}px`; el.style.top = `${at.y}px`; el.style.animationDelay = `${f.delay}ms`;
		if (f.size) el.style.setProperty("--s", `${Math.round(Math.min(420, f.size))}px`);
		if (f.type === "voo") { const dx = f.to.x - f.from.x, dy = f.to.y - f.from.y; el.style.setProperty("--dx", `${dx}px`); el.style.setProperty("--dy", `${dy}px`); el.style.setProperty("--a", `${Math.atan2(dy, dx)}rad`); el.style.animationDuration = `${f.time}ms`; }
		el.addEventListener("animationend", (ev) => { if (ev.target === el) el.remove(); });
		setTimeout(() => el.remove(), f.delay + 2500); // aba em segundo plano não dispara animationend
		layer.append(el);
	}
	return list.length;
}

const setting = (key, def) => { try { return game.settings.get("trpg", key) ?? def; } catch { return def; } };
export const RIVALS = { autoanimations: "Automated Animations", "midi-qol": "Midi QOL" };
/** Módulo que já anima: o sistema não faz em dobro. */
export const rivalModule = () => Object.keys(RIVALS).find((id) => globalThis.game?.modules?.get?.(id)?.active) ?? "";

/** Mensagem nova no chat com flags.trpg.fx { from, to: [{id}], types, ranged, crit }: cada um vê no seu mapa. */
export function onFxMessage(message) {
	const f = message.flags?.trpg?.fx;
	if (!f || !globalThis.canvas?.ready || rivalModule() || !message.visible || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	const level = setting("effects", "completo");
	const spot = (id) => {
		const t = canvas.tokens?.get(id);
		if (!t?.visible || !t.center) return null; // token que este jogador não vê não entrega a posição
		const p = canvas.clientCoordinatesFromCanvas(t.center);
		return { x: p.x, y: p.y, size: t.w * canvas.stage.scale.x };
	};
	const to = (f.to ?? []).map((x) => { const p = spot(x.id); return p; }).filter(Boolean);
	playFx(planFx({ kind: kindOf(f.types), ranged: f.ranged, from: f.from ? spot(f.from) : null, to, level, crit: f.crit }));
}
