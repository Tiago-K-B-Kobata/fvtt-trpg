/** Chave de tradução do tipo do item (ou, para consumível, do tipo de consumível). */
export function itemTypeKey(item, consumable = false) {
	if (consumable) return CONFIG.TRPG.consumableTypes[item.system.consumableType] ?? "TRPG.ItemTypeConsumable";
	const type = item.type === "backpack" ? "container" : item.type;
	return `TRPG.ItemType${type.charAt(0).toUpperCase()}${type.slice(1)}`;
}

/**
 * A specialized Dialog subclass for ability usage
 * @type {Dialog}
 */
export default class AbilityUseDialog {
	/**
	 * A constructor function which displays the Spell Cast Dialog app for a given Actor and Item.
	 * Returns a Promise which resolves to the dialog FormData once the workflow has been completed.
	 * @param {Item5e} item
	 * @return {Promise}
	 */
	static async create(item) {
		if (!item.isOwned) throw new Error("You cannot display an ability usage dialog for an unowned item");

		// Prepare data
		const actorData = item.actor.system;
		const itemData = item.system;
		const uses = itemData.uses || {};
		const quantity = itemData.quantity || 0;
		const recharge = itemData.recharge || {};
		const recharges = !!recharge.value;
		const sufficientUses = (quantity > 0 && !uses.value) || uses.value > 0;

		// Prepare dialog form data
		const data = {
			item: item,
			title: game.i18n.format("TRPG.AbilityUseHint", { type: game.i18n.localize(itemTypeKey(item)), name: item.name }),
			note: this._getAbilityUseNote(item, uses, recharge),
			consumeSpellSlot: false,
			consumeRecharge: recharges,
			consumeResource: !!itemData.consume.target && itemData.consume.type !== "ammo", // munição sai ao rolar o ataque
			consumeUses: uses.per && uses.max > 0,
			canUse: recharges ? recharge.charged : sufficientUses,
			createTemplate: foundry.documents.RegionDocument.canUserCreate(game.user) && item.hasAreaTarget,
			errors: [],
		};
		if (item.type === "spell") this._getSpellData(actorData, itemData, data);

		// Render the ability usage template
		const html = await foundry.applications.handlebars.renderTemplate("systems/trpg/templates/apps/ability-use.html", data);

		const label = game.i18n.localize("TRPG.AbilityUse" + (data.isSpell ? "Cast" : "Use"));
		return foundry.applications.api.DialogV2.wait({
			classes: ["dnd5e"],
			window: { title: `${item.name}: ${game.i18n.localize("TRPG.AbilityUseConfig")}` },
			content: html.replace(/<\/?form\b[^>]*>/gi, ""),
			rejectClose: false,
			buttons: [{
				action: "use",
				label,
				default: true,
				callback: (_event, button) => new foundry.applications.ux.FormDataExtended(button.form).object,
			}],
		});
	}

	/* -------------------------------------------- */
	/*  Helpers                                     */
	/* -------------------------------------------- */

	/**
	 * Get dialog data related to limited spell slots
	 * @private
	 */
	static _getSpellData(actorData, itemData, data) {
		// Determine whether the spell may be up-cast
		const lvl = itemData.level;
		const consumeSpellSlot = false; //(lvl > 0) && CONFIG.TRPG.spellUpcastModes.includes(itemData.preparation.mode);

		// If can't upcast, return early and don't bother calculating available spell slots
		if (!consumeSpellSlot) {
			foundry.utils.mergeObject(data, { isSpell: true, consumeSpellSlot });
			return;
		}

		// Determine the levels which are feasible
		let lmax = 0;
		const spellLevels = Array.fromRange(10)
			.reduce((arr, i) => {
				if (i < lvl) return arr;
				const label = CONFIG.TRPG.spellLevels[i];
				const l = actorData.spells["spell" + i] || { max: 0, override: null };
				let max = parseInt(l.override || l.max || 0);
				let slots = Math.clamp(parseInt(l.value || 0), 0, max);
				if (max > 0) lmax = i;
				arr.push({
					level: i,
					label: i > 0 ? game.i18n.format("TRPG.SpellLevelSlot", { level: label, n: slots }) : label,
					canCast: max > 0,
					hasSlots: slots > 0,
				});
				return arr;
			}, [])
			.filter((sl) => sl.level <= lmax);

		const canCast = spellLevels.some((l) => l.hasSlots);
		if (!canCast)
			data.errors.push(
				game.i18n.format("TRPG.SpellCastNoSlots", {
					level: CONFIG.TRPG.spellLevels[lvl],
					name: data.item.name,
				})
			);

		// Merge spell casting data
		return foundry.utils.mergeObject(data, { isSpell: true, consumeSpellSlot, spellLevels });
	}

	/* -------------------------------------------- */

	/**
	 * Get the ability usage note that is displayed
	 * @private
	 */
	static _getAbilityUseNote(item, uses, recharge) {
		// Zero quantity
		const quantity = item.system.quantity;
		if (quantity <= 0) return game.i18n.localize("TRPG.AbilityUseUnavailableHint");

		// Abilities which use Recharge
		if (!!recharge.value) {
			return game.i18n.format(recharge.charged ? "TRPG.AbilityUseChargedHint" : "TRPG.AbilityUseRechargeHint", {
				type: game.i18n.localize(itemTypeKey(item)),
			});
		}

		// Does not use any resource
		if (!uses.per || !uses.max) return "";

		// Consumables
		if (item.type === "consumable") {
			let str = "TRPG.AbilityUseNormalHint";
			if (uses.value > 1) str = "TRPG.AbilityUseConsumableChargeHint";
			else if (item.system.quantity === 1 && uses.autoDestroy) str = "TRPG.AbilityUseConsumableDestroyHint";
			else if (item.system.quantity > 1) str = "TRPG.AbilityUseConsumableQuantityHint";
			return game.i18n.format(str, {
				type: game.i18n.localize(itemTypeKey(item, true)),
				value: uses.value,
				quantity: item.system.quantity,
				max: uses.max,
				per: CONFIG.TRPG.limitedUsePeriods[uses.per],
			});
		}

		// Other Items
		else {
			return game.i18n.format("TRPG.AbilityUseNormalHint", {
				type: game.i18n.localize(itemTypeKey(item)),
				value: uses.value,
				max: uses.max,
				per: CONFIG.TRPG.limitedUsePeriods[uses.per],
			});
		}
	}
}
