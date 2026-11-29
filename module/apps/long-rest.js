export default class LongRestDialog {
	static async longRestDialog() {
		const content = await foundry.applications.handlebars.renderTemplate(
			"systems/trpg/templates/apps/long-rest.html",
			{ newDay: true },
		);
		return foundry.applications.api.DialogV2.confirm({
			classes: ["dnd5e"],
			window: { title: game.i18n.localize("TRPG.LongRest") },
			content: content.replace(/<\/?form\b[^>]*>/gi, ""),
			rejectClose: false,
			yes: { label: game.i18n.localize("TRPG.Rest"), default: true },
			no: { label: game.i18n.localize("Cancel") },
		});
	}
}
