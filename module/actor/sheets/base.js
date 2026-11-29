import ActiveEffect5e from "../../active-effect.js";
import ActorArmorConfig from "../../apps/actor-armor.js";
import ActorSheetFlags from "../../apps/actor-flags.js";
import ActorTypeConfig from "../../apps/actor-type.js";
import ActorMovementConfig from "../../apps/movement-config.js";
import ProficiencySelector from "../../apps/proficiency-selector.js";
import PropertyAttribution from "../../apps/property-attribution.js";
import ActorSensesConfig from "../../apps/senses-config.js";
import TraitSelector from "../../apps/trait-selector.js";
import Item5e from "../../item/entity.js";
import Actor5e from "../entity.js";

/**
 * Extend the basic ActorSheet class to suppose system-specific logic and functionality.
 * This sheet is an Abstract layer which is not used.
 * @extends {ActorSheet}
 */
export default class ActorSheet5e extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2) {
	constructor(...args) {
		super(...args);

		/**
		 * Track the set of item filters which are applied
		 * @type {Set}
		 */
		this._filters = {
			inventory: new Set(),
			spellbook: new Set(),
			features: new Set(),
			effects: new Set(),
		};
	}

	/* -------------------------------------------- */

	/** @override */
	static DEFAULT_OPTIONS = { classes: ["dnd5e", "sheet", "actor"], form: { submitOnChange: true } };
	static PARTS = {
		sheet: {
			template: "systems/trpg/templates/sheet-body.html",
			scrollable: [".inventory-list"],
		},
	};
	static TABS = { primary: { initial: "attributes", tabs: ["attributes", "inventory", "features", "spellbook", "effects", "biography"].map((id) => ({ id })) } };

	/* -------------------------------------------- */

	/**
	 * A set of item types that should be prevented from being dropped on this type of actor sheet.
	 * @type {Set<string>}
	 */
	static unsupportedItemTypes = new Set();

	/* -------------------------------------------- */

	/** @override */
	get template() {
		if (!game.user.isGM && this.actor.limited) return "systems/trpg/templates/actors/limited-sheet.html";
		return `systems/trpg/templates/actors/${this.actor.type}-sheet.html`;
	}

	/* -------------------------------------------- */

	/** @override */
	async _prepareContext(options) {
		// Basic data
		let isOwner = this.actor.isOwner;
		const rollData = this.actor.getRollData.bind(this.actor);
		const context = {
			...await super._prepareContext(options),
			sheetTemplate: this.template,
			owner: isOwner,
			limited: this.actor.limited,
			options: this.options,
			editable: this.isEditable,
			cssClass: isOwner ? "editable" : "locked",
			isCharacter: this.actor.type === "character",
			isNPC: this.actor.type === "npc",
			config: CONFIG.TRPG,
			rollData: this.actor.getRollData.bind(this.actor),
		};
		const labels = (context.labels = this.actor.labels || {});

		// The Actor's data
		const source = this.actor.toObject();
		const actorData = this.actor.toObject(false);
		context.actor = actorData;
		context.system = actorData.system;

		// Owned Items
		context.items = actorData.items;
		for (let i of context.items) {
			const item = this.actor.items.get(i._id);
			i.labels = item.labels;
		}
		context.items.sort((a, b) => (a.sort || 0) - (b.sort || 0));

		// Labels and filters
		context.filters = this._filters;

		// Currency Labels
		labels.currencies = Object.entries(CONFIG.TRPG.currencies).reduce((obj, [k, c]) => {
			obj[k] = c.label;
			return obj;
		}, {});

		// Ability Scores
		for (let [a, abl] of Object.entries(actorData.system.abilities)) {
			abl.icon = this._getProficiencyIcon(abl.proficient);
			abl.hover = CONFIG.TRPG.proficiencyLevels[abl.proficient];
			abl.label = CONFIG.TRPG.abilities[a];
			abl.baseProf = source.system.abilities[a].proficient;
		}

		// Saving Throws
		for (let [a, save] of Object.entries(actorData.system.saves)) {
			save.icon = this._getProficiencyIcon(save.proficient);
			save.hover = CONFIG.TRPG.proficiencyLevels[save.proficient];
			save.label = CONFIG.TRPG.abilities[a];
			save.baseProf = source.system.saves[a].proficient;
		}

		// Skills
		if (actorData.system.skills) {
			for (let [s, skl] of Object.entries(actorData.system.skills)) {
				skl.ability = CONFIG.TRPG.abilityAbbreviations[skl.ability];
				skl.icon = this._getProficiencyIcon(skl.value);
				skl.hover = CONFIG.TRPG.proficiencyLevels[skl.value];
				skl.label = CONFIG.TRPG.skills[s];
				skl.baseValue = source.system.skills[s].value;
			}
		}

		// Movement speeds
		context.movement = this._getMovementSpeed(actorData);

		// Senses
		context.senses = this._getSenses(actorData);

		// Update traits
		this._prepareTraits(actorData.system.traits);

		// Prepare owned items
		this._prepareItems(context);

		// Prepare active effects
		context.effects = ActiveEffect5e.prepareActiveEffectCategories(this.actor.effects);

		// Biography HTML enrichment
		context.biographyHTML = await foundry.applications.ux.TextEditor.enrichHTML(context.system.details.biography.value, {
			secrets: this.actor.isOwner,
			rollData,
		});

		// Prepare warnings
		context.warnings = this.actor._preparationWarnings;

		// Return data to the sheet
		return context;
	}

