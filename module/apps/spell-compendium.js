import { acervoContext, acervoIcon, acervoItemData, bindAcervoUI } from "../acervo.js";
import { enhanceA11y } from "../a11y.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

let ACERVO_CACHE = null;
/** Carrega data/acervo-magias.json uma vez por sessão. */
export async function loadAcervo() {
	if (!ACERVO_CACHE) {
		const res = await fetch(`systems/${game.system.id}/data/acervo-magias.json`);
		if (!res.ok) throw new Error(`Acervo de Magias: não foi possível carregar (${res.status})`);
		ACERVO_CACHE = await res.json();
	}
	return ACERVO_CACHE;
}

/**
 * Acervo de Magias: busca e filtros sobre ~840 magias; "Adicionar" cria a magia no grimório do ator
 * com o texto completo. Filtra no próprio DOM (sem re-renderizar) para ficar leve.
 */
export default class SpellCompendium extends HandlebarsApplicationMixin(ApplicationV2) {
	constructor(actor, options = {}) {
		super(options);
		this.actor = actor;
	}

	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "trpg-acervo"],
		tag: "div",
		window: { title: "Acervo de Magias", icon: "fas fa-book-open", resizable: true },
		position: { width: 760, height: 640 },
	};

	static PARTS = { main: { template: "systems/trpg/templates/apps/spell-compendium.html", scrollable: [".trpg-acervo-list"] } };

	get title() {
		return `Acervo de Magias — ${this.actor?.name ?? ""}`;
	}

	async _prepareContext() {
		const data = await loadAcervo();
		const owned = new Set((this.actor?.items ?? []).filter((i) => i.type === "spell").flatMap((i) => [i.getFlag?.("trpg", "acervoId"), i.name]).filter(Boolean));
		return acervoContext(data, owned);
	}

	_onRender(context, options) {
		queueMicrotask(() => enhanceA11y(this.element)); // teclado e leitor de tela
		super._onRender?.(context, options);
		bindAcervoUI(this.element, {
			spells: context.spells,
			total: context.total,
			onAdd: async (spell, prefer) => {
				if (!this.actor?.isOwner) {
					ui.notifications?.warn("Você não pode editar este personagem.");
					return false;
				}
				try {
					await this.actor.createEmbeddedDocuments("Item", [acervoItemData(spell, { img: acervoIcon(spell), prefer })]);
				} catch (err) {
					console.error("Acervo: não foi possível adicionar a magia", err);
					ui.notifications?.error(`Acervo: não foi possível adicionar ${spell.name} (veja o console, F12).`);
					return false;
				}
				ui.notifications?.info(`${spell.name} adicionada ao grimório de ${this.actor.name}.`);
				return true;
			},
		});
	}
}
