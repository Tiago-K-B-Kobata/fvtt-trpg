import { applyDamageMessage } from "./target-results.js";
import { damageObject } from "./objetos.js";
/**
 * Highlight critical success or failure on d20 rolls
 */
export const highlightCriticalSuccessFailure = function (message, html) {
	if (!message.isRoll || !message.isContentVisible) return;

	// Highlight rolls where the first part is a d20 roll
	const roll = message.rolls.find((r) => {
		const d0 = r.dice[0];
		return d0?.faces === 20 && d0?.values.length === 1;
	});
	if (!roll) return;
	const d = roll.dice[0];

	// Ensure it is an un-modified d20 roll
	const isD20 = d.faces === 20 && d.values.length === 1;
	if (!isD20) return;
	const isModifiedRoll = "success" in d.results[0] || d.options.marginSuccess || d.options.marginFailure;
	if (isModifiedRoll) return;

	// Highlight successes and failures
	const critical = d.options.critical || 20;
	const fumble = d.options.fumble || 1;
	if (d.total >= critical) html.querySelector(".dice-total")?.classList.add("critical");
	else if (d.total <= fumble) html.querySelector(".dice-total")?.classList.add("fumble");
	else if (d.options.target) {
		if (roll.total >= d.options.target) html.querySelector(".dice-total")?.classList.add("success");
		else html.querySelector(".dice-total")?.classList.add("failure");
	}
};

/* -------------------------------------------- */

/**
 * Optionally hide the display of chat card action buttons which cannot be performed by the user
 */
export const displayChatActionButtons = function (message, html) {
	const chatCard = html.querySelector(".dnd5e.chat-card");
	if (chatCard) {
		const flavor = html.querySelector(".flavor-text");
		if (flavor && flavor.textContent === html.querySelector(".item-name")?.textContent) flavor.remove();

		// If the user is the message author or the actor owner, proceed
		let actor = message.speakerActor;
		if (actor && actor.isOwner) return;
		else if (game.user.isGM || message.isAuthor) return;

		// Otherwise conceal action buttons except for saving throw
		const buttons = chatCard.querySelectorAll("button[data-action]");
		buttons.forEach((btn) => {
			if (btn.dataset.action === "save") return;
			btn.style.display = "none";
		});
	}
};

/* -------------------------------------------- */

/**
 * This function is used to hook into the Chat Log context menu to add additional options to each message
 * These options make it easy to conveniently apply damage to controlled tokens based on the value of a Roll
 *
 * @param {HTMLElement} html    The Chat Message being rendered
 * @param {Array} options       The Array of Context Menu options
 *
 * @return {Array}              The extended options Array including new context choices
 */
export const addChatMessageContextOptions = function (html, options) {
	let canApply = (li) => {
		const message = game.messages.get(li.dataset.messageId);
		const type = message?.flags?.trpg?.roll?.type;
		return message?.isRoll && message?.isContentVisible && (!type || type === "damage") && (canvas?.tokens?.controlled.length || game.user?.targets?.size);
	};
	options.push(
		{
			name: game.i18n.localize("TRPG.ChatContextDamage"),
			icon: '<i class="fas fa-user-minus"></i>',
			condition: canApply,
			callback: (li) => applyChatCardDamage(li, 1),
		},
		{
			name: game.i18n.localize("TRPG.ChatContextHealing"),
			icon: '<i class="fas fa-user-plus"></i>',
			condition: canApply,
			callback: (li) => applyChatCardDamage(li, -1),
		},
		{
			name: game.i18n.localize("TRPG.ChatContextDoubleDamage"),
			icon: '<i class="fas fa-user-injured"></i>',
			condition: canApply,
			callback: (li) => applyChatCardDamage(li, 2),
		},
		{
			name: game.i18n.localize("TRPG.ChatContextHalfDamage"),
			icon: '<i class="fas fa-user-shield"></i>',
			condition: canApply,
			callback: (li) => applyChatCardDamage(li, 0.5),
		},
		{
			name: "Aplicar em um objeto…",
			icon: '<i class="fas fa-hammer"></i>',
			condition: (li) => { const m = game.messages.get(li.dataset.messageId); return game.user.isGM && m?.isRoll && m.flags?.trpg?.roll?.type === "damage"; },
			callback: (li) => damageObject(game.messages.get(li.dataset.messageId)),
		}
	);
	return options;
};

/* -------------------------------------------- */

/**
 * Apply rolled dice damage to the token or tokens which are currently controlled.
 * This allows for damage to be scaled by a multiplier to account for healing, critical hits, or resistance
 *
 * @param {HTMLElement} li      The chat entry which contains the roll data
 * @param {Number} multiplier   A damage multiplier to apply to the rolled damage.
 * @return {Promise}
 */
function applyChatCardDamage(li, multiplier) {
	const message = game.messages.get(li.dataset.messageId);
	if (!message?.isRoll || !message.isContentVisible) return;
	// Alvos marcados (T) ou, sem alvo, os tokens selecionados; RD/RE descontadas por parte do dano
	return applyDamageMessage(message, multiplier);
}

/* -------------------------------------------- */