	/* -------------------------------------------- */

	/**
	 * Prepare the display of movement speed data for the Actor*
	 * @param {object} actorData                The Actor data being prepared.
	 * @param {boolean} [largestPrimary=false]  Show the largest movement speed as "primary", otherwise show "walk"
	 * @returns {{primary: string, special: string}}
	 * @private
	 */
	_getMovementSpeed(actorData, largestPrimary = false) {
		const movement = actorData.system.attributes.movement || {};

		// Prepare an array of available movement speeds
		let speeds = [
			[movement.burrow, `${game.i18n.localize("TRPG.MovementBurrow")} ${movement.burrow}`],
			[movement.climb, `${game.i18n.localize("TRPG.MovementClimb")} ${movement.climb}`],
			[movement.fly, `${game.i18n.localize("TRPG.MovementFly")} ${movement.fly}` + (movement.hover ? ` (${game.i18n.localize("TRPG.MovementHover")})` : "")],
			[movement.swim, `${game.i18n.localize("TRPG.MovementSwim")} ${movement.swim}`],
		];
		if (largestPrimary) {
			speeds.push([movement.walk, `${game.i18n.localize("TRPG.MovementWalk")} ${movement.walk}`]);
		}

		// Filter and sort speeds on their values
		speeds = speeds.filter((s) => !!s[0]).sort((a, b) => b[0] - a[0]);

		// Case 1: Largest as primary
		if (largestPrimary) {
			let primary = speeds.shift();
			return {
				primary: `${primary ? primary[1] : "0"} ${movement.units}`,
				special: speeds.map((s) => s[1]).join(", "),
			};
		}

		// Case 2: Walk as primary
		else {
			return {
				primary: `${movement.walk || 0} ${movement.units}`,
				special: speeds.length ? speeds.map((s) => s[1]).join(", ") : "",
			};
		}
	}

	/* -------------------------------------------- */

	_getSenses(actorData) {
		const senses = actorData.system.attributes.senses || {};
		const tags = {};
		for (let [k, label] of Object.entries(CONFIG.TRPG.senses)) {
			const v = senses[k] ?? 0;
			if (v === 0) continue;
			tags[k] = `${game.i18n.localize(label)} ${v} ${senses.units}`;
		}
		if (!!senses.special) tags["special"] = senses.special;
		return tags;
	}

	/* --------------------------------------------- */

	/**
	 * Break down all of the Active Effects affecting a given target property.
	 * @param {string} target  The data property being targeted.
	 * @return {AttributionDescription[]}
	 * @protected
	 */
	_prepareActiveEffectAttributions(target) {
		return this.actor.appliedEffects.reduce((arr, e) => {
			let source = e.sourceName;
			if (e.origin === this.actor.uuid) source = e.name;
			if (!source) return arr;
			const value = e.changes.reduce((n, change) => {
				if (change.key !== target || !Number.isNumeric(change.value)) return n;
				if (change.type !== "add") return n;
				return n + Number(change.value);
			}, 0);
			if (!value) return arr;
			arr.push({ value, label: source, mode: "add" });
			return arr;
		}, []);
	}

	/* -------------------------------------------- */

