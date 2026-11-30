import { confirmDelete } from "../confirm-delete.js";
import { enhanceA11y } from "../a11y.js";
import { flagList } from "../rules.js";
import { bindForgeUI } from "../forja-ui.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

let FORGE_CACHE = null;
async function loadForge() {
	if (!FORGE_CACHE) {
		const res = await fetch(`systems/${game.system.id}/data/forja.json`);
		if (!res.ok) throw new Error(`Forja: não foi possível carregar os dados (${res.status})`);
		FORGE_CACHE = await res.json();
	}
	return FORGE_CACHE;
}

/**
 * Forja de armas e armaduras (aberta pelo Inventário): calcula preço e fabricação pelo livro e guarda um
 * histórico por personagem em flags.trpg.forge (planejando / forjado). "Criar na ficha" adiciona o item.
 */
export default class ForgeApp extends HandlebarsApplicationMixin(ApplicationV2) {
	constructor(actor, options = {}) {
		super(options);
		this.actor = actor;
	}

	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "trpg-forge"],
		tag: "div",
		window: { title: "Forja", icon: "fas fa-hammer", resizable: true },
		position: { width: 860, height: 680 },
	};

	static PARTS = { main: { template: "systems/trpg/templates/apps/forge.html", scrollable: [".trpg-forge-form", ".trpg-forge-side"] } };

	get title() {
		return `Forja — ${this.actor?.name ?? ""}`;
	}

	_history() {
		return flagList(this.actor.getFlag("trpg", "forge")).sort((a, b) => (b.criado ?? 0) - (a.criado ?? 0));
	}

	async _prepareContext() {
		const data = await loadForge();
		return { data, origem: data.origem, bonuses: [0, 1, 2, 3, 4, 5] };
	}

	_onRender(context, options) {
		queueMicrotask(() => enhanceA11y(this.element)); // teclado e leitor de tela
		super._onRender?.(context, options);
		const add = async (entry) => {
			const id = foundry.utils.randomID();
			await this.actor.setFlag("trpg", `forge.${id}`, { ...entry, id });
			return this._history();
		};
		bindForgeUI(this.element, {
			data: context.data,
			history: this._history(),
			artifice: this.actor.getFlag("trpg", "forgeArtifice") ?? "",
			onArtifice: (v) => this.actor.setFlag("trpg", "forgeArtifice", v),
			onSave: add,
			onCreate: async (itemData, entry) => {
				try {
					await this.actor.createEmbeddedDocuments("Item", [itemData]);
				} catch (err) {
					console.error("Forja: não foi possível criar o item", err);
					ui.notifications?.error(`Forja: não foi possível criar ${itemData.name} (veja o console, F12).`);
					return this._history();
				}
				ui.notifications?.info(`${itemData.name} criado no inventário de ${this.actor.name}.`);
				return add(entry);
			},
			onStatus: async (h, status) => {
				await this.actor.setFlag("trpg", `forge.${h.id}.status`, status);
				return this._history();
			},
			onDelete: async (h, event) => {
				if (!(await confirmDelete(h.nome, event, "do histórico da forja"))) return this._history();
				await this.actor.unsetFlag("trpg", `forge.${h.id}`);
				return this._history();
			},
		});
	}
}
