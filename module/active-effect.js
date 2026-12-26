import { confirmDelete } from "./confirm-delete.js";
/**
 * Extend the base ActiveEffect class to implement system-specific logic.
 * @extends {ActiveEffect}
 */
export default class ActiveEffect5e extends foundry.documents.ActiveEffect {
	get isSuppressed() {
		if (super.isSuppressed) return true;

		let item = this.parent?.documentName === "Item" ? this.parent : null;
		const actor = this.parent?.documentName === "Actor" ? this.parent : null;
		if (actor && this.origin) {
			item = actor.items.find((ownedItem) => ownedItem.uuid === this.origin);
			if (!item && this.origin.startsWith(`Actor.${actor.id}.Item.`)) {
				item = actor.items.get(this.origin.split(".").at(-1));
			}
		}
		return item?.system.equipped === false || item?.system.attunement === CONFIG.TRPG.attunementTypes.REQUIRED;
	}

	/**
	 * Manage Active Effect instances through the Actor Sheet via effect control buttons.
	 * @param {MouseEvent} event      The left-click event on the effect control
	 * @param {Actor|Item} owner      The owning entity which manages this effect
	 */
	static async onManageActiveEffect(event, owner) {
		event.preventDefault();
		const a = event.currentTarget;
		const li = a.closest("li");
		const effect = li.dataset.effectId ? owner.effects.get(li.dataset.effectId) : null;
		if (!effect && a.dataset.action !== "create") return; // acabou de expirar ou ser apagado
		switch (a.dataset.action) {
			case "create":
				return owner.createEmbeddedDocuments("ActiveEffect", [
					{
						name: game.i18n.localize("TRPG.EffectNew"),
						img: "icons/svg/aura.svg",
						origin: owner.uuid,
						duration: li.dataset.effectType === "temporary" ? { value: 1, units: "rounds" } : undefined,
						disabled: li.dataset.effectType === "inactive",
					},
				]);
			case "edit":
				return effect.sheet.render({ force: true });
			case "delete":
				if (await confirmDelete(effect.name, event, "efeito")) return effect.delete();
				return;
			case "toggle":
				return effect.update({ disabled: !effect.disabled });
		}
	}

	/* --------------------------------------------- */

	/**
	 * Prepare the data structure for Active Effects which are currently applied to an Actor or Item.
	 * @param {ActiveEffect[]} effects    The array of Active Effect instances to prepare sheet data for
	 * @return {object}                   Data for rendering
	 */
	static prepareActiveEffectCategories(effects) {
		// Define effect header categories
		const categories = {
			temporary: {
				type: "temporary",
				label: game.i18n.localize("TRPG.EffectTemporary"),
				effects: [],
			},
			passive: {
				type: "passive",
				label: game.i18n.localize("TRPG.EffectPassive"),
				effects: [],
			},
			inactive: {
				type: "inactive",
				label: game.i18n.localize("TRPG.EffectInactive"),
				effects: [],
			},
			suppressed: {
				type: "suppressed",
				label: game.i18n.localize("TRPG.EffectUnavailable"),
				effects: [],
				info: [game.i18n.localize("TRPG.EffectUnavailableInfo")],
			},
		};

		// Iterate over active effects, classifying them into categories
		for (let e of effects) {
			if (e.isSuppressed) categories.suppressed.effects.push(e);
			else if (e.disabled) categories.inactive.effects.push(e);
			else if (e.isTemporary) categories.temporary.effects.push(e);
			else categories.passive.effects.push(e);
		}

		categories.suppressed.hidden = !categories.suppressed.effects.length;
		return categories;
	}
}
