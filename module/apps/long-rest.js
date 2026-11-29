export default class LongRestDialog {
	/**
	 * Janela de descanso. Se o personagem tem magias preparadas, pergunta se quer repreparar as
	 * mesmas (cobra o PM de novo, p. 145–146) ou zerar e preparar do zero.
	 * @param {object} [opts]
	 * @param {number} [opts.preparedCopies=0]  cópias preparadas na última preparação
	 * @param {number} [opts.prepareCost=0]     PM para repreparar todas
	 * @returns {Promise<{reprepare:boolean}|false>}
	 */
	static async longRestDialog({ preparedCopies = 0, prepareCost = 0 } = {}) {
		const content = await foundry.applications.handlebars.renderTemplate("systems/trpg/templates/apps/long-rest.html", {
			newDay: true,
			hasPrepared: preparedCopies > 0,
			preparedCopies,
			prepareCost,
		});
		const result = await foundry.applications.api.DialogV2.confirm({
			classes: ["dnd5e", "trpg-config-app"],
			window: { title: game.i18n.localize("TRPG.LongRest") },
			content: content.replace(/<\/?form\b[^>]*>/gi, ""),
			rejectClose: false,
			yes: {
				label: game.i18n.localize("TRPG.Rest"),
				default: true,
				callback: (_event, button) => ({ reprepare: Boolean(button.form?.elements?.reprepare?.checked) }),
			},
			no: { label: game.i18n.localize("Cancel") },
		});
		return result && typeof result === "object" ? result : false;
	}
}
