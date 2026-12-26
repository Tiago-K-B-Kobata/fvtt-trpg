import { enhanceA11y } from "../a11y.js";
import { bindRoll20 } from "../roll20-ui.js";
import { loadLibrary } from "./wizard.js";

const { ApplicationV2 } = foundry.applications.api;

/** Janela "Importar do Roll20": confere os nomes e os números antes de criar a ficha. */
export default class Roll20Importer extends ApplicationV2 {
	/** @param {{sheet: object, confirm: string, onData: (data: object) => Promise<any>}} o */
	constructor({ sheet, confirm, onData, ...options }) {
		super(options);
		Object.assign(this, { sheetData: sheet, confirmLabel: confirm, onData });
	}

	static DEFAULT_OPTIONS = {
		id: "trpg-roll20",
		classes: ["dnd5e", "trpg-config-app", "trpg-roll20"],
		window: { title: "Importar do Roll20", icon: "fas fa-file-import", resizable: true },
		position: { width: 760, height: 720 },
	};

	async _prepareContext() {
		this.lib = await loadLibrary();
		return {};
	}

	async _renderHTML() { return ""; }

	_replaceHTML(_result, content) {
		content.replaceChildren(document.createElement("div"));
		const root = content.firstElementChild;
		root.className = "trpg-r20-root";
		bindRoll20(root, {
			sheet: this.sheetData, lib: this.lib, xp: CONFIG.TRPG.CHARACTER_EXP_LEVELS, confirm: this.confirmLabel,
			draft: (data) => new CONFIG.Actor.documentClass(foundry.utils.deepClone(data)),
			onConfirm: async (data) => {
				try { await this.onData(data); await this.close(); } catch (err) {
					console.error("TRPG | Roll20", err);
					ui.notifications.error("Não foi possível criar a ficha. Suas escolhas continuam aqui (detalhes no console, F12).");
				}
			},
			onCancel: () => this.close(),
		});
		queueMicrotask(() => enhanceA11y(root));
	}
}

/** Abre a janela; só uma por vez. */
export async function openRoll20(o) {
	await foundry.applications.instances?.get("trpg-roll20")?.close();
	try { await loadLibrary(); } catch (err) { console.error("TRPG | Roll20", err); return void ui.notifications.error("Não foi possível carregar os dados dos livros (veja o console, F12)."); }
	return new Roll20Importer(o).render({ force: true });
}
