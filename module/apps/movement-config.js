import ConfigSheet from "./config-sheet.js";
/**
 * A simple form to set actor movement speeds
 * @extends {DocumentSheet}
 */
export default class ActorMovementConfig extends ConfigSheet {
	/** @override */
	static DEFAULT_OPTIONS = {
		classes: ["dnd5e"],
		position: { width: 300 },
	};
	static PARTS = { form: { template: "systems/trpg/templates/apps/movement-config.html" } };

	/* -------------------------------------------- */

	/** @override */
	get title() {
		return `${game.i18n.localize("TRPG.MovementConfig")}: ${this.document.name}`;
	}

	/* -------------------------------------------- */

	/** @override */
	_prepareContext(options) {
		const sourceMovement = this.document._source.system.attributes.movement; // valor base, sem efeitos ativos
		const data = {
			movement: foundry.utils.deepClone(sourceMovement),
			units: CONFIG.TRPG.movementUnits,
		};
		for (let [k, v] of Object.entries(data.movement)) {
			if (["units", "hover"].includes(k)) continue;
			data.movement[k] = Number.isNumeric(v) ? v.toNearest(0.1) : 0;
		}
		return data;
	}
}