	/**
	 * Produce a list of armor class attribution objects.
	 * @param {object} data                Actor data to determine the attributions from.
	 * @return {AttributionDescription[]}  List of attribution descriptions.
	 */
	_prepareArmorClassAttribution(data) {
		const ac = data.attributes.ac;
		const cfg = CONFIG.TRPG.armorClasses[ac.calc];
		const attribution = [];

		// Base AC Attribution
		switch (ac.calc) {
			// Flat AC
			case "flat":
				return [
					{
						label: game.i18n.localize("TRPG.ArmorClassFlat"),
						mode: "override",
						value: ac.flat,
					},
				];

			// Natural armor
			case "natural":
				attribution.push({
					label: game.i18n.localize("TRPG.ArmorClassNatural"),
					mode: "override",
					value: ac.flat,
				});
				break;

			// Equipment-based AC
			case "default":
				const halfLevel = Math.floor(this.actor.system.details.level / 2);
				if (halfLevel) {
					attribution.push({
						label: game.i18n.localize("TRPG.ArmorClassHalfLevel"),
						mode: "add",
						value: halfLevel,
					});
				}
				const hasArmor = !!this.actor.armor;
				attribution.push({
					label: hasArmor ? this.actor.armor.name : game.i18n.localize("TRPG.ArmorClassUnarmored"),
					mode: "override",
					value: hasArmor ? this.actor.armor.system.armor.value : 10,
				});
				if (ac.dex !== 0) {
					attribution.push({
						label: game.i18n.localize("TRPG.AbilityDex"),
						mode: "add",
						value: ac.dex,
					});
				}
				break;

			// Other AC formula
			default:
				const formula = ac.calc === "custom" ? ac.formula : cfg.formula;
				let base = ac.base;
				const dataRgx = new RegExp(/@([a-z.0-9_\-]+)/gi);
				for (const [match, term] of formula.matchAll(dataRgx)) {
					const value = foundry.utils.getProperty(data, term);
					if (term === "attributes.ac.base" || value === 0) continue;
					if (Number.isNumeric(value)) base -= Number(value);
					attribution.push({
						label: match,
						mode: "add",
						value: foundry.utils.getProperty(data, term),
					});
				}
				attribution.unshift({
					label: game.i18n.localize("TRPG.PropertyBase"),
					mode: "override",
					value: base,
				});
				break;
		}

		// Shield
		if (ac.shield !== 0)
			attribution.push({
				label: this.actor.shield?.name ?? game.i18n.localize("TRPG.EquipmentShield"),
				mode: "add",
				value: ac.shield,
			});

		// Bonus
		if (ac.bonus !== 0) attribution.push(...this._prepareActiveEffectAttributions("system.attributes.ac.bonus"));

		// Cover
		if (ac.cover !== 0)
			attribution.push({
				label: game.i18n.localize("TRPG.Cover"),
				mode: "add",
				value: ac.cover,
			});
		return attribution;
	}

	/* -------------------------------------------- */

	/**
	 * Prepare the data structure for traits data like languages, resistances & vulnerabilities, and proficiencies
	 * @param {object} traits   The raw traits data object from the actor data
	 * @private
	 */
	_prepareTraits(traits) {
		const map = {
			dr: CONFIG.TRPG.damageResistanceTypes,
			di: CONFIG.TRPG.damageResistanceTypes,
			dv: CONFIG.TRPG.damageResistanceTypes,
			ci: CONFIG.TRPG.conditionTypes,
			languages: CONFIG.TRPG.languages, //,
			// "armorProf": CONFIG.TRPG.armorProficiencies,
			// "weaponProf": CONFIG.TRPG.weaponProficiencies,
			// "toolProf": CONFIG.TRPG.toolProficiencies
		};
		for (let [t, choices] of Object.entries(map)) {
			const trait = traits[t];
			if (!trait) continue;
			let values = [];
			if (trait.value) {
				values = trait.value instanceof Array ? trait.value : [trait.value];
			}
			trait.selected = values.reduce((obj, t) => {
				obj[t] = choices[t];
				return obj;
			}, {});

			// Add custom entry
			if (trait.custom) {
				trait.custom.split(";").forEach((c, i) => (trait.selected[`custom${i + 1}`] = c.trim()));
			}
			trait.cssClass = !foundry.utils.isEmpty(trait.selected) ? "" : "inactive";
		}

		// Populate and localize proficiencies
		for (const t of ["armor", "weapon", "tool"]) {
			const trait = traits[`${t}Prof`];
			if (!trait) continue;
			Actor5e.prepareProficiencies(trait, t);
			trait.cssClass = !foundry.utils.isEmpty(trait.selected) ? "" : "inactive";
		}
	}

	/* -------------------------------------------- */

