export default class SelectItemsPrompt {
	static async create(items, { hint }) {
		const content = await foundry.applications.handlebars.renderTemplate(
			"systems/trpg/templates/apps/select-items-prompt.html", { items, hint },
		);
		const selected = await foundry.applications.api.DialogV2.wait({
			classes: ["dnd5e", "select-items-prompt", "sheet"],
			window: { title: game.i18n.localize("TRPG.SelectItemsPromptTitle") },
			content: content.replace(/<\/?form\b[^>]*>/gi, ""),
			rejectClose: false,
			render: (_event, dialog) => {
				for (const image of dialog.element.querySelectorAll(".item-image")) {
					image.addEventListener("click", () => {
						items.find((item) => item.id === image.dataset.itemId)?.sheet.render({ force: true });
					});
				}
			},
			buttons: [
				{
					action: "apply", label: game.i18n.localize("TRPG.Apply"), default: true,
					callback: (_event, button) => {
						const data = new foundry.applications.ux.FormDataExtended(button.form).object;
						return Object.keys(data).filter((id) => data[id]);
					},
				},
				{ action: "cancel", label: game.i18n.localize("TRPG.Skip"), callback: () => [] },
			],
		});
		return selected ?? [];
	}
}
