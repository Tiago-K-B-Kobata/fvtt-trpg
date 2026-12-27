/**
 * "Pode rolar de novo um teste de X que acabou de fazer" (Atlético, Persuasivo, Iniciativa Aprimorada…): botão no cartão
 * do teste. Refaz a mesma conta com dados novos e vale o segundo resultado, mesmo pior.
 */
/** O talento que deixa repetir o teste desta perícia, ou null. */
export const rerollSource = (actor, skillId) => [...(actor?.items ?? [])].find((i) => i.flags?.trpg?.reroll === `skill.${skillId}`) ?? null;
/** Dá para repetir a partir desta mensagem? { actor, item, skillId } ou null. */
export function canReroll(message, actor, user) {
	const roll = message.flags?.trpg?.roll;
	if (roll?.type !== "skill" || roll.again || ((message.blind || message.isContentVisible === false) && !user?.isGM) || message.flags.trpg.rerolled || !message.rolls?.length || !(actor?.isOwner && (user?.isGM || message.author?.id === user?.id))) return null;
	const item = rerollSource(actor, roll.skillId);
	return item ? { actor, item, skillId: roll.skillId } : null;
}
export function bindReroll(html, message) {
	const Msg = foundry.documents.ChatMessage;
	const actor = message.speaker?.actor || message.speaker?.token ? Msg.getSpeakerActor(message.speaker) : null;
	const can = canReroll(message, actor, game.user);
	if (!can) return;
	const b = document.createElement("button");
	b.type = "button";
	b.className = "trpg-reroll";
	b.innerHTML = '<i class="fas fa-rotate-right" aria-hidden="true"></i> <span></span>';
	b.querySelector("span").textContent = `Rolar de novo (${can.item.name})`;
	b.title = "Vale o segundo resultado, mesmo que pior";
	b.addEventListener("click", async () => {
		if (message.flags?.trpg?.rerolled) return;
		b.disabled = true;
		try {
			await message.update({ "flags.trpg.rerolled": true }); // reserva antes: outro computador não rola também
			const roll = await message.rolls[0].reroll();
			const data = { speaker: message.speaker, flavor: `${message.flavor ?? ""} — de novo, vale este (${can.item.name})`, flags: { trpg: { roll: { ...message.flags.trpg.roll, again: true } } } };
			// Privada: vai para as mesmas pessoas da primeira, nem mais nem menos
			if (message.whisper?.length || message.blind) await Msg.create({ ...data, rolls: [roll], sound: CONFIG.sounds?.dice, whisper: [...message.whisper], blind: Boolean(message.blind) });
			else await roll.toMessage(data, { messageMode: "public" });
		} catch (err) { b.disabled = false; void message.update({ "flags.trpg.rerolled": false }).catch(() => {}); console.error("TRPG | rolar de novo", err); ui.notifications.error("Não foi possível rolar de novo."); }
	});
	(html.querySelector(".message-content") ?? html).append(b);
}
