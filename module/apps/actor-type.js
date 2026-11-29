import ConfigSheet from "./config-sheet.js";
import Actor5e from "../actor/entity.js";

/**
 * A specialized form used to select from a checklist of attributes, traits, or properties
 * @extends {FormApplication}
 */
export default class ActorTypeConfig extends ConfigSheet {
	/** @inheritdoc */
	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "actor-type", "trait-selector"],
		title: "TRPG.CreatureTypeTitle",
		choices: {},
		allowCustom: true,
		minimum: 0,
		maximum: null,
		position: { width: 280 },
	};
	static PARTS = { form: { template: "systems/trpg/templates/apps/actor-type.html" } };

	/* -------------------------------------------- */

	/** @override */
	get id() {
		return `actor-type-${this.document.id}`;
	}

	/* -------------------------------------------- */

	/** @override */
	_prepareContext(options) {
		// Get current value or new default
		let attr = foundry.utils.getProperty(this.document.system, "details.type");
		if (foundry.utils.getType(attr) !== "Object")
			attr = {
				value: attr in CONFIG.TRPG.creatureTypes ? attr : "humanoid",
				subtype: "",
				swarm: "",
				custom: "",
			};

		// Populate choices
		const types = {};
		for (let [k, v] of Object.entries(CONFIG.TRPG.creatureTypes)) {
			types[k] = {
				label: game.i18n.localize(v),
				chosen: attr.value === k,
			};
		}

		// Return data for rendering
		return {
			types: types,
			custom: {
				value: attr.custom,
				label: game.i18n.localize("TRPG.CreatureTypeSelectorCustom"),
				chosen: attr.value === "custom",
			},
			subtype: attr.subtype,
			swarm: attr.swarm,
			sizes: Array.from(Object.entries(CONFIG.TRPG.actorSizes))
				.reverse()
				.reduce((obj, e) => {
					obj[e[0]] = e[1];
					return obj;
				}, {}),
			preview: Actor5e.formatCreatureType(attr) || "–",
		};
	}

	/* -------------------------------------------- */

	/** @override */
	async _updateConfig(event, formData) {
		const typeObject = foundry.utils.expandObject(formData);
		return this.document.update({ "system.details.type": typeObject });
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers                */
	/* -------------------------------------------- */

	/** @inheritdoc */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.element.querySelector("input[name='custom']")?.addEventListener("focusin", this._onCustomFieldFocused.bind(this));
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	_onChangeForm(formConfig, event) {
		super._onChangeForm(formConfig, event);
		const form = event.target.form;
		if (!form) return;
		const typeObject = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(form).object);
		form.elements.namedItem("preview").value = Actor5e.formatCreatureType(typeObject) || "—";
	}

	/* -------------------------------------------- */

	/**
	 * Select the custom radio button when the custom text field is focused.
	 * @param {FocusEvent} event      The original focusin event
	 * @private
	 */
	_onCustomFieldFocused(event) {
		event.target.form.querySelector("input[name='value'][value='custom']").checked = true;
		this._onChangeForm(this.options.form, event);
	}
}