	/**
	 * Insert a spell into the spellbook object when rendering the character sheet
	 * @param {Object} data     The Actor data being prepared
	 * @param {Array} spells    The spell data being prepared
	 * @private
	 */
	_prepareSpellbook(data, spells) {
		const owner = this.actor.isOwner;
		const levels = data.system.spells;
		const spellbook = {};

		// Define some mappings
		const sections = {
			atwill: -20,
			innate: -10,
		};

		// Label spell slot uses headers
		const useLabels = {
			"-20": "-",
			"-10": "-",
			0: "&infin;",
		};

		// Format a spellbook entry for a certain indexed level
		const registerSection = (sl, i, label, { prepMode = "prepared", value, max, override } = {}) => {
			spellbook[i] = {
				order: i,
				label: label,
				usesSlots: i > 0,
				canCreate: owner,
				canPrepare: data.actor.type === "character" && i >= 1,
				spells: [],
				uses: useLabels[i] || value || 0,
				slots: useLabels[i] || max || 0,
				override: override || 0,
				dataset: { type: "spell", level: prepMode in sections ? 1 : i, "preparation.mode": prepMode },
				prop: sl,
			};
		};

		// Determine the maximum spell level which has a slot
		const maxLevel = Array.fromRange(10).reduce((max, i) => {
			if (i === 0) return max;
			const level = levels[`spell${i}`];
			if ((level.max || level.override) && i > max) max = i;
			return max;
		}, 0);

		// Level-based spellcasters have cantrips and leveled slots
		if (maxLevel > 0) {
			registerSection("spell0", 0, CONFIG.TRPG.spellLevels[0]);
			for (let lvl = 1; lvl <= maxLevel; lvl++) {
				const sl = `spell${lvl}`;
				registerSection(sl, lvl, CONFIG.TRPG.spellLevels[lvl], levels[sl]);
			}
		}

		// Iterate over every spell item, adding spells to the spellbook by section
		spells.forEach((spell) => {
			const mode = spell.system.preparation.mode || "prepared";
			let s = spell.system.level || 0;
			const sl = `spell${s}`;

			// Specialized spellcasting modes (if they exist)
			if (mode in sections) {
				s = sections[mode];
				if (!spellbook[s]) {
					const l = levels[mode] || {};
					const config = CONFIG.TRPG.spellPreparationModes[mode];
					registerSection(mode, s, config, {
						prepMode: mode,
						value: l.value,
						max: l.max,
						override: l.override,
					});
				}
			}

			// Sections for higher-level spells which the caster "should not" have, but spell items exist for
			else if (!spellbook[s]) {
				registerSection(sl, s, CONFIG.TRPG.spellLevels[s], { levels: levels[sl] });
			}

			// Add the spell to the relevant heading
			spellbook[s].spells.push(spell);
		});

		// Sort the spellbook by section level
		const sorted = Object.values(spellbook);
		sorted.sort((a, b) => a.order - b.order);
		return sorted;
	}

	/* -------------------------------------------- */

	/**
	 * Determine whether an Owned Item will be shown based on the current set of filters
	 * @return {boolean}
	 * @private
	 */
	_filterItems(items, filters) {
		return items.filter((item) => {
			const data = item.system;

			// Action usage
			for (let f of ["full", "action", "bonus", "reaction"]) {
				if (filters.has(f)) {
					if (data.activation && data.activation.type !== f) return false;
				}
			}

			// Spell-specific filters
			if (filters.has("ritual")) {
				if (data.components.ritual !== true) return false;
			}
			if (filters.has("concentration")) {
				if (data.components.concentration !== true) return false;
			}
			if (filters.has("prepared")) {
				if (data.level === 0 || ["innate", "always"].includes(data.preparation.mode)) return true;
				if (this.actor.type === "npc") return true;
				return data.preparation.prepared;
			}

			// Equipment-specific filters
			if (filters.has("equipped")) {
				if (data.equipped !== true) return false;
			}
			return true;
		});
	}

	/* -------------------------------------------- */

