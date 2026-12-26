import ConfigSheet from "./config-sheet.js";
/**
 * An application class which provides advanced configuration for special character flags which modify an Actor
 * @implements {DocumentSheet}
 */
export default class ActorSheetFlags extends ConfigSheet {
	static DEFAULT_OPTIONS = {
		id: "actor-flags",
		classes: ["dnd5e"],
		closeOnSubmit: true,
		position: { width: 500 },
	};
	static PARTS = { form: { template: "systems/trpg/templates/apps/actor-flags.html" } };

	/* -------------------------------------------- */

	/** @override */
	get title() {
		return `${game.i18n.localize("TRPG.FlagsTitle")}: ${this.document.name}`;
	}

	/* -------------------------------------------- */

	/** @override */
	_prepareContext() {
		const data = {};
		data.actor = this.document;
		data.isCharacter = this.document.type === "character";
		data.classes = this._getClasses();
		data.hasSpells = this._getSpells();
		data.flags = this._getFlags();
		data.bonuses = this._getBonuses();
		return data;
	}

	/* -------------------------------------------- */

	/**
	 * Prepare an object of sorted classes.
	 * @return {object}
	 * @private
	 */
	_getClasses() {
		const classes = this.document.items.filter((i) => i.type === "class");
		return classes
			.sort((a, b) => a.name.localeCompare(b.name))
			.reduce((obj, i) => {
				obj[i.id] = i.name;
				return obj;
			}, {});
	}

	_getSpells() {
		const spells = this.document.items.filter((i) => i.type === "spell");
		return spells.length;
	}

	/* -------------------------------------------- */

	/**
	 * Prepare an object of flags data which groups flags by section
	 * Add some additional data for rendering
	 * @return {object}
	 * @private
	 */
	_getFlags() {
		const flags = {};
		const baseData = this.document.toJSON();
		for (let [k, v] of Object.entries(CONFIG.TRPG.characterFlags)) {
			if (!flags.hasOwnProperty(v.section)) flags[v.section] = {};
			let flag = foundry.utils.deepClone(v);
			flag.type = v.type.name;
			flag.isCheckbox = v.type === Boolean;
			flag.isSelect = v.hasOwnProperty("choices");
			flag.value = foundry.utils.getProperty(baseData.flags, `trpg.${k}`);
			flags[v.section][`flags.trpg.${k}`] = flag;
		}
		return flags;
	}

	/* -------------------------------------------- */

	/**
	 * Get the bonuses fields and their localization strings
	 * @return {Array<object>}
	 * @private
	 */
	_getBonuses() {
		const bonuses = [
			{ name: "system.bonuses.mwak.attack", label: "TRPG.BonusMWAttack" },
			{ name: "system.bonuses.mwak.damage", label: "TRPG.BonusMWDamage" },
			{ name: "system.bonuses.rwak.attack", label: "TRPG.BonusRWAttack" },
			{ name: "system.bonuses.rwak.damage", label: "TRPG.BonusRWDamage" },
			// {name: "system.bonuses.msak.attack", label: "TRPG.BonusMSAttack"},
			// {name: "system.bonuses.msak.damage", label: "TRPG.BonusMSDamage"},
			// {name: "system.bonuses.rsak.attack", label: "TRPG.BonusRSAttack"},
			// {name: "system.bonuses.rsak.damage", label: "TRPG.BonusRSDamage"},
			{ name: "system.bonuses.abilities.check", label: "TRPG.BonusAbilityCheck" },
			{ name: "system.bonuses.abilities.save", label: "TRPG.BonusAbilitySave" },
			{ name: "system.bonuses.abilities.skill", label: "TRPG.BonusAbilitySkill" },
			{ name: "system.bonuses.spell.dc", label: "TRPG.BonusSpellDC" },
		];
		for (let b of bonuses) {
			b.value = foundry.utils.getProperty(this.document._source, b.name) || "";
		}
		return bonuses;
	}

	/* -------------------------------------------- */

	/** @override */
	async _updateConfig(event, formData) {
		const actor = this.document;
		let updateData = foundry.utils.expandObject(formData);

		// Unset any flags which are "false"
		let unset = false;
		const flags = updateData.flags?.trpg || {};
		for (let [k, v] of Object.entries(flags)) {
			if ([undefined, null, "", false, 0].includes(v)) {
				delete flags[k];
				if (foundry.utils.hasProperty(actor._source.flags, `trpg.${k}`)) {
					unset = true;
					flags[`-=${k}`] = null;
				}
			}
		}

		// Clear any bonuses which are whitespace only
		for (let b of Object.values(updateData.system.bonuses)) {
			for (let [k, v] of Object.entries(b)) {
				b[k] = v.trim();
			}
		}

		// Diff the data against any applied overrides and apply
		await actor.update(updateData, { diff: false });
	}
}
