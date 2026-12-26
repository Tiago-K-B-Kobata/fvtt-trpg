/**
 * Combate montado (Básico p. 231): ficar na sela quando o cavaleiro ou a montaria sofre dano, e a concentração
 * para lançar magia em cima dela. O surdo (p. 239) usa o mesmo teste de lançar, com outra CD.
 */
import { applyCondition } from "./condition-effects.js";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const gmOnly = (actor) => (actor.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) });
const say = (actor, content) => foundry.documents.ChatMessage.create({ ...gmOnly(actor), speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), content });

/** Aviso com o botão do teste de Cavalgar (CD = dano sofrido); null se não precisa. */
export function rideCheck(actor, damage) {
	if (!(damage > 0) || !actor?.statuses?.has?.("montado")) return null;
	return say(actor, `<div class="trpg-bleeding"><p><i class="fas fa-horse" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> levou ${damage} de dano montado. Cavalgar CD ${damage}: se falhar, cai e sofre 1d6.</p>
		<button type="button" data-trpg-ride="${esc(actor.uuid)}" data-dc="${damage}"><i class="fas fa-dice-d20" aria-hidden="true"></i> Testar Cavalgar</button></div>`);
}

export async function rollRide(actor, dc) {
	if (!actor?.isOwner) return void ui.notifications.warn("Só o dono da ficha ou o mestre rola este teste.");
	if (!actor.statuses?.has("montado")) { ui.notifications.info(`${actor.name} já não está em cima da montaria.`); return null; }
	const roll = await actor.rollSkill("cav", { targetValue: dc });
	if (!roll) return null;
	if (roll.total >= dc) {
		await say(actor, `<p><i class="fas fa-horse" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> continua na sela.</p>`);
		return true;
	}
	for (const fx of [...actor.effects].filter((e) => e.statuses?.has?.("montado"))) await fx.delete();
	if (!actor.statuses?.has("caido")) await applyCondition(actor, "caido");
	const fall = await new foundry.dice.Roll("1d6").evaluate();
	await fall.toMessage({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor: "Caiu da montaria: PV perdidos", ...gmOnly(actor) });
	await actor.applyDamage(fall.total, 1);
	return false;
}

/** Testes de Vontade para a magia funcionar: { label, dc }. Falhou: os PM são gastos do mesmo jeito. */
export function castChecks(item) {
	if (item?.type !== "spell") return [];
	const level = Number(item.system?.level) || 0;
	const st = item.actor?.statuses;
	return [st?.has?.("montado") && { label: "Em cima da montaria", dc: 15 + level }, st?.has?.("surdo") && { label: "Surdo", dc: 10 + level }].filter(Boolean);
}

export function bindRide(html) {
	for (const btn of html?.querySelectorAll?.("[data-trpg-ride]") ?? []) {
		btn.addEventListener("click", async (ev) => {
			ev.preventDefault();
			btn.disabled = true;
			try { await rollRide(await fromUuid(btn.dataset.trpgRide), Number(btn.dataset.dc)); } finally { btn.disabled = false; }
		});
	}
}
