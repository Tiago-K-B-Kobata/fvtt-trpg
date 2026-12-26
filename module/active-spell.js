/**
 * Magia que continua ativa (Convocar Relâmpagos, Lâmina Invisível…): flags.trpg.active do item →
 *   { turns, action, text, uses }
 * Lançar prende um efeito no conjurador; a cada turno dele o chat lembra a ação e oferece "Usar de novo", sem gastar PM.
 */
import { isNewTurn } from "./combat-rules.js";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const s = (n) => (n === 1 ? "" : "s");

/** Depois de lançar: começa (ou renova) o efeito no conjurador. */
export async function startActive(item) {
	const a = item.flags?.trpg?.active;
	const turns = (parseInt(a?.turns) || 0) * (item.metaEffects?.duration ?? 1);
	if (!turns || !item.actor) return null;
	for (const fx of [...item.actor.effects].filter((e) => e.flags?.trpg?.active?.itemId === item.id)) await fx.delete();
	const uses = parseInt(a.uses) || 0;
	if (uses === 1) return null; // o lançamento já gastou o único uso
	const always = globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS;
	const [fx] = await item.actor.createEmbeddedDocuments("ActiveEffect", [{
		name: `${item.name} (ativa)`,
		img: item.img || "icons/svg/aura.svg",
		description: `<p>${esc(a.action)}: ${esc(a.text)}. Dura ${turns} rodadas. Retire o efeito para encerrar antes.</p>`,
		...(always === undefined ? {} : { showIcon: always }),
		// O lançamento já conta como a primeira vez
		flags: { trpg: { active: { itemId: item.id, name: item.name, action: a.action ?? "", text: a.text ?? "", left: turns, level: Number(item.system.level) || 0, dc: Number(item.system.save?.dc) || 0, uses: uses ? uses - 1 : null, ...(item.flags?.trpg?.device ? { data: item.toObject() } : {}) } } }, // de varinha: a magia não está na ficha
	}]);
	return fx;
}

const lastTurn = new Map();

/** Hook updateCombat: no início do turno do conjurador, conta a rodada e oferece usar de novo. */
export async function tickActive(combat, changed, options = {}) {
	if (!game.users.activeGM?.isSelf || !isNewTurn(lastTurn, combat, changed, options)) return;
	const actor = combat.combatant?.actor;
	if (!actor) return;
	for (const fx of [...actor.effects]) {
		const a = fx.flags?.trpg?.active;
		if (!a || fx.disabled) continue;
		const left = (Number(a.left) || 0) - 1;
		if (left <= 0) {
			await fx.delete();
			await post(actor, `<p><i class="fas fa-hourglass-end"></i> <strong>${esc(a.name)}</strong> terminou.</p>`);
			continue;
		}
		await fx.update({ "flags.trpg.active.left": left });
		await post(actor, `<div class="trpg-active-spell"><p><i class="fas fa-wand-sparkles"></i> <strong>${esc(a.name)}</strong> continua ativa: ${esc(a.action)} — ${esc(a.text)}.</p>
			<p class="trpg-active-left">Resta${left === 1 ? "" : "m"} ${left} rodada${s(left)}${a.uses ? ` e ${a.uses} uso${s(a.uses)}` : ""}.</p>
			<button type="button" data-trpg-active="${fx.id}" data-actor-uuid="${esc(actor.uuid)}"><i class="fas fa-rotate-right"></i> Usar de novo (sem gastar PM)</button></div>`);
	}
}

function post(actor, content) {
	return foundry.documents.ChatMessage.create({
		...(actor.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }),
		speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
		content,
	});
}

/** "Usar de novo": publica o cartão da magia sem cobrar PM; conta o uso, se houver limite. */
export async function useActive(actor, effectId) {
	const fx = [...(actor?.effects ?? [])].find((e) => e.id === effectId);
	const a = fx?.flags?.trpg?.active;
	const item = a && (actor.items.get(a.itemId) ?? (a.data ? new CONFIG.Item.documentClass(a.data, { parent: actor }) : null));
	if (!item || fx.disabled) {
		ui.notifications.warn("Esta magia não está mais ativa.");
		return false;
	}
	if (a.uses !== null && a.uses !== undefined) {
		if (a.uses <= 1) await fx.delete();
		else await fx.update({ "flags.trpg.active.uses": a.uses - 1 });
	}
	await item.displayCard();
	return true;
}

/** Botão no chat: só o dono do conjurador (ou o mestre). */
export function bindActiveSpell(html) {
	for (const btn of html.querySelectorAll("[data-trpg-active]")) {
		btn.addEventListener("click", async () => {
			const actor = await fromUuid(btn.dataset.actorUuid);
			if (!actor?.isOwner) return ui.notifications.warn("Só quem controla o conjurador pode usar.");
			btn.disabled = true;
			await useActive(actor, btn.dataset.trpgActive);
		});
	}
}
