/**
 * O que o mapa faz sozinho: auras que seguem o token, cores do deslocamento na régua e visão no escuro no token.
 * As regras são puras (testadas em trpg-preview/test/mapa.test.mjs); só bindMap fala com o Foundry.
 */
import { gap } from "./posicao.js";

const num = (n) => Number(n) || 0;
/** Auras de uma ficha: habilidades com flags.trpg.aura { range (m), targets: allies|foes|all, fx, name? }. */
export const aurasOf = (actor) => [...(actor?.items ?? []), ...(actor?.effects ?? []).filter((e) => !e.disabled)].filter((i) => i.flags?.trpg?.aura?.range > 0 && !(i.flags.trpg.toggle && !i.flags.trpg.active)).map((i) => ({ ...i.flags.trpg.aura, id: i.id ?? i._id ?? i.name, name: i.name }));

/**
 * O que chega em cada token. A mesma aura não soma com ela mesma (dois paladinos): vale a do mais perto.
 * @param {{id:string, box:{x,y,side}, side:number, able:boolean, auras:object[], owner:string}[]} tokens  @param {number} meters  por quadrado
 * @returns {Map<string, object[]>}  id do token → [{ target, value, when?, source, id }]
 */
export function auraEffects(tokens, meters = 1.5) {
	const out = new Map(tokens.map((t) => [t.id, new Map()]));
	for (const from of tokens) {
		if (!from.able) continue;
		for (const a of from.auras) for (const to of tokens) {
			if (to.id === from.id || (to.actor && to.actor === from.actor)) continue;
			if ((from.level ?? "") !== (to.level ?? "")) continue; // outro andar da cena // quem emite já tem os próprios bônus na habilidade
			const ally = to.side === from.side;
			if (a.targets !== "all" && (a.targets === "foes") === ally) continue;
			const far = (gap(from.box, to.box) + 1) * meters;
			if (far > a.range) continue;
			const mine = out.get(to.id);
			if ((mine.get(a.name)?.far ?? Infinity) <= far) continue;
			mine.set(a.name, { far, fx: (a.fx ?? []).map((e, i) => ({ ...e, id: `aura.${a.id}.${i}`, aura: a.name, source: `${a.name} (${from.owner})`, spell: false })) });
		}
	}
	return new Map([...out].map(([id, m]) => [id, [...m.values()].flatMap((x) => x.fx)]));
}

/** Cor do quadrado na régua: até o deslocamento (uma ação), até o dobro (duas ações), corrida até ×4, além disso. */
export function moveStep(cost, speed) {
	if (!(speed > 0)) return "";
	const n = (cost - 0.01) / speed;
	return n <= 1 ? "andar" : n <= 2 ? "dobro" : n <= 4 ? "correr" : "longe";
}
const COLORS = { andar: 0x3fa34d, dobro: 0xe0a526, correr: 0xd9682b, longe: 0xb3261e };
/** Visão do token pelos sentidos da ficha. */
export const sightFor = (senses = {}) => { const dark = num(senses.darkvision); return dark > 0 ? { enabled: true, range: dark, visionMode: "darkvision" } : { enabled: true, range: 0, visionMode: "basic" }; };

const on = (key) => { try { return game.settings.get("trpg", key) !== false; } catch { return true; } };
const OUT = ["inconsciente", "morto", "dead"];

/** Fichas que têm aura de outro agora: ao sumirem da cena, ela sai. */
const TOUCHED = new Set();
/** Refaz as auras da cena; só mexe nas fichas em que algo mudou. */
export function refreshAuras() {
	const scene = globalThis.canvas?.scene;
	if (!scene?.grid?.size) return;
	const docs = [...scene.tokens].filter((t) => t.actor);
	const live = docs.map((t) => ({ id: t.id, actor: t.actor, level: t.level, box: { x: t.x / scene.grid.size, y: t.y / scene.grid.size, side: Math.max(1, num(t.width)) }, side: t.disposition, owner: t.name, able: !t.hidden && !OUT.some((s) => t.actor.statuses?.has?.(s)), auras: on("autoAuras") ? aurasOf(t.actor) : [] }));
	const got = auraEffects(live, num(scene.grid.distance) || 1.5);
	const byActor = new Map(); // a mesma ficha em dois tokens: junta sem repetir
	for (const t of docs) byActor.set(t.actor, [...(byActor.get(t.actor) ?? []), ...got.get(t.id).filter((e) => !(byActor.get(t.actor) ?? []).some((x) => x.aura === e.aura))]);
	for (const actor of TOUCHED) if (!byActor.has(actor)) byActor.set(actor, []); // saiu do mapa ou mudou de cena
	for (const [actor, list] of byActor) {
		const key = JSON.stringify(list);
		if (key === (actor._auraKey ?? "[]")) continue;
		actor._auraKey = key;
		actor._auras = list;
		list.length ? TOUCHED.add(actor) : TOUCHED.delete(actor);
		actor.reset();
		for (const app of Object.values(actor.apps ?? {})) app.render?.(false);
	}
}

/** Liga tudo no Foundry. A régua muda só a cor; se a versão não tiver a classe, fica como era. */
export function bindMap() {
	let timer = null;
	const soon = () => { clearTimeout(timer); timer = setTimeout(() => { try { refreshAuras(); } catch (err) { console.error("TRPG | auras", err); } }, 120); };
	Hooks.on("canvasReady", soon);
	for (const h of ["createToken", "deleteToken", "createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "trpgAuras"]) Hooks.on(h, soon);
	Hooks.on("updateToken", (_t, change) => { if (["x", "y", "width", "disposition", "hidden", "level"].some((k) => k in change)) soon(); });

	const Base = foundry.canvas?.placeables?.tokens?.TokenRuler;
	if (!Base || !CONFIG.Token) return;
	CONFIG.Token.rulerClass = class TrpgTokenRuler extends (CONFIG.Token.rulerClass ?? Base) {
		_getGridHighlightStyle(waypoint, offset) { return this.#paint(super._getGridHighlightStyle(waypoint, offset), waypoint); }
		_getSegmentStyle(waypoint) { return this.#paint(super._getSegmentStyle(waypoint), waypoint); }
		#paint(style, waypoint) {
			// Só para quem pode mexer no token: a cor entregaria o deslocamento de um inimigo
			const move = this.token?.actor?.system?.attributes?.movement;
			if (!move || !this.token.actor.isOwner || !on("moveColors")) return style;
			const step = moveStep(num(waypoint?.measurement?.cost), num(move[waypoint.action]) || num(move.walk));
			if (step && style) style.color = COLORS[step];
			return style;
		}
	};
}
