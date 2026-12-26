import TraitSelector from "./trait-selector.js";

/**
 * An application for selecting proficiencies with categories that can contain children.
 *
 * @extends {TraitSelector}
 */
export default class ProficiencySelector extends TraitSelector {
	/** @inheritdoc */
	static DEFAULT_OPTIONS = {
		title: "Actor Proficiency Selection",
		type: "",
		sortCategories: false,
	};

	/* -------------------------------------------- */

	/** @inheritdoc */
	async _prepareContext() {
		const attr = foundry.utils.getProperty(this.document._source ?? this.document, this.attribute);
		const value = this.options.valueKey ? foundry.utils.getProperty(attr, this.options.valueKey) ?? [] : attr;

		this.options.choices = CONFIG.TRPG[`${this.options.type}Proficiencies`];
		const data = await super._prepareContext();

		const pack = game.packs.get(CONFIG.TRPG.sourcePacks.ITEMS);
		const ids = CONFIG.TRPG[`${this.options.type}Ids`];
		const map = CONFIG.TRPG[`${this.options.type}ProficienciesMap`];
		if (pack && ids !== undefined) {
			const typeProperty = this.options.type !== "armor" ? `${this.options.type}Type` : `armor.type`;
			for (const [key, id] of Object.entries(ids)) {
				const item = await pack.getDocument(id);
				let type = foundry.utils.getProperty(item.system, typeProperty);
				if (map && map[type]) type = map[type];
				const entry = {
					label: item.name,
					chosen: attr ? value.includes(key) : false,
				};
				if (data.choices[type] === undefined) {
					data.choices[key] = entry;
				} else {
					if (data.choices[type].children === undefined) {
						data.choices[type].children = {};
					}
					data.choices[type].children[key] = entry;
				}
			}
		}

		if (this.options.sortCategories) data.choices = this._sortObject(data.choices);
		for (const category of Object.values(data.choices)) {
			if (!category.children) continue;
			category.children = this._sortObject(category.children);
		}

		return data;
	}

	/* -------------------------------------------- */

	/**
	 * Take the provided object and sort by the "label" property.
	 *
	 * @param {object} object  Object to be sorted.
	 * @return {object}        Sorted object.
	 * @private
	 */
	_sortObject(object) {
		return Object.fromEntries(Object.entries(object).sort((lhs, rhs) => lhs[1].label.localeCompare(rhs[1].label)));
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	async _onRender(context, options) {
		await super._onRender(context, options);

		for (const checkbox of this.element.querySelectorAll("input[type='checkbox']")) {
			if (checkbox.checked) this._onToggleCategory(checkbox);
		}
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	_onChangeForm(form, event) {
		super._onChangeForm(form, event);

		if (event.target.tagName === "INPUT") this._onToggleCategory(event.target);
	}

	/* -------------------------------------------- */

	/**
	 * Enable/disable all children when a category is checked.
	 *
	 * @param {HTMLElement} checkbox  Checkbox that was changed.
	 * @private
	 */
	_onToggleCategory(checkbox) {
		const children = checkbox.closest("li")?.querySelector("ol");
		if (!children) return;

		for (const child of children.querySelectorAll("input[type='checkbox']")) {
			child.checked = child.disabled = checkbox.checked;
		}
	}
}
