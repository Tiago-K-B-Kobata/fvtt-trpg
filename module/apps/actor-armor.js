import ConfigSheet from "./config-sheet.js";
/**
 * Interface for managing a character's armor calculation.
 * @extends {DocumentSheet}
 */
export default class ActorArmorConfig extends ConfigSheet {
	/** @inheritdoc */
	static DEFAULT_OPTIONS = {
		id: "actor-armor-config",
		classes: ["dnd5e", "actor-armor-config"],
		position: { width: 320 },
	};
	static PARTS = { form: { template: "systems/trpg/templates/apps/actor-armor.html" } };

	/* -------------------------------------------- */

	/** @inheritdoc */
	get title() {
		return `${game.i18n.localize("TRPG.ArmorConfig")}: ${this.document.name}`;
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	async _prepareContext() {
		// Get actor AC data
		const actorData = foundry.utils.deepClone(this.document.system);
		const ac = foundry.utils.getProperty(actorData, "attributes.ac");

		// Get configuration data for the calculation mode
		let cfg = CONFIG.TRPG.armorClasses[ac.calc];
		if (!cfg) {
			ac.calc = "flat";
			cfg = CONFIG.TRPG.armorClasses.flat;
		}

		// Return context data
		return {
			ac: ac,
			calculations: CONFIG.TRPG.armorClasses,
			// Fixa/Natural: o campo edita a BASE gravada; mostrar a CA calculada (com condições) e salvar a gravaria como base
			value: ["flat", "natural"].includes(ac.calc) ? (this.document._source?.system?.attributes?.ac?.flat ?? ac.flat) : this.document._computeArmorClass(actorData).value,
			valueDisabled: !["flat", "natural"].includes(ac.calc),
			formula: ac.calc === "custom" ? ac.formula : cfg.formula,
			formulaDisabled: ac.calc !== "custom",
		};
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	async _updateConfig(event, formData) {
		const ac = foundry.utils.expandObject(formData).ac;
		return this.document.update({ "system.attributes.ac": ac });
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers                */
	/* -------------------------------------------- */

	/** @inheritdoc */
	async _onChangeForm(formConfig, event) {
		await super._onChangeForm(formConfig, event);
		const form = event.target.form;
		if (!form) return;

		// Reference actor data
		let actorData = this.document.toObject(false);
		let ac = actorData.system.attributes.ac;

		// Reference form data
		const calc = form.elements["ac.calc"].value;
		const cfg = CONFIG.TRPG.armorClasses[calc];
		const enableFlat = ["flat", "natural"].includes(calc);

		// Handle changes to the calculation mode specifically
		let formula = form.elements["ac.formula"].value;
		let flat = form.elements["ac.flat"].value;
		if (event.target.name === "ac.calc") {
			formula = calc === "custom" ? ac.formula : cfg.formula;
			if (enableFlat) flat = ac.flat;
		}

		// Recompute effective AC
		actorData = foundry.utils.mergeObject(actorData, { "system.attributes.ac": { calc, formula } });
		if (enableFlat) actorData.system.attributes.ac.flat = flat;
		ac = this.document._computeArmorClass(actorData.system);

		// Update fields
		form.elements["ac.formula"].value = ac.formula;
		form.elements["ac.formula"].disabled = calc !== "custom";
		form.elements["ac.flat"].value = enableFlat ? ac.flat : ac.value;
		form.elements["ac.flat"].disabled = !enableFlat;
	}
}
