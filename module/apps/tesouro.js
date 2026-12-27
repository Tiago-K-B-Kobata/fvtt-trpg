import { enhanceA11y } from "../a11y.js";
import { askChest, askCollect, chest, chestFree, dropItem, giveCoins, heirs, identifyInChest, isEnchanted, isSpareAttack, peek, setCoins, storeEntries, weaponName } from "../bau.js";
import { bindTreasure, newState } from "../tesouro-ui.js";
import { catalogOf, rerollEntry, rollTreasure } from "../tesouro.js";
import { userTargets } from "../target-results.js";
import { loadLibrary } from "./wizard.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const ID = "trpg-treasure";
const die = (sides) => 1 + Math.floor(CONFIG.Dice.randomUniform() * sides);
let draft = null; // o sorteio que o mestre ainda não guardou sobrevive a fechar a janela

/** Inimigos do combate ou marcados, juntando os iguais. */
export function foesFrom(kind) {
	const actors = kind === "combat" ? [...(game.combat?.combatants ?? [])].map((c) => c.actor) : userTargets().map((t) => t.actor);
	const out = [];
	for (const a of actors) {
		if (!a || a.hasPlayerOwner) continue;
		const row = { name: a.name, nd: a.system.details?.cr ?? a.flags?.trpg?.npc?.cr ?? (a.type === "character" ? a.system.details?.level : null) ?? 1, count: 1, kind: a.flags?.trpg?.treasure ?? "padrao" };
		const same = out.find((o) => o.name === row.name && o.nd === row.nd && o.kind === row.kind);
		if (same) same.count++; else out.push(row);
	}
	if (!out.length) ui.notifications.warn(kind === "combat" ? "Não há inimigos no combate." : "Marque (T) os inimigos vencidos antes.");
	return out;
}

/** O que dá para guardar: objetos da mochila (arma natural e item da forma selvagem não). */
const storable = (a) => a.items.filter((i) => ["weapon", "equipment", "consumable", "tool", "loot", "backpack"].includes(i.type) && i.system.weaponType !== "natural" && !i.flags?.trpg?.form).map((i) => ({ uuid: i.uuid, name: i.name, qty: Number(i.system.quantity) || 1 })).sort((x, y) => x.name.localeCompare(y.name));

/** Inimigos caídos na cena, e os marcados, que ainda carregam alguma coisa. */
export function fallenNow() {
	const out = new Map(), aimed = new Set(userTargets().map((t) => t.actor));
	for (const t of [...(canvas?.tokens?.placeables ?? [])]) {
		const a = t.actor; if (!a || a.hasPlayerOwner || out.has(a.uuid)) continue;
		if (!aimed.has(a) && !(Number(a.system.attributes?.hp?.max) > 0 && Number(a.system.attributes.hp.value) <= 0)) continue;
		const items = a.items.filter((i) => ["weapon", "equipment", "consumable", "tool", "loot", "backpack"].includes(i.type) && i.system.weaponType !== "natural" && !i.flags?.trpg?.form && !isSpareAttack(a, i)).map((i) => ({ id: i.id, name: a.flags?.trpg?.creature && i.type === "weapon" ? weaponName(i.name) : i.name, qty: Number(i.system.quantity) || 1, magic: isEnchanted(i) }));
		const coins = Object.fromEntries(["pp", "gp", "sp", "cp"].map((k) => [k, Math.max(0, Number(a.system.currency?.[k]) || 0)]));
		if (items.length || Object.values(coins).some(Boolean)) out.set(a.uuid, { uuid: a.uuid, name: t.document?.name ?? a.name, items, coins });
	}
	return [...out.values()];
}

/** Tesouro: o mestre sorteia, revisa e guarda; o baú do grupo aparece para todos. */
export default class Treasure extends ApplicationV2 {
	static DEFAULT_OPTIONS = {
		id: ID, classes: ["dnd5e", "trpg-config-app", "trpg-hazards-app", "trpg-treasure-app"],
		window: { title: "Tesouro", icon: "fas fa-gem", resizable: true },
		position: { width: 880, height: 640 },
	};

