import { enhanceA11y } from "../a11y.js";
import { bindBestiary, newState } from "../criaturas-ui.js";
import { creatureData, TYPE_ICON } from "../criaturas.js";
import Reveal from "./conhecimento.js";
import { crText, readTable } from "../encontro.js";
import { heirs } from "../bau.js";
import { createNpc, placeNpcs } from "./gerador.js";
import Treasure, { foesFrom } from "./tesouro.js";
import { loadLibrary } from "./wizard.js";

const { ApplicationV2 } = foundry.applications.api;
const ID = "trpg-bestiary";
let state = null; // busca e escolha sobrevivem a fechar a janela

/** Ficha da criatura no mundo: usa a que já veio do Bestiário ou cria na pasta "Bestiário". */
export async function bringCreature(c) {
	const have = [...game.actors].find((a) => a.type === "npc" && a.flags?.trpg?.creature?.id === c.id && a.flags.trpg.creature.book === (c.book ?? "basico"));
	if (have) return have;
	const lib = await loadLibrary();
	const Doc = CONFIG.Actor.documentClass;
	const data = creatureData(c, lib, { draft: (d) => new Doc(foundry.utils.deepClone(d)), sizes: CONFIG.TRPG.tokenSizes });
	const folder = game.folders.find((f) => f.type === "Actor" && f.name === "Bestiário") ?? (await foundry.documents.Folder.create({ name: "Bestiário", type: "Actor", color: "#7a1f1f" }));
	return Doc.create({ ...data, folder: folder.id });
}

/** Fichas no mapa, lado a lado a partir do ponto. Cada uma com PV próprios (token solto da ficha). */
export async function placeCreature(c, count = 1, at = null) {
	const scene = canvas.scene;
	if (!scene) return void ui.notifications.warn("Abra uma cena primeiro.");
	const actor = await bringCreature(c);
	const grid = scene.grid.size;
	const side = (actor.prototypeToken.width || 1) * grid;
	const start = at ?? canvas.stage.pivot;
	const cols = Math.ceil(Math.sqrt(count));
	const docs = [];
	for (let i = 0; i < count; i++) {
		const x = Math.round((start.x - side / 2) / grid) * grid + (i % cols) * side;
		const y = Math.round((start.y - side / 2) / grid) * grid + Math.floor(i / cols) * side;
		docs.push((await actor.getTokenDocument({ x, y, actorLink: false, ...(count > 1 ? { name: `${c.name} ${i + 1}` } : {}) })).toObject());
	}
	return scene.createEmbeddedDocuments("Token", docs);
}

/** XP igual para quem participou, com aviso no chat (e quem já pode subir). */
async function giveXp(e, party) {
	const up = [];
	for (const p of party) {
		const a = await fromUuid(p.uuid);
		if (!a) continue;
		const xp = (Number(a.system.details.xp.value) || 0) + e.each;
		await a.update({ "system.details.xp.value": xp });
		const need = CONFIG.TRPG.CHARACTER_EXP_LEVELS[Number(a.system.details.level) || 0];
		if (need !== undefined && xp >= need) up.push(a.name);
	}
	const esc = foundry.utils.escapeHTML;
	await foundry.documents.ChatMessage.create({ speaker: { alias: "Experiência" }, content: `<p><i class="fas fa-star" aria-hidden="true"></i> <strong>${e.each.toLocaleString("pt-BR")} XP</strong> para ${esc(party.map((p) => p.name).join(", "))}.</p>${up.length ? `<p>${esc(up.join(", "))} já ${up.length > 1 ? "podem" : "pode"} subir de nível!</p>` : ""}` });
	return true;
}

/** Bestiário (só o mestre): procurar, ler, abrir a ficha, pôr no mapa. */
export default class Bestiary extends ApplicationV2 {
	static DEFAULT_OPTIONS = {
		id: ID, classes: ["dnd5e", "trpg-config-app", "trpg-hazards-app", "trpg-bestiary-app"],
		window: { title: "Bestiário", icon: "fas fa-dragon", resizable: true },
		position: { width: 840, height: 660 },
	};
	static open() {
		if (!game.user.isGM) return null;
		const open = foundry.applications.instances?.get(ID);
		if (open) { open.bringToFront?.(); return open; }
		return new Bestiary().render({ force: true });
	}
	async _prepareContext() { this.lib = await loadLibrary(); return {}; }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = `<div class="trpg-hz trpg-bt"></div>`; }
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		const names = new Map(this.lib.spells.map((s) => [s.id, s.name]));
		this.view = bindBestiary(this.element.querySelector(".trpg-bt"), this.lib.creatures.filter((c) => !this.lib.off?.has(c.book)), (state ??= newState()), () => ({ party: heirs().map((a) => ({ uuid: a.uuid, name: a.name, level: Number(a.system.details.level) || 0 })), table: readTable(game.settings.get("trpg", "xpTable")), scene: Boolean(canvas?.scene), spellName: (id) => names.get(id) ?? id }), {
			reveal: (c) => Reveal.open({ ...c, img: TYPE_ICON[c.type] }),
			open: async (c) => (await bringCreature(c)).sheet.render(true),
			place: async (c, n) => { if (await placeCreature(c, n)) ui.notifications.info(`${n > 1 ? `${n}× ` : ""}${c.name} no mapa.`); },
			load: (kind) => foesFrom(kind).map((f) => ({ name: f.name, cr: crText(f.nd), count: f.count, pct: 100, kind: f.kind })),
			loot: (foes) => Treasure.withFoes(foes.map((f) => ({ name: f.name, nd: f.cr, count: Number(f.count) || 1, kind: f.kind ?? "padrao" }))),
			placeAll: async (foes) => { for (const f of foes) await placeCreature(state.made[f.id] ?? this.lib.creatures.find((c) => c.id === f.id), Math.max(1, Number(f.count) || 1)); },
			npc: {
				lib: this.lib,
				create: async (list, { place }) => {
					const actors = [];
					for (const n of list) { const a = await createNpc(n, this.lib); n.uuid = a.uuid; actors.push(a); }
					if (place) await placeNpcs(actors);
					ui.notifications.info(`${actors.length > 1 ? `${actors.length} NPCs criados` : `${actors[0].name} criado`} na pasta NPCs.`);
				},
				models: () => game.settings.get("trpg", "npcModels")?.list ?? [],
				saveModels: (list) => game.settings.set("trpg", "npcModels", { list }),
				open: async (uuid) => { const a = await fromUuid(uuid); if (a) a.sheet.render(true); else ui.notifications.warn("Essa ficha foi apagada."); },
				fail: () => ui.notifications.error("Não foi possível terminar. Tente de novo (detalhes no console, F12)."),
			},
			give: giveXp,
			drag: (c, ev) => ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "trpgCreature", id: c.id, ...(c.varied ? { varied: c } : {}) })),
		});
		this._hook = Hooks.on("canvasReady", () => this.view.refresh());
		queueMicrotask(() => enhanceA11y(this.element));
	}
	_onClose(options) { super._onClose?.(options); Hooks.off("canvasReady", this._hook); }
}
/** Arrastar da lista para o mapa. */
export function onDropCreature(_canvas, data) {
	if (data?.type !== "trpgCreature" || !game.user.isGM) return true;
	loadLibrary().then((lib) => { const c = data.varied ?? lib.creatures.find((x) => x.id === data.id); if (c) return placeCreature(c, 1, { x: data.x, y: data.y }); });
	return false;
}
