const { DocumentSheetV2, HandlebarsApplicationMixin } = foundry.applications.api;

export default class ConfigSheet extends HandlebarsApplicationMixin(DocumentSheetV2) {
	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "trpg-config-app"],
		position: { height: "auto" },
		form: { submitOnChange: false, closeOnSubmit: true },
	};

	/** Janelas com _updateConfig recebem os campos do formulário como estão (a validação do v14 descartaria
	 * campos que não existem no esquema do ator/item, e a lista salva ficaria vazia). */
	_prepareSubmitData(event, form, formData, updateData) {
		if (this._updateConfig) return this._processFormData(event, form, formData);
		return super._prepareSubmitData(event, form, formData, updateData);
	}

	async _processSubmitData(event, form, data, options) {
		if (!this.isEditable) return {};
		if (!this._updateConfig) return super._processSubmitData(event, form, data, options);
		const updated = await this._updateConfig(event, data);
		return { updated };
	}
}
