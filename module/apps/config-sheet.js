const { DocumentSheetV2, HandlebarsApplicationMixin } = foundry.applications.api;

export default class ConfigSheet extends HandlebarsApplicationMixin(DocumentSheetV2) {
	static DEFAULT_OPTIONS = {
		position: { height: "auto" },
		form: { submitOnChange: false, closeOnSubmit: true },
	};

	async _processSubmitData(event, form, data, options) {
		if (!this.isEditable) return {};
		if (!this._updateConfig) return super._processSubmitData(event, form, data, options);
		const updated = await this._updateConfig(event, data);
		return { updated };
	}
}
