import ActiveEffect5e from "../active-effect.js";
import TraitSelector from "../apps/trait-selector.js";

/**
 * Override and extend the core ItemSheet implementation to handle specific item types
 * @extends {ItemSheet}
 */
export default class ItemSheet5e extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2) {
	constructor(...args) {
		super(...args);

		// Expand the default size of the class sheet
		if (this.item.type === "class") {
			this.position.width = 600;
			this.position.height = 680;
		}
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "sheet", "item"],
		position: { width: 560, height: 400 },
		window: { resizable: true },
		form: { submitOnChange: true },
	};
	static PARTS = { sheet: { template: "systems/trpg/templates/sheet-body.html", scrollable: [".tab.details"] } };
	static TABS = { primary: { initial: "description", tabs: ["description", "details", "effects"].map((id) => ({ id })) } };

	/* -------------------------------------------- */

	/** @inheritdoc */
	get template() {
		const path = "systems/trpg/templates/items";
		return `${path}/${this.item.type}.html`;
	}

	/* -------------------------------------------- */

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		context.sheetTemplate = this.template;
		context.item = this.item.toObject(false);
		context.owner = this.item.isOwner;
		context.editable = this.isEditable;
		context.cssClass = this.isEditable ? "editable" : "locked";
		context.system = context.item.system;
		context.labels = this.item.labels;
		context.config = CONFIG.TRPG;
		context.idj = game.settings.get("trpg", "idjMode");

		// Item Type, Status, and Details
		context.itemType = game.i18n.localize(`TYPES.Item.${context.item.type}`);
		context.itemStatus = this._getItemStatus(context.item);
		context.itemProperties = this._getItemProperties(context.item);
		context.isPhysical = context.system.hasOwnProperty("quantity");

		// Potential consumption targets
		context.abilityConsumptionTargets = this._getItemConsumptionTargets(context.item);

		// Action Details
		context.hasAttackRoll = this.item.hasAttack;
		context.isHealing = context.system.actionType === "heal";
		context.isFlatDC = foundry.utils.getProperty(context.item, "system.save.scaling") === "flat";
		context.isLine = ["line", "wall"].includes(context.system.target?.type);

		// Original maximum uses formula
		const sourceMax = foundry.utils.getProperty(this.item._source, "system.uses.max");
		if (sourceMax) context.system.uses.max = sourceMax;

		// Armor Class
		context.isArmor = context.system.armor?.type in context.config.armorTypes;
		context.hasAC = context.isArmor || context.isMountable;

		// Prepare Active Effects
		context.effects = ActiveEffect5e.prepareActiveEffectCategories(this.item.effects);

		context.descriptionHTML = await foundry.applications.ux.TextEditor.enrichHTML(context.system.description.value, {
			secrets: this.item.isOwner,
		});
		return context;
	}

	/* -------------------------------------------- */

	/**
	 * Get the valid item consumption targets which exist on the actor
	 * @param {Object} item         Item data for the item being displayed
	 * @return {{string: string}}   An object of potential consumption targets
	 * @private
	 */
	_getItemConsumptionTargets(item) {
		const consume = item.system.consume || {};
		if (!consume.type) return [];
		const actor = this.item.actor;
		if (!actor) return {};

		// Ammunition
		if (consume.type === "ammo") {
			return actor.itemTypes.consumable.reduce(
				(ammo, i) => {
					if (i.system.consumableType === "ammo") {
						ammo[i.id] = `${i.name} (${i.system.quantity})`;
					}
					return ammo;
				},
				{ [item._id]: `${item.name} (${item.system.quantity})` }
			);
		}

		// Attributes
		else if (consume.type === "attribute") {
			const attributes = TokenDocument.getTrackedAttributes(actor.system);
			attributes.bar.forEach((a) => a.push("value"));
			return attributes.bar.concat(attributes.value).reduce((obj, a) => {
				let k = a.join(".");
				obj[k] = k;
				return obj;
			}, {});
		}

		// Materials
		else if (consume.type === "material") {
			return actor.items.reduce((obj, i) => {
				if (["consumable", "loot"].includes(i.type) && !i.system.activation) {
					obj[i.id] = `${i.name} (${i.system.quantity})`;
				}
				return obj;
			}, {});
		}

		// Charges
		else if (consume.type === "charges") {
			return actor.items.reduce((obj, i) => {
				// Limited-use items
				const uses = i.system.uses || {};
				if (uses.per && uses.max) {
					const label =
						uses.per === "charges"
							? ` (${game.i18n.format("TRPG.AbilityUseChargesLabel", { value: uses.value })})`
							: ` (${game.i18n.format("TRPG.AbilityUseConsumableLabel", { max: uses.max, per: uses.per })})`;
					obj[i.id] = i.name + label;
				}

				// Recharging items
				const recharge = i.system.recharge || {};
				if (recharge.value) obj[i.id] = `${i.name} (${game.i18n.format("TRPG.Recharge")})`;
				return obj;
			}, {});
		} else return {};
	}

	/* -------------------------------------------- */

	/**
	 * Get the text item status which is shown beneath the Item type in the top-right corner of the sheet
	 * @return {string}
	 * @private
	 */
	_getItemStatus(item) {
		if (item.type === "spell") {
			return CONFIG.TRPG.spellPreparationModes[item.preparation];
		} else if (["weapon", "equipment"].includes(item.type)) {
			return game.i18n.localize(item.equipped ? "TRPG.Equipped" : "TRPG.Unequipped");
		} else if (item.type === "tool") {
			return game.i18n.localize(item.proficient ? "TRPG.Proficient" : "TRPG.NotProficient");
		}
	}

	/* -------------------------------------------- */

	/**
	 * Get the Array of item properties which are used in the small sidebar of the description tab
	 * @return {Array}
	 * @private
	 */
	_getItemProperties(item) {
		const props = [];
		const labels = this.item.labels;

		if (item.type === "weapon") {
			props.push(
				...Object.entries(item.system.properties)
					.filter((e) => e[1] === true)
					.map((e) => CONFIG.TRPG.weaponProperties[e[0]])
			);
		} else if (item.type === "spell") {
			props.push(
				labels.components,
				labels.materials,
				item.system.components.concentration ? game.i18n.localize("TRPG.Concentration") : null,
				item.system.components.ritual ? game.i18n.localize("TRPG.Ritual") : null
			);
		} else if (item.type === "equipment") {
			props.push(CONFIG.TRPG.equipmentTypes[item.system.armor.type]);
			props.push(labels.armor);
		} else if (item.type === "feat") {
			// props.push(labels.featType);
		}

		// Action type
		if (item.system.actionType) {
			props.push(CONFIG.TRPG.itemActionTypes[item.system.actionType]);
		}

		// Action usage
		if (item.type !== "weapon" && item.system.activation && !foundry.utils.isEmpty(item.system.activation)) {
			props.push(labels.activation, labels.range, labels.target, labels.duration);
		}
		return props.filter((p) => !!p);
	}

	/* -------------------------------------------- */

	/** @inheritdoc */


	/* -------------------------------------------- */
	/*  Form Submission                             */
	/* -------------------------------------------- */

	/** @inheritdoc */
	_processFormData(event, form, data) {
		const formData = super._processFormData(event, form, data);

		// Handle Damage array
		const damage = formData.system?.damage;
		if (damage) damage.parts = Object.values(damage?.parts || {}).map((d) => [d[0] || "", d[1] || ""]);

		// Check max uses formula
		const uses = formData.system?.uses;
		if (uses?.max) {
			const maxRoll = new foundry.dice.Roll(uses.max);
			if (!maxRoll.isDeterministic) {
				uses.max = this.item._source.system.uses.max;
				form.querySelector("input[name='system.uses.max']").value = uses.max;
				throw new Error(
					game.i18n.format("TRPG.FormulaCannotContainDiceError", {
						name: game.i18n.localize("TRPG.LimitedUses"),
					})
				);
			}
		}

		// Check class identifier
		// if (formData.system?.identifier) {
		// 	const dataRgx = new RegExp(/^([a-z0-9_-]+)$/i);
		// 	const match = formData.system.identifier.match(dataRgx);
		// 	if (!match) {
		// 		formData.system.identifier = this.item._source.system.identifier;
		// 		form.querySelector("input[name='system.identifier']").value = formData.system.identifier;
		// 		return ui.notifications.error(game.i18n.localize("TRPG.IdentifierError"));
		// 	}
		// }

		// Return the flattened submission data
		return formData;
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	async _onRender(context, options) {
		await super._onRender(context, options);
		const html = this.element;
		const active = this.tabGroups.primary;
		for (const tab of html.querySelectorAll('[data-group="primary"][data-tab]')) {
			tab.classList.toggle("active", tab.dataset.tab === active);
		}
		if (this.isEditable) {
			for (const element of html.querySelectorAll(".damage-control")) element.addEventListener("click", this._onDamageControl.bind(this));
			for (const element of html.querySelectorAll(".trait-selector")) element.addEventListener("click", this._onConfigureTraits.bind(this));
			for (const control of html.querySelectorAll(".effect-control")) control.addEventListener("click", (ev) => {
				if (this.item.isOwned)
					return ui.notifications.warn("Managing Active Effects within an Owned Item is not currently supported and will be added in a subsequent update.");
				ActiveEffect5e.onManageActiveEffect(ev, this.item);
			});
		}
	}

	/* -------------------------------------------- */

	/**
	 * Add or remove a damage part from the damage formula
	 * @param {Event} event     The original click event
	 * @return {Promise}
	 * @private
	 */
	async _onDamageControl(event) {
		event.preventDefault();
		const a = event.currentTarget;

		// Add new damage component
		if (a.classList.contains("add-damage")) {
			await this.submit(); // Submit any unsaved changes
			const damage = this.item.system.damage;
			return this.item.update({ "system.damage.parts": damage.parts.concat([["", ""]]) });
		}

		// Remove a damage component
		if (a.classList.contains("delete-damage")) {
			await this.submit(); // Submit any unsaved changes
			const li = a.closest(".damage-part");
			const damage = foundry.utils.deepClone(this.item.system.damage);
			damage.parts.splice(Number(li.dataset.damagePart), 1);
			return this.item.update({ "system.damage.parts": damage.parts });
		}
	}

	/* -------------------------------------------- */

	/**
	 * Handle spawning the TraitSelector application for selection various options.
	 * @param {Event} event   The click event which originated the selection
	 * @private
	 */
	_onConfigureTraits(event) {
		event.preventDefault();
		const a = event.currentTarget;
		const options = {
			name: a.dataset.target,
			title: a.parentElement.innerText,
			choices: [],
			allowCustom: false,
		};
		switch (a.dataset.options) {
			case "saves":
				options.choices = CONFIG.TRPG.abilities;
				options.valueKey = null;
				break;
			case "skills.choices":
				options.choices = CONFIG.TRPG.skills;
				options.valueKey = null;
				break;
			case "skills":
				const skills = this.item.system.skills;
				const choiceSet = skills.choices?.length ? skills.choices : Object.keys(CONFIG.TRPG.skills);
				options.choices = Object.fromEntries(Object.entries(CONFIG.TRPG.skills).filter(([skill]) => choiceSet.includes(skill)));
				options.maximum = skills.number;
				break;
		}
		new TraitSelector({ ...options, document: this.item }).render({ force: true });
	}

	/* -------------------------------------------- */

}
