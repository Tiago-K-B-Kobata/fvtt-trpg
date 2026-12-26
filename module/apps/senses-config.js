import ConfigSheet from "./config-sheet.js";
/**
 * A simple form to set Actor movement speeds.
 * @extends {DocumentSheet}
 */
export default class ActorSensesConfig extends ConfigSheet {
	/** @inheritdoc */
	static DEFAULT_OPTIONS = {
		classes: ["dnd5e"],
		position: { width: 300 },
	};
	static PARTS = { form: { template: "systems/trpg/templates/apps/senses-config.html" } };

	/* -------------------------------------------- */

	/** @inheritdoc */
	get title() {
		return `${game.i18n.localize("TRPG.SensesConfig")}: ${this.document.name}`;
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	_prepareContext(options) {
		const senses = this.document._source.system.attributes.senses; // valor base, sem efeitos ativos
		const data = {
			senses: {},
			special: senses.special ?? "",
			units: senses.units,
			movementUnits: CONFIG.TRPG.movementUnits,
		};
		for (let [name, label] of Object.entries(CONFIG.TRPG.senses)) {
			const v = senses[name];
			data.senses[name] = {
				label: game.i18n.localize(label),
				value: Number.isNumeric(v) ? v.toNearest(0.1) : 0,
			};
		}
		return data;
	}
}
