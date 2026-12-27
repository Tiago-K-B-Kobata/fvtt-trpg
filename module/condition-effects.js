/**
 * Condições como efeitos de status: lista para CONFIG.statusEffects e contagem das rodadas no combate.
 */
import { durationCombat, durationData, durationOf, overdue, roundsStatus } from "./combat-rules.js";

/**
 * Lista de efeitos de status. No v14 o Foundry também lê por id (CONFIG.statusEffects.abalado):
 * cada condição fica acessível pela posição e pelo id (este fora da enumeração).
 */
export function statusEffectList(base, conditions, icons) {
	const dead = [...(base ?? [])].find((s) => s.id === "dead");
	const list = [
		...(dead ? [dead] : []),
		...Object.entries(conditions).map(([id, c]) => ({ id, name: c.label, img: icons[id] ?? "icons/svg/aura.svg" })),
	];
	for (const s of list) Object.defineProperty(list, s.id, { value: s, enumerable: false, configurable: true, writable: true });
	return list;
}

/** Liga uma condição, já com as rodadas (uma gravação só = um redesenho). 0 rodadas = até alguém tirar. */
export async function applyCondition(actor, id, rounds = 0, flags = null) {
	if (rounds > 0) flags = { timed: true, ...flags }; // com prazo e nosso: sweepExpired pode encerrar
	const AEClass = CONFIG.ActiveEffect?.documentClass;
	if (typeof AEClass?.fromStatusEffect === "function") {
		try {
			const eff = await AEClass.fromStatusEffect(id);
			if (rounds > 0) eff.updateSource(durationData(rounds, game.combat));
			if (flags) eff.updateSource({ flags: { trpg: flags } });
			return await AEClass.create(eff.toObject(), { parent: actor, keepId: true });
		} catch (err) {
			console.warn("TRPG | condição com duração: caindo para o modo simples", err);
		}
	}
	const def = CONFIG.statusEffects?.find((e) => e.id === id);
	const [fx] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: def?.name ?? id, img: def?.img ?? "icons/svg/aura.svg", statuses: [id], ...(rounds > 0 ? durationData(rounds, game.combat) : {}), ...(flags ? { flags: { trpg: flags } } : {}) }]);
	return fx;
}

/** Finta: a guarda abre só para quem fintou, no próximo ataque (p. 227). */
export async function applyFeint(actor, by, rounds = 2) {
	const always = globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS;
	for (const fx of [...actor.effects].filter((e) => e.flags?.trpg?.feint?.by === by?.uuid)) await fx.delete();
	const [fx] = await actor.createEmbeddedDocuments("ActiveEffect", [{
		name: `Caiu na finta de ${by?.name ?? "alguém"}`, img: "icons/svg/downgrade.svg",
		description: `<p>Desprevenido só para ${foundry.utils.escapeHTML(by?.name ?? "quem fintou")}, no próximo ataque contra ele.</p>`,
		...(always === undefined ? {} : { showIcon: always }),
		...durationData(rounds, game.combat), flags: { trpg: { feint: { by: by?.uuid ?? "" } } },
	}]);
	return fx;
}

const ending = new Set(); // efeitos sendo removidos (o hook pode disparar de novo antes de terminar)