	/** Abre no sorteio já com estes inimigos (aba Encontro). */
	static withFoes(foes) { draft = { ...(draft ?? newState()), tab: "roll", foes, list: [], rolled: false }; const open = foundry.applications.instances?.get(ID); if (open) { Object.assign(open.state, draft); draft = open.state; } return Treasure.open("roll"); }
	static open(tab = null) {
		const open = foundry.applications.instances?.get(ID);
		if (open) { if (tab) { open.state.tab = tab; open.view?.refresh(); } open.bringToFront?.(); return open; }
		const app = new Treasure(game.user.isGM ? {} : { window: { title: "Baú do grupo" }, position: { width: 560, height: 520 } });
		app.state = game.user.isGM ? (draft ??= newState()) : newState(false);
		if (tab) app.state.tab = tab;
		return app.render({ force: true });
	}

	async _prepareContext() { this.lib = await loadLibrary(); this.catalog ??= game.user.isGM ? catalogOf(this.lib) : []; return {}; }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = `<div class="trpg-hz trpg-loot"></div>`; }

	/** O nome verdadeiro de cada item escondido, só no computador do mestre. */
	async _names(c) {
		for (const x of c.items) if (x.data.flags?.trpg?.unknown && !this.names[x.id]) { this.names[x.id] = await peek(x.data) || "não está mais no compêndio"; this.view?.refresh(); }
	}

	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		const gm = game.user.isGM;
		this.names = {};
		const ctx = () => { const c = chest(); if (gm) void this._names(c); return { gm, lib: this.lib, catalog: this.catalog, chest: c, free: chestFree(), names: this.names, fallen: gm ? fallenNow() : [], heirs: heirs().filter((a) => gm || a.isOwner).map((a) => ({ uuid: a.uuid, name: a.name, mine: a.isOwner, items: storable(a) })) }; };
		this.view = bindTreasure(this.element.querySelector(".trpg-loot"), this.state, ctx, {
			load: foesFrom,
			roll: (s) => rollTreasure(s.foes, this.lib, die),
			again: (e) => rerollEntry(e, this.lib, die),
			store: async (s) => { await storeEntries(s.list, this.lib); return true; },
			coins: setCoins, pay: giveCoins, reveal: identifyInChest,
			collect: async (uuid, ids, o) => { const a = await fromUuid(uuid); if (!a) return true; try { return await askCollect(a, ids, o, this.lib); } catch (err) { console.error("TRPG | espólio", err); ui.notifications.error("Não consegui recolher. Nada mudou: tente de novo."); return false; } },
			deposit: (uuid, qty) => askChest("deposit", { uuid, qty }),
			give: (id, uuid, qty) => askChest("take", { id, uuid, qty }),
			trash: async (id, shift) => { const x = chest().items.find((i) => i.id === id); if (x && (shift || await DialogV2.confirm({ window: { title: "Jogar fora?" }, classes: ["dnd5e", "trpg-config-app"], content: `<p><strong>${foundry.utils.escapeHTML(x.data.name)}</strong> some do baú. Não dá para desfazer.</p>`, yes: { label: "Jogar fora" }, no: { label: "Cancelar", default: true }, rejectClose: false }) === true)) await dropItem(id); },
		});
		const later = foundry.utils.debounce(() => { if (this.element.contains(document.activeElement) && document.activeElement.matches("input[type=text], input[type=search]")) return; this.view.refresh(); enhanceA11y(this.element); }, 60);
		this._hooks = ["trpgChest", "createActor", "deleteActor", "createItem", "deleteItem", "updateItem", "updateActor", "targetToken", "canvasReady", "deleteToken"].map((h) => [h, Hooks.on(h, later)]);
		queueMicrotask(() => enhanceA11y(this.element));
	}

	_onClose(options) {
		super._onClose?.(options);
		for (const [h, id] of this._hooks ?? []) Hooks.off(h, id);
	}
}
