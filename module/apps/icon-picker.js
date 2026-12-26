import { enhanceA11y } from "../a11y.js";
import { groupFor, iconUpdate, usedIcons } from "../icones.js";
import { bindIconPicker } from "../icones-ui.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

let CATALOG = null;
async function loadIcons() {
	if (!CATALOG) {
		const res = await fetch(`systems/${game.system.id}/data/icones.json`);
		if (!res.ok) throw new Error(`Não foi possível abrir a lista de ícones (${res.status}).`);
		CATALOG = await res.json();
	}
	return CATALOG;
}

/**
 * Trocar o ícone de qualquer item ou o retrato do personagem. O seletor do Foundry só abre para quem pode procurar
 * arquivos (por padrão, jogador "Confiável"); esta janela funciona para qualquer dono da ficha.
 */
export default class IconPicker extends HandlebarsApplicationMixin(ApplicationV2) {
	constructor(doc, options = {}) {
		super(options);
		this.doc = doc;
	}

	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "trpg-forge", "trpg-icons"],
		tag: "div",
		window: { title: "Trocar ícone", icon: "fas fa-image", resizable: true },
		position: { width: 680, height: 600 },
	};

	static PARTS = { main: { template: "systems/trpg/templates/apps/icon-picker.html" } };

	get title() {
		return `${this.doc?.documentName === "Actor" ? "Trocar retrato" : "Trocar ícone"}: ${this.doc?.name ?? ""}`;
	}

	async _prepareContext() {
		return { catalog: await loadIcons() };
	}

	async _onRender(context, options) {
		await super._onRender?.(context, options);
		const doc = this.doc;
		const actor = doc.documentName === "Actor" ? doc : doc.actor;
		bindIconPicker(this.element.querySelector(".trpg-ico-root"), {
			catalog: context.catalog,
			current: doc.img,
			used: usedIcons(actor),
			group: groupFor(doc),
			canBrowse: game.user.can("FILES_BROWSE"),
			onBrowse: (set) => new foundry.applications.apps.FilePicker.implementation({ type: "image", current: doc.img, callback: set }).render({ force: true }),
			onPick: (path) => this.pick(path),
		});
		enhanceA11y(this.element);
	}

	/** Grava e fecha. Se o Foundry recusar, a janela fica aberta para tentar outro. */
	async pick(path) {
		if (!this.doc.isOwner) return void ui.notifications.warn("Só o dono da ficha pode trocar o ícone.");
		try {
			await this.doc.update(iconUpdate(this.doc, path));
		} catch (err) {
			console.error(err);
			return void ui.notifications.error("O Foundry não aceitou essa imagem. Escolha outra.");
		}
		await this.close();
	}
}

/** Uma janela por documento: clicar de novo traz a mesma para a frente. */
const OPEN = new Map();
export async function openIconPicker(doc) {
	const old = OPEN.get(doc.uuid);
	if (old?.rendered) return void old.bringToFront();
	try {
		await loadIcons();
	} catch (err) {
		return void ui.notifications.error(err.message);
	}
	const app = new IconPicker(doc);
	OPEN.set(doc.uuid, app);
	await app.render({ force: true });
}

/** Ação "editImage" das fichas (substitui a do Foundry). */
export function onEditImage(event) {
	event?.preventDefault?.();
	if (this.isEditable) void openIconPicker(this.document);
}
