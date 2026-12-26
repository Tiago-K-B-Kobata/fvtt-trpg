import { acervoContext, acervoIcon, acervoItemData, acervoMatcher, acervoUpdate, bindAcervoUI } from "../acervo.js";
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
 * Magias do grimório que vieram do livro: completa área, dano, teste e efeitos por turno que faltavam.
 * Mostra a lista antes de gravar; o que o jogador mudou à mão não é tocado.
 */
export async function updateSpellsFromAcervo(actor) {
	const { spells } = await loadAcervo();
	const find = acervoMatcher(spells);
	const updates = [];
	for (const item of actor.items) {
		if (item.type !== "spell") continue;
		const s = find(item);
		const u = s && acervoUpdate(item.toObject(), s);
		if (u) updates.push({ _id: item.id, "flags.trpg.acervoId": s.id, ...u, name: item.name });
	}
	if (!updates.length) return ui.notifications.info("As magias do grimório já estão em dia com o Acervo.");
	const esc = foundry.utils.escapeHTML;
	const ok = await foundry.applications.api.DialogV2.confirm({
		classes: ["dnd5e", "trpg-config-app"],
		window: { title: `Atualizar ${updates.length} magia${updates.length > 1 ? "s" : ""}?` },
		content: `<p>Área, dano, teste e efeitos por turno serão completados. O que você mudou à mão fica como está.</p><p>${updates.map((u) => esc(u.name)).join(", ")}.</p>`,
		rejectClose: false,
	});
	if (!ok) return;
	await actor.updateEmbeddedDocuments("Item", updates.map(({ name, ...u }) => u));
	ui.notifications.info(`${updates.length} magia${updates.length > 1 ? "s atualizadas" : " atualizada"}.`);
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
