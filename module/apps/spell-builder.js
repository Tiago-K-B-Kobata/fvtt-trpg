import { enhanceA11y } from "../a11y.js";
import { acervoIcon } from "../acervo.js";
import { bindMontadorUI, LABELS, montadorContext } from "../montador.js";
import { loadAcervo } from "./spell-compendium.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Montador de Magias (mestre): cria uma magia própria com as mesmas peças das magias do livro.
 * Com ator, vai para o grimório dele; sem ator, para a aba Itens.
 */
export default class SpellBuilder extends HandlebarsApplicationMixin(ApplicationV2) {
	constructor(actor, options = {}) {
		super(options);
		this.actor = actor ?? null;
	}

	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "trpg-forge", "trpg-spell-builder"],
		tag: "div",
		window: { title: "Montador de Magias", icon: "fas fa-wand-magic-sparkles", resizable: true },
		position: { width: 920, height: 700 },
	};

	static PARTS = { main: { template: "systems/trpg/templates/apps/spell-builder.html", scrollable: [".trpg-forge-form", ".trpg-forge-side"] } };

	get title() {
		return this.actor ? `Montador de Magias — ${this.actor.name}` : "Montador de Magias";
	}

	async _prepareContext() {
		this._spells = (await loadAcervo()).spells;
		return { ...montadorContext(), createLabel: this.actor ? "Criar no grimório" : "Criar na aba Itens" };
	}

	_onRender(context, options) {
		queueMicrotask(() => enhanceA11y(this.element));
		super._onRender?.(context, options);
		bindMontadorUI(this.element.querySelector(".trpg-mm-root"), {
			spells: this._spells,
			onCreate: async (data) => {
				data.img = acervoIcon({ descriptor: LABELS.school[data.system.school] ?? "" });
				try {
					if (this.actor) await this.actor.createEmbeddedDocuments("Item", [data]);
					else await foundry.documents.Item.implementation.create(data);
					ui.notifications.info(`${data.name} criada ${this.actor ? `no grimório de ${this.actor.name}` : "na aba Itens"}.`);
				} catch (err) {
					console.error("Montador: não foi possível criar a magia", err);
					ui.notifications.error(`Não foi possível criar ${data.name} (veja o console, F12).`);
				}
			},
		});
	}
}

/** Abre uma janela por ator (ou a geral); se já está aberta, traz para a frente sem perder o que foi digitado. */
export function openSpellBuilder(actor = null) {
	const id = `trpg-montador-${(actor?.uuid ?? "mundo").replace(/[^a-zA-Z0-9_-]/g, "-")}`;
	const open = foundry.applications.instances?.get(id);
	if (open) return open.bringToFront?.();
	return new SpellBuilder(actor, { id }).render({ force: true });
}
