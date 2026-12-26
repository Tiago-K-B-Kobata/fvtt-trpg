/** Habilidade que volta depois de algumas rodadas (sopro do dragão: 1d4). Só conta em combate; fora dele está sempre pronta. */
const at = (item) => item?.flags?.trpg?.rechargeAt;
/** Rodadas que faltam (0 = pronta). */
export function rechargeLeft(item, combat = globalThis.game?.combat) {
	const r = at(item);
	return r && combat?.started && r.combat === combat.id ? Math.max(0, r.round - combat.round) : 0;
}
export const rechargeLabel = (item) => { const n = rechargeLeft(item); return n ? `volta em ${n} rodada${n > 1 ? "s" : ""}` : ""; };
/** Usou agora: sorteia quando volta e conta só para o mestre (ou para o dono, se for de jogador). */
export async function startRecharge(item) {
	const formula = item.flags?.trpg?.recharge;
	const combat = game.combat;
	if (!formula || !combat?.started) return 0;
	const n = Math.max(1, (await new foundry.dice.Roll(String(formula)).evaluate()).total);
	await item.setFlag("trpg", "rechargeAt", { combat: combat.id, round: combat.round + n });
	await foundry.documents.ChatMessage.create({ speaker: { alias: item.actor.name }, whisper: item.actor.hasPlayerOwner ? [] : game.users.filter((u) => u.isGM).map((u) => u.id), content: `<p><strong>${foundry.utils.escapeHTML(item.name)}</strong> volta em ${n} rodada${n > 1 ? "s" : ""}.</p>` });
	return n;
}