/** A cada rodada/turno: condição com N rodadas aplicada fora do combate passa a contar; a que completou sai e avisa. */
export async function tickConditions(combat, changed, options = {}) {
	// Atrasar, preparar e iniciativa em grupo: é o mesmo turno em outra posição
	if (!game.users.activeGM?.isSelf || options?.trpgReorder) return;
	if (!("round" in changed || "turn" in changed) || !combat.started) return;
	const now = { round: combat.round, turn: combat.turn };
	const seen = new Set();
	for (const cb of combat.combatants) {
		const actor = cb.actor;
		if (!actor || seen.has(actor.uuid)) continue;
		seen.add(actor.uuid);
		for (const fx of [...actor.effects]) {
			const d = durationOf(fx);
			if (!(d.rounds > 0) || ending.has(fx.uuid) || isForeign(fx)) continue; // o de outro módulo é dele
			const fxCombat = durationCombat(fx);
			// Sem início, ou veio de outro combate: a contagem começa neste
			if (d.startRound === null || (fxCombat && fxCombat !== combat.id)) {
				// O relógio do mundo diz quanto já correu fora do combate: conta só o que resta
				const since = fx._source?.start?.time ?? fx.start?.time, clock = game.time?.worldTime;
				const ran = Number.isFinite(since) && Number.isFinite(clock) ? Math.max(0, Math.floor((clock - since) / (CONFIG.time?.roundTime || 6))) : 0;
				if (ran < d.rounds) { await fx.update(durationData(d.rounds - ran, combat)); continue; }
			} else if (!roundsStatus(d, now).expired) continue;
			const name = fx.name;
			ending.add(fx.uuid);
			try {
				await fx.delete();
			} catch (err) {
				console.warn("TRPG | não removeu a condição vencida", err);
				continue;
			} finally {
				ending.delete(fx.uuid);
			}
			await foundry.documents.ChatMessage.create({
				// NPC: aviso só para o mestre (não revela inimigo escondido)
				...(actor.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }),
				speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
				content: `<p><i class="fas fa-hourglass-end"></i> <strong>${foundry.utils.escapeHTML(name)}</strong> terminou em <strong>${foundry.utils.escapeHTML(actor.name)}</strong> (${d.rounds} rodada${d.rounds > 1 ? "s" : ""}).</p>`,
			});
		}
	}
}

let sweeping = null, swept = null;
/** O efeito é do sistema? Condição sem marca de ninguém (mundo antigo, menu do token) também conta; com marca de outro módulo, não. */
const isForeign = (fx) => !fx.flags?.trpg && Object.keys(fx.flags ?? {}).some((k) => k !== "core");
export const isOurs = (fx) => Boolean(fx.flags?.trpg) || (fx.statuses?.size > 0 && !Object.keys(fx.flags ?? {}).some((k) => k !== "core"));

/** Hook updateWorldTime: fora do combate (ou para quem saiu dele), o que venceu acaba de verdade, com um aviso só. */
export async function sweepExpired() {
	if (!game.users.activeGM?.isSelf) return;
	if (sweeping) return sweeping; // uma por vez; se o relógio andar no meio, ela passa de novo
	sweeping = (async () => {
		do { swept = game.time.worldTime; await sweepOnce(swept); } while (game.time.worldTime !== swept);
	})();
	try { await sweeping; } finally { sweeping = null; }
}

async function sweepOnce(now) {
	// Quem está lutando é contado por rodada, em tickConditions
	const fighting = new Set([...(game.combats ?? [])].filter((c) => c.started).flatMap((c) => [...c.combatants].map((x) => x.actor?.uuid)));
	const loose = [...(game.scenes ?? [])].flatMap((s) => [...s.tokens].filter((t) => !t.actorLink && t.delta?._source?.effects?.length).map((t) => t.actor));
	const done = [];
	for (const actor of [...game.actors, ...loose]) {
		if (!actor || fighting.has(actor.uuid)) continue;
		for (const fx of [...actor.effects]) {
			if (ending.has(fx.uuid) || !isOurs(fx)) continue; // efeito de módulo ou feito à mão não é nosso
			const late = overdue(fx, now, CONFIG.time?.roundTime || 6);
			if (late === null) continue;
			ending.add(fx.uuid);
			try {
				await fx.delete({ trpgLate: late });
				done.push({ name: fx.name, actor });
			} catch (err) {
				console.warn("TRPG | não removeu o efeito vencido", err);
			} finally {
				ending.delete(fx.uuid);
			}
		}
	}
	for (const open of [true, false]) { // NPC: aviso só para o mestre
		const list = done.filter((d) => Boolean(d.actor.hasPlayerOwner) === open);
		if (!list.length) continue;
		await foundry.documents.ChatMessage.create({
			...(open ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }),
			content: `<p><i class="fas fa-hourglass-end"></i> Com o passar do tempo, terminou: ${list.map((d) => `<strong>${foundry.utils.escapeHTML(d.name)}</strong> (${foundry.utils.escapeHTML(d.actor.name)})`).join(", ")}.</p>`,
		});
	}
}
