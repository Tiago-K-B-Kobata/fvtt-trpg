import { TREASURE } from "../../criaturas.js";
import { magicRow } from "../../poderes.js";
import { objectState } from "../../objetos.js";
import Actor5e from "../entity.js";
import ActorSheet5e from "../sheets/base.js";

/**
 * An Actor sheet for NPC type characters.
 * Extends the base ActorSheet5e class.
 * @extends {ActorSheet5e}
 */
export default class ActorSheet5eNPC extends ActorSheet5e {
	/** @override */
	static DEFAULT_OPTIONS = { classes: ["npc"], position: { width: 690, height: 730 } };

	constructor(options) {
		super(options);
		if (game.settings.get("trpg", "idjMode")) {
			this.options.classes.push("idj");
			this.position.height = 752;
		}
	}

	/* -------------------------------------------- */

	/** @override */
	static unsupportedItemTypes = new Set(["class"]);

	/* -------------------------------------------- */

	/**
	 * Organize Owned Items for rendering the NPC sheet
	 * @private
	 */
	_prepareItems(context) {
		// Categorize Items as Features and Spells
		const features = {
			weapons: {
				label: game.i18n.localize("TRPG.AttackPl"),
				items: [],
				hasActions: true,
				dataset: { type: "weapon", "weapon-type": "natural" },
			},
			actions: {
				label: game.i18n.localize("TRPG.ActionPl"),
				items: [],
				hasActions: true,
				dataset: { type: "feat", "activation.type": "action" },
			},
			passive: { label: game.i18n.localize("TRPG.Features"), items: [], dataset: { type: "feat" } },
			equipment: { label: game.i18n.localize("TRPG.Inventory"), items: [], dataset: { type: "loot" } },
		};

		// Start by classifying items into groups for rendering
		let [spells, other] = context.items.reduce(
			(arr, item) => {
				item.img = item.img || CONST.DEFAULT_TOKEN;
				item.wear = objectState(item);
				magicRow(item, this.actor.items.get(item._id), game.user.isGM);
				item.isStack = Number.isNumeric(item.system.quantity) && item.system.quantity !== 1;
				item.hasUses = item.system.uses && item.system.uses.max > 0;
				item.isOnCooldown = item.system.recharge && !!item.system.recharge.value && item.system.recharge.charged === false;
				item.isDepleted = item.isOnCooldown && item.system.uses.per && item.system.uses.value > 0;
				item.recoverOnRest = item.system.uses?.per === "lr" || item.system.uses?.per === "day";
				item.hasTarget = !!item.system.target && !["none", ""].includes(item.system.target.type);
				if (item.type === "spell") arr[0].push(item);
				else arr[1].push(item);
				return arr;
			},
			[[], []]
		);

		// Apply item filters
		spells = this._filterItems(spells, this._filters.spellbook);
		other = this._filterItems(other, this._filters.features);

		// Organize Spellbook
		const spellbook = this._prepareSpellbook(context, spells);

		// Organize Features
		for (let item of other) {
			if (item.type === "weapon") features.weapons.items.push(item);
			else if (item.type === "feat") {
				if (item.system.activation.type) features.actions.items.push(item);
				else features.passive.items.push(item);
			} else features.equipment.items.push(item);
		}

		// Assign and return
		context.features = Object.values(features);
		context.spellbook = spellbook;
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);

		// Challenge Rating
		const cr = parseFloat(context.system.details.cr || 0);
		const crLabels = { 0: "0", 0.125: "1/8", 0.25: "1/4", 0.333: "1/3", 0.5: "1/2" };
		context.labels["cr"] = cr >= 1 ? String(cr) : crLabels[cr] || 1;

		// Creature Type
		context.labels["type"] = this.actor.labels.creatureType;

		context.treasureKinds = TREASURE;
		context.treasureKind = this.actor.flags?.trpg?.treasure ?? "padrao";
		context["idj"] = game.settings.get("trpg", "idjMode");
		// Armor Type
		context.labels["armorType"] = this.getArmorLabel();

		return context;
	}

	/* -------------------------------------------- */

	/**
	 * Format NPC armor information into a localized string.
	 * @return {string}  Formatted armor label.
	 */
	getArmorLabel() {
		const ac = this.actor.system.attributes.ac;
		const label = [];
		if (ac.calc === "default") label.push(this.actor.armor?.name || game.i18n.localize("TRPG.ArmorClassUnarmored"));
		else label.push(game.i18n.localize(CONFIG.TRPG.armorClasses[ac.calc].label));
		if (this.actor.shield) label.push(this.actor.shield.name);
		return label.filterJoin(", ");
	}

	/* -------------------------------------------- */
	/*  Object Updates                              */
	/* -------------------------------------------- */

	/** @override */
	_processFormData(event, form, formData) {
		const data = super._processFormData(event, form, formData);
		const details = data.system?.details;
		const fractions = { "1/8": 0.125, "1/4": 0.25, "1/3": 0.333, "1/2": 0.5 };
		if (details?.cr !== undefined) {
			const cr = fractions[details.cr] ?? Number.parseFloat(details.cr);
			if (Number.isFinite(cr)) details.cr = cr < 1 ? cr : Math.trunc(cr);
		}
		return data;
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers                */
	/* -------------------------------------------- */

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		if (!this.isEditable) return;
		const html = this.element;
		for (const element of html.querySelectorAll(".health .rollable")) element.addEventListener("click", this._onRollHPFormula.bind(this));
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling NPC health values using the provided formula
	 * @param {Event} event     The original click event
	 * @private
	 */
	async _onRollHPFormula(event) {
		event.preventDefault();
		const formula = this.actor.system.attributes.hp.formula;
		if (!formula) return;
		const hp = (await new foundry.dice.Roll(formula).evaluate()).total;
		foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice });
		return this.actor.update({ "system.attributes.hp.value": hp, "system.attributes.hp.max": hp });
	}
}
