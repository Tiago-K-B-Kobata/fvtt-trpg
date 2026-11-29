/**
 * Description for a single part of a property attribution.
 *
 * @typedef {object} AttributionDescription
 * @property {string} label  Descriptive label that will be displayed. If the label is in the form
 *                           of an @ property, the system will try to turn it into a human-readable label.
 * @property {string} mode   Change type for this step.
 * @property {number} value  Value of this step.
 */

/**
 * Interface for viewing what factors went into determining a specific property.
 *
 * @extends {DocumentSheet}
 */
export default class PropertyAttribution {
	/**
	 * @param {Document} object  The Document that owns the property being attributed.
	 * @param {AttributionDescription[]} attributions  An array of all the attribution data.
	 * @param {string} property  Dot separated path to the property.
	 */
	constructor(object, attributions, property) {
		this.object = object;
		this.attributions = attributions;
		this.property = property;
	}

	/* -------------------------------------------- */

	async renderTooltip() {
		const html = await foundry.applications.handlebars.renderTemplate(
			"systems/trpg/templates/apps/property-attribution.html", this.getData(),
		);
		const template = document.createElement("template");
		template.innerHTML = html.trim();
		const tooltip = template.content.firstElementChild;
		tooltip.classList.add("tooltip");
		return tooltip;
	}

	getData() {
		const property = foundry.utils.getProperty(this.object.system, this.property);
		let total;
		if (Number.isNumeric(property)) {
			total = property;
		} else if (typeof property === "object" && Number.isNumeric(property.value)) {
			total = property.value;
		}

		const sources = foundry.utils.deepClone(this.attributions);
		return {
			sources: sources.map((entry) => {
				if (entry.label.startsWith("@")) {
					entry.label = this.getPropertyLabel(entry.label.slice(1));
				}
				if (entry.mode === "add" && entry.value < 0) {
					entry.negative = true;
					entry.value = entry.value * -1;
				}
				return entry;
			}),
			total: total,
		};
	}

	/* -------------------------------------------- */

	getPropertyLabel(property) {
		const parts = property.split(".");
		if (parts[0] === "abilities" && parts[1]) {
			return CONFIG.TRPG.abilities[parts[1]];
		}
		return property;
	}
}