	/**
	 * Get the font-awesome icon used to display a certain level of skill proficiency
	 * @private
	 */
	_getProficiencyIcon(level) {
		const icons = {
			0: '<i class="far fa-circle"></i>',
			0.5: '<i class="fas fa-adjust"></i>',
			1: '<i class="fas fa-check"></i>',
			2: '<i class="fas fa-check-double"></i>',
		};
		return icons[level] || icons[0];
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers
  /* -------------------------------------------- */

	/** @inheritdoc */
	async _onRender(context, options) {
		await super._onRender(context, options);
		const html = this.element;
		const active = this.tabGroups.primary;
		for (const tab of html.querySelectorAll('[data-group="primary"][data-tab]')) {
			tab.classList.toggle("active", tab.dataset.tab === active);
		}
		// Activate Item Filters
		for (const list of html.querySelectorAll(".filter-list")) {
			this._initializeFilterItemList(list);
			for (const filter of list.querySelectorAll(".filter-item")) {
				filter.addEventListener("click", this._onToggleFilter.bind(this));
			}
		}

		// Item summaries
		for (const element of html.querySelectorAll(".item .item-name.rollable h4")) element.addEventListener("click", (event) => this._onItemSummary(event));

		// View Item Sheets
		for (const element of html.querySelectorAll(".item-edit")) element.addEventListener("click", this._onItemEdit.bind(this));

		// Property attributions
		for (const element of html.querySelectorAll(".attributable")) element.addEventListener("mouseover", this._onPropertyAttribution.bind(this));

		// Editable Only Listeners
		if (this.isEditable) {
			// Input focus and update
			for (const input of html.querySelectorAll("input")) {
				input.addEventListener("focus", () => input.select());
				if (input.dataset.dtype === "Number") {
					input.addEventListener("change", this._onChangeInputDelta.bind(this));
				}
			}

			// Saving Throw Proficiency
			for (const element of html.querySelectorAll(".save-proficiency")) {
				for (const type of ["click", "contextmenu"]) element.addEventListener(type, this._onToggleSaveProficiency.bind(this));
			}

			// Toggle Skill Proficiency
			for (const element of html.querySelectorAll(".skill-proficiency")) {
				for (const type of ["click", "contextmenu"]) element.addEventListener(type, this._onCycleSkillProficiency.bind(this));
			}

			// Trait Selector
			for (const element of html.querySelectorAll(".proficiency-selector")) element.addEventListener("click", this._onProficiencySelector.bind(this));
			for (const element of html.querySelectorAll(".trait-selector")) element.addEventListener("click", this._onTraitSelector.bind(this));

			// Configure Special Flags
			for (const element of html.querySelectorAll(".config-button")) element.addEventListener("click", this._onConfigMenu.bind(this));

			// Owned Item management
			for (const element of html.querySelectorAll(".item-create")) element.addEventListener("click", this._onItemCreate.bind(this));
			for (const element of html.querySelectorAll(".item-delete")) element.addEventListener("click", this._onItemDelete.bind(this));
			for (const input of html.querySelectorAll(".item-uses input")) {
				input.addEventListener("click", () => input.select());
				input.addEventListener("change", this._onUsesChange.bind(this));
			}
			for (const element of html.querySelectorAll(".slot-max-override")) element.addEventListener("click", this._onSpellSlotOverride.bind(this));

			// Active Effect management
			for (const element of html.querySelectorAll(".effect-control")) element.addEventListener("click", (ev) => ActiveEffect5e.onManageActiveEffect(ev, this.actor));
		}

		// Owner Only Listeners
		if (this.actor.isOwner) {
			// Ability Checks
			for (const element of html.querySelectorAll(".ability-name")) element.addEventListener("click", this._onRollAbilityTest.bind(this));

			//Saving Throw
			for (const element of html.querySelectorAll(".save-name")) element.addEventListener("click", this._onRollSaveTest.bind(this));

			// Roll Skill Checks
			for (const element of html.querySelectorAll(".skill-name")) element.addEventListener("click", this._onRollSkillCheck.bind(this));

			// Item Rolling
			for (const element of html.querySelectorAll(".item .item-image")) element.addEventListener("click", (event) => this._onItemRoll(event));
			for (const element of html.querySelectorAll(".item .item-recharge")) element.addEventListener("click", (event) => this._onItemRecharge(event));
		}

		// Otherwise remove rollable classes
		else {
			html.querySelectorAll(".rollable").forEach((element) => element.classList.remove("rollable"));
		}

		if (this.isEditable) injectActorSheet(this, html);
	}

	/* -------------------------------------------- */

	/**
	 * Initialize Item list filters by activating the set of filters which are currently applied
	 * @private
	 */
	_initializeFilterItemList(ul) {
		const set = this._filters[ul.dataset.filter];
		const filters = ul.querySelectorAll(".filter-item");
		for (let li of filters) {
			if (set.has(li.dataset.filter)) li.classList.add("active");
		}
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers                */
	/* -------------------------------------------- */

	/**
	 * Handle input changes to numeric form fields, allowing them to accept delta-typed inputs
	 * @param event
	 * @private
	 */
	_onChangeInputDelta(event) {
		const input = event.target;
		const value = input.value;
		if (["+", "-"].includes(value[0])) {
			let delta = parseFloat(value);
			input.value = foundry.utils.getProperty(this.actor, input.name) + delta;
		} else if (value[0] === "=") {
			input.value = value.slice(1);
		}
	}

	/* -------------------------------------------- */

	/**
	 * Handle spawning the TraitSelector application which allows a checkbox of multiple trait options
	 * @param {Event} event   The click event which originated the selection
	 * @private
	 */
	_onConfigMenu(event) {
		event.preventDefault();
		const button = event.currentTarget;
		let app;
		switch (button.dataset.action) {
			case "armor":
				app = new ActorArmorConfig({ document: this.actor });
				break;
			case "movement":
				app = new ActorMovementConfig({ document: this.actor });
				break;
			case "flags":
				app = new ActorSheetFlags({ document: this.actor });
				break;
			case "senses":
				app = new ActorSensesConfig({ document: this.actor });
				break;
			case "type":
				app = new ActorTypeConfig({ document: this.actor });
				break;
		}
		app?.render({ force: true });
	}

	/* -------------------------------------------- */

	/**
	 * Handle cycling proficiency in a Skill
	 * @param {Event} event   A click or contextmenu event which triggered the handler
	 * @private
	 */
	_onCycleSkillProficiency(event) {
		event.preventDefault();
		const field = event.currentTarget.previousElementSibling;
		const skillName = field.parentElement.dataset.skill;
		const source = this.actor._source.system.skills[skillName];
		if (!source) return;

		// Cycle to the next or previous skill level
		const levels = [0, 1];
		let idx = levels.indexOf(source.value);
		const next = idx ? 0 : 1;
		field.value = levels[next];

		// Update the field value and save the form
		return this.submit();
	}

	/* -------------------------------------------- */

	async _onDropItem(event, item) {
		if (!this.isEditable) return null;
		if (item.parent === this.actor) return super._onDropItem(event, item);
		const source = item.toObject();
		if (item.pack) source._stats = { ...source._stats, compendiumSource: item.uuid };
		const [created] = await this._onDropItemCreate(source, event);
		return created ?? null;
	}

	async _onDropFolder(event, folder) {
		if (!this.isEditable || folder.type !== "Item") return null;
		for (const entry of folder.contents) {
			const item = entry instanceof foundry.documents.Item ? entry : await folder.compendium?.getDocument(entry._id);
			if (item) await this._onDropItem(event, item);
		}
		return folder;
	}

	/** @override */
	async _onDropItemCreate(itemData, event) {
		if (Array.isArray(itemData)) {
			const items = [];
			for (const data of itemData) {
				items.push(...await this._onDropItemCreate(data, event));
			}
			return items;
		}
		// Check to make sure items of this type are allowed on this actor
		if (this.constructor.unsupportedItemTypes.has(itemData.type)) {
			ui.notifications.warn(
				game.i18n.format("TRPG.ActorWarningInvalidItem", {
					itemType: game.i18n.localize(CONFIG.Item.typeLabels[itemData.type]),
					actorType: game.i18n.localize(CONFIG.Actor.typeLabels[this.actor.type]),
				})
			);
			return [];
		}

		// Create a Consumable spell scroll on the Inventory tab
		if (itemData.type === "spell" && this.tabGroups.primary === "inventory") {
			const scroll = await Item5e.createScrollFromSpell(itemData);
			itemData = scroll;
		}

		if (itemData.system) {
			// Ignore certain statuses
			["equipped", "proficient", "prepared"].forEach((k) => delete itemData.system[k]);

			// Downgrade ATTUNED to REQUIRED
			if (itemData.system.attunement === CONFIG.TRPG.attunementTypes.ATTUNED) {
				itemData.system.attunement = CONFIG.TRPG.attunementTypes.REQUIRED;
			}
		}

		// Stack identical consumables
		const droppedSource = itemData._stats?.compendiumSource ?? itemData.flags?.core?.sourceId;
		if (itemData.type === "consumable" && droppedSource) {
			const similarItem = this.actor.items.find((i) => {
				const sourceId = i._stats?.compendiumSource ?? i.getFlag("core", "sourceId");
				return sourceId && sourceId === droppedSource && i.type === "consumable" && i.name === itemData.name;
			});
			if (similarItem) {
				const updated = await similarItem.update({
					"system.quantity": similarItem.system.quantity + Math.max(itemData.system.quantity, 1),
				});
				return updated ? [updated] : [];
			}
		}

		// Create the owned item as normal
		return this.actor.createEmbeddedDocuments("Item", [itemData]);
	}

	/* -------------------------------------------- */

	/**
	 * Handle enabling editing for a spell slot override value
	 * @param {MouseEvent} event    The originating click event
	 * @private
	 */
	async _onSpellSlotOverride(event) {
		const span = event.currentTarget.parentElement;
		const level = span.dataset.level;
		const override = this.actor.system.spells[level].override || span.dataset.slots;
		const input = document.createElement("INPUT");
		input.type = "text";
		input.name = `data.spells.${level}.override`;
		input.value = override;
		input.placeholder = span.dataset.slots;
		input.dataset.dtype = "Number";

		// Replace the HTML
		const parent = span.parentElement;
		parent.removeChild(span);
		parent.appendChild(input);
	}

	/* -------------------------------------------- */

	/**
	 * Change the uses amount of an Owned Item within the Actor
	 * @param {Event} event   The triggering click event
	 * @private
	 */
	async _onUsesChange(event) {
		event.preventDefault();
		const itemId = event.currentTarget.closest(".item").dataset.itemId;
		const item = this.actor.items.get(itemId);
		const uses = Math.clamp(0, parseInt(event.target.value), item.system.uses.max);
		event.target.value = uses;
		return item.update({ "system.uses.value": uses });
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling of an item from the Actor sheet, obtaining the Item instance and dispatching to it's roll method
	 * @private
	 */
	_onItemRoll(event) {
		event.preventDefault();
		const itemId = event.currentTarget.closest(".item").dataset.itemId;
		const item = this.actor.items.get(itemId);
		return item.roll();
	}

	/* -------------------------------------------- */

	/**
	 * Handle attempting to recharge an item usage by rolling a recharge check
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onItemRecharge(event) {
		event.preventDefault();
		const itemId = event.currentTarget.closest(".item").dataset.itemId;
		const item = this.actor.items.get(itemId);
		return item.rollRecharge();
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling of an item from the Actor sheet, obtaining the Item instance and dispatching to it's roll method
	 * @private
	 */
	async _onItemSummary(event) {
		event.preventDefault();
		const row = event.currentTarget.closest(".item");
		const item = this.actor.items.get(row.dataset.itemId);
		if (row.classList.toggle("expanded")) {
			const data = await item.getChatData({ secrets: this.actor.isOwner });
			if (!row.classList.contains("expanded")) return;
			const summary = document.createElement("div");
			summary.className = "item-summary";
			summary.innerHTML = data.description.value;
			const properties = document.createElement("div");
			properties.className = "item-properties";
			for (const property of data.properties) {
				const tag = document.createElement("span");
				tag.className = "tag";
				tag.textContent = property;
				properties.append(tag);
			}
			summary.append(properties);
			row.append(summary);
		} else row.querySelector(".item-summary")?.remove();
	}

	/* -------------------------------------------- */

	/**
	 * Handle creating a new Owned Item for the actor using initial data defined in the HTML dataset
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onItemCreate(event) {
		event.preventDefault();
		const { type } = event.currentTarget.dataset;
		const itemData = {
			name: CONFIG.Item.documentClass.defaultName({ type, parent: this.actor }),
			type,
		};
		return this.actor.createEmbeddedDocuments("Item", [itemData], { renderSheet: true });
	}

	/* -------------------------------------------- */

	/**
	 * Handle editing an existing Owned Item for the Actor
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onItemEdit(event) {
		event.preventDefault();
		const li = event.currentTarget.closest(".item");
		const item = this.actor.items.get(li.dataset.itemId);
		return item.sheet.render({ force: true });
	}

	/* -------------------------------------------- */

	/**
	 * Handle deleting an existing Owned Item for the Actor
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onItemDelete(event) {
		event.preventDefault();
		const li = event.currentTarget.closest(".item");
		const item = this.actor.items.get(li.dataset.itemId);
		if (item) return item.delete();
	}

	/* -------------------------------------------- */

	/**
	 * Handle displaying the property attribution tooltip when a property is hovered over.
	 * @param {Event} event   The originating mouse event.
	 * @private
	 */
	async _onPropertyAttribution(event) {
		const target = event.currentTarget;
		const existingTooltip = target.querySelector("div.tooltip");
		const property = target.dataset.property;
		if (existingTooltip || !property) return;
		const data = this.actor.system;
		let attributions;
		switch (property) {
			case "attributes.ac":
				attributions = this._prepareArmorClassAttribution(data);
				break;
		}
		if (!attributions) return;
		const html = await new PropertyAttribution(this.actor, attributions, property).renderTooltip();
		if (target.isConnected && !target.querySelector("div.tooltip")) target.append(html);
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling an Ability check, either a test or a saving throw
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onRollAbilityTest(event) {
		event.preventDefault();
		let ability = event.currentTarget.parentElement.dataset.ability;
		return this.actor.rollAbility(ability, { event: event });
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling an Ability check, either a test or a saving throw
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onRollSaveTest(event) {
		event.preventDefault();
		let save = event.currentTarget.parentElement.dataset.save;
		return this.actor.rollAbilitySave(save, { event: event });
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling a Skill check
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onRollSkillCheck(event) {
		event.preventDefault();
		const skill = event.currentTarget.parentElement.dataset.skill;
		return this.actor.rollSkill(skill, { event: event });
	}

	/* -------------------------------------------- */

	/**
	 * Handle toggling Saving Throw proficiency level
	 * @param {Event} event     The originating click event
	 * @private
	 */
	_onToggleSaveProficiency(event) {
		event.preventDefault();
		const field = event.currentTarget.previousElementSibling;
		return this.actor.update({ [field.name]: 1 - parseInt(field.value) });
	}

	/* -------------------------------------------- */

	/**
	 * Handle toggling of filters to display a different set of owned items
	 * @param {Event} event     The click event which triggered the toggle
	 * @private
	 */
	_onToggleFilter(event) {
		event.preventDefault();
		const li = event.currentTarget;
		const set = this._filters[li.parentElement.dataset.filter];
		const filter = li.dataset.filter;
		if (set.has(filter)) set.delete(filter);
		else set.add(filter);
		return this.render();
	}

	/* -------------------------------------------- */

	/**
	 * Handle spawning the ProficiencySelector application to configure armor, weapon, and tool proficiencies.
	 * @param {Event} event  The click event which originated the selection
	 * @private
	 */
	_onProficiencySelector(event) {
		event.preventDefault();
		const a = event.currentTarget;
		const label = a.parentElement.querySelector("label");
		const options = { name: a.dataset.target, title: label.innerText, type: a.dataset.type };
		if (options.type === "tool") options.sortCategories = true;
		return new ProficiencySelector({ ...options, document: this.actor }).render({ force: true });
	}

	/* -------------------------------------------- */

	/**
	 * Handle spawning the TraitSelector application which allows a checkbox of multiple trait options
	 * @param {Event} event   The click event which originated the selection
	 * @private
	 */
	_onTraitSelector(event) {
		event.preventDefault();
		const a = event.currentTarget;
		const label = a.parentElement.querySelector("label");
		const choices = CONFIG.TRPG[a.dataset.options];
		const options = { name: a.dataset.target, title: label.innerText, choices };
		return new TraitSelector({ ...options, document: this.actor }).render({ force: true });
	}
}

function injectActorSheet(app, html) {
	if (!game.settings.get("trpg", "customizeSkills")) return;
	const actor = app.actor;
	html.querySelector(".skills-list")?.classList.add("skill-customize");
	for (const row of html.querySelectorAll(".skills-list .skill, .attribute .skill")) {
		const skill = row.dataset.skill;
		const key = skill ?? row.dataset.save;
		const anchor = row.querySelector(skill ? ".skill-ability" : ".save-name");
		if (!key || !anchor) continue;

		const input = document.createElement("input");
		input.type = "text";
		input.size = 2;
		input.className = "skill-cust-bonus";
		const flag = `${key}.skill-bonus`;
		const restore = () => { input.value = actor.getFlag("trpg", flag) || "-"; };
		restore();
		input.addEventListener("click", () => input.select());
		input.addEventListener("change", async () => {
			const bonus = input.value.trim();
			try {
				if (bonus === "-" || bonus === "0" || bonus === "") {
					await actor.unsetFlag("trpg", flag);
				} else {
					const roll = await new foundry.dice.Roll(`1d20 + ${bonus}`).evaluate({ allowInteractive: false });
					if (Number.isFinite(roll.total)) await actor.setFlag("trpg", flag, bonus);
				}
			} catch (error) {
				ui.notifications.warn(error.message);
			} finally {
				restore();
			}
		});
		anchor.after(input);
		if (!skill) continue;
		const select = document.createElement("select");
		select.className = "skill-ability-select";
		const skillLabel = row.querySelector(".skill-name")?.textContent?.trim();
		if (skillLabel) select.setAttribute("aria-label", `${game.i18n.localize("TRPG.Ability")}: ${skillLabel}`);
		for (const ability of Object.keys(actor.system.abilities)) {
			if (ability === "hon" && !game.settings.get("trpg", "idjMode")) continue;
			const label = CONFIG.TRPG.abilityAbbreviations[ability]?.toLocaleUpperCase() ?? ability;
			select.add(new Option(label, ability, false, ability === actor.system.skills[skill].ability));
		}
		select.addEventListener("change", () => actor.update({ [`system.skills.${skill}.ability`]: select.value }));
		anchor.replaceWith(select);
	}
}
