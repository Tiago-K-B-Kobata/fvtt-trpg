/**
 * O turno no combate (Básico p. 224–227): o que já foi gasto (padrão e movimento), preparar, atrasar e a ordem.
 * O estado fica no combatente (o dono pode gravar nele): { round, std, move } e { kind, text, round } da espera.
 * Nada aqui impede o jogador de agir: só mostra e lembra.
 */
import { CONDITIONS } from "./rules.js";
import { durationCombat, durationOf } from "./combat-rules.js";

const NO_ACTION = ["inconsciente", "atordoado", "pasmo", "paralisado", "fascinado"];
const ONE_ACTION = ["lento", "enjoado"];
const LONG = ["full", "minute", "hour", "day"];

/** "bonus" é o nome herdado da ação de movimento. */
export const actionCost = (type) => (type === "action" ? "std" : type === "bonus" ? "move" : LONG.includes(type) ? "full" : "");

/** Gasta uma ação. A padrão pode virar movimento, o contrário não; `one`: só uma das duas (lento, enjoado). */
export function spend({ std = false, move = false }, cost, { one = false } = {}) {
	const over = cost === "std" ? std : cost === "move" ? std && move : cost === "full" ? std || move : false;
	const next = {
		std: std || cost === "std" || cost === "full" || (cost === "move" && move),
		move: move || cost === "move" || cost === "full",
	};
	if (one && cost) next.std = next.move = true;
	return { ...next, over };
}

/** Ordem: iniciativa; empate, maior bônus de Iniciativa; depois maior Destreza. */
export function compareCombatants(a, b) {
	const n = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? -Infinity : Number(v));
	const by = (x, y) => (x === y ? 0 : y > x ? 1 : -1);
	const s = (c) => c.actor?.system ?? {};
	return by(n(a.initiative), n(b.initiative)) || by(n(s(a).skills?.init?.total), n(s(b).skills?.init?.total)) || by(n(s(a).abilities?.dex?.mod), n(s(b).abilities?.dex?.mod)) || (a.id > b.id ? 1 : -1);
}

/* -------------------------------------------- */
/*  Estado                                      */
/* -------------------------------------------- */

const setting = (key) => { try { return game.settings.get("trpg", key); } catch { return undefined; } };
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

/** O combatente desta ficha (o da vez, se houver mais de um token dela). */
export function combatantOf(actor, combat = game.combat) {
	const mine = [...(combat?.combatants ?? [])].filter((c) => c.actor === actor || (c.actor?.uuid && c.actor.uuid === actor?.uuid));
	return mine.find((c) => c.id === combat.combatant?.id) ?? mine[0] ?? null;
}

function stateOf(cb, combat) {
	const t = cb.flags?.trpg?.turn;
	const mine = combat.combatant?.id === cb.id;
	const spent = t && t.round === combat.round ? t : {};
	// A espera vale até começar o próximo turno dele
	const w = cb.flags?.trpg?.wait;
	const at = (combat.turns ?? []).findIndex((c) => c.id === cb.id);
	const pending = w?.kind && (combat.round === w.round || (combat.round === w.round + 1 && at > (combat.turn ?? 0)));
	const wait = pending ? w : null;
	return { mine, std: Boolean(spent.std), move: Boolean(spent.move), wait };
}

/** O que a barra "No seu turno" mostra; null = sem combate, fora dele ou ajuste desligado. */
export function turnView(actor, combat = game.combat) {
	if (!combat?.started || setting("trackActions") === false) return null;
	const cb = combatantOf(actor, combat);
	if (!cb) return null;
	const st = stateOf(cb, combat);
	const turns = combat.turns ?? [];
	const at = turns.findIndex((c) => c.id === cb.id);
	const ahead = st.mine || at < 0 ? 0 : (at - (combat.turn ?? 0) + turns.length) % turns.length;
	const label = (list) => CONDITIONS[list.find((id) => actor.statuses?.has?.(id))]?.label ?? "";
	const surprised = combat.round === 1 && actor.statuses?.has?.("surpreendido") ? "Surpreendido" : "";
	const cur = combat.combatant;
	return {
		...st, ahead, round: combat.round, combatantId: cb.id,
		now: cur ? (cur.hidden && !game.user.isGM ? "outra criatura" : cur.name) : "",
		blocked: label(NO_ACTION) || surprised, one: label(ONE_ACTION),
		last: turns.length < 2,
	};
}

const writeTurn = (cb, combat, { std, move }) => cb.update({ "flags.trpg.turn": { round: combat.round, std, move } });

/** Usou algo no próprio turno: marca a ação. Fora da vez (oportunidade, ação preparada) não gasta nada. */
export async function spendTurn(actor, cost) {
	const v = cost ? turnView(actor) : null;
	if (!v?.mine) return null;
	const cb = combatantOf(actor);
	if (!cb.isOwner) return null;
	const next = spend(v, cost, { one: Boolean(v.one) });
	if (next.std !== v.std || next.move !== v.move) await writeTurn(cb, game.combat, next);
	return next;
}

/** Clique na ação da barra: marca ou desmarca à mão. */
export async function toggleAction(actor, key) {
	const v = turnView(actor);
	if (v) await writeTurn(combatantOf(actor), game.combat, { std: v.std, move: v.move, [key]: !v[key] });
}

/* -------------------------------------------- */
/*  Preparar, atrasar e a ordem                 */
/* -------------------------------------------- */

const say = (actor, content) => foundry.documents.ChatMessage.create({
	...(actor.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }),
	speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), content,
});

/** @param {"ready"|"delay"|""} kind  preparar (gasta a padrão), atrasar (passa a vez) ou desistir da espera */
export async function setWait(actor, kind, text = "") {
	const combat = game.combat;
	const cb = combatantOf(actor);
	const v = turnView(actor);
	if (!cb || !v) return;
	if (!kind) return cb.update({ "flags.trpg.wait": null });
	const upd = { "flags.trpg.wait": { kind, text, round: combat.round } };
	if (kind === "ready") { const { std, move } = spend(v, "std", { one: Boolean(v.one) }); upd["flags.trpg.turn"] = { round: combat.round, std, move }; }
	await cb.update(upd);
	// O que preparou é segredo até acontecer: o chat não conta; atrasar todos veem na ordem
	if (kind === "delay") {
		await say(actor, `<p><i class="fas fa-hourglass-half" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> atrasou a vez.</p>`);
		await combat.nextTurn();
	}
}

/** "Agir agora": preparada entra antes de quem está agindo (reação); atrasada, logo depois. */
export async function actNow(actor) {
	const combat = game.combat;
	const cb = combatantOf(actor);
	const wait = turnView(actor)?.wait;
	if (!cb || !wait) return;
	const mode = wait.kind === "ready" ? "before" : "after";
	if (combat.combatant?.id !== cb.id) {
		if (game.user.isGM) await reorderInitiative(combat, cb.id, mode);
		else if (game.users.activeGM) game.socket.emit("system.trpg", { type: "reorder", combatId: combat.id, combatantId: cb.id, mode }, { recipients: [game.users.activeGM.id] });
		else return void ui.notifications.warn("O mestre precisa estar conectado para mudar a ordem.");
	}
	// Quem pede ao mestre deixa a espera marcada: ele confere e limpa
	if (game.user.isGM) await cb.update({ "flags.trpg.wait": null });
	await say(actor, mode === "before"
		? `<p><i class="fas fa-bolt" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> usa a ação preparada${wait.text ? `: ${esc(wait.text)}` : ""}.</p>`
		: `<p><i class="fas fa-person-running" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> age logo depois de ${esc(turnView(actor)?.now || "quem está agindo")}.</p>`);
}

/** Pedido do jogador: só vale para quem está mesmo esperando. */
export async function onReorderSocket(msg) {
	const combat = game.combats?.get?.(msg.combatId);
	const cb = combat?.combatants.get(msg.combatantId);
	if (!cb?.flags?.trpg?.wait?.kind || combat.combatant?.id === cb.id) return;
	await reorderInitiative(combat, cb.id, cb.flags.trpg.wait.kind === "ready" ? "before" : "after");
	await cb.update({ "flags.trpg.wait": null });
}

/** Muda a iniciativa para logo antes ou depois de quem está agindo, sem tirar a vez dele. */
export async function reorderInitiative(combat, id, mode) {
	const cur = combat.combatant;
	if (!cur || cur.id === id) return;
	const order = combat.turns.map((c) => c.id);
	const from = combat.turn;
	const others = combat.turns.filter((c) => c.id !== id);
	const i = others.findIndex((c) => c.id === cur.id);
	const here = Number(cur.initiative) || 0;
	const side = others[mode === "before" ? i - 1 : i + 1];
	const gap = side && side.initiative !== null ? Math.abs(Number(side.initiative) - here) : Infinity;
	const step = gap > 0.01 ? 0.01 : gap > 0 ? gap / 2 : 0.0001;
	const initiative = here + (mode === "before" ? step : -step);
	await combat.updateEmbeddedDocuments("Combatant", [{ _id: id, initiative }], { turnEvents: false, trpgReorder: true });
	const turn = combat.turns.findIndex((c) => c.id === cur.id);
	if (turn >= 0 && turn !== from) await combat.update({ turn }, { turnEvents: false, trpgReorder: { from } });
	await moveStartTurns(combat, order, [id]);
}

/** Condições contam pelo lugar na ordem em que começaram: a ordem mudou, o lugar acompanha a mesma pessoa. */
async function moveStartTurns(combat, order, moved) {
	const now = combat.turns.map((c) => c.id);
	const stayed = (list) => list.find((id) => id && !moved.includes(id));
	// Quem mudou de lugar: o que começou na vez antiga dele vence onde ela era (na vez de quem vinha logo depois)
	const placeOf = (i) => now.indexOf(moved.includes(order[i]) ? stayed(order.slice(i + 1)) ?? stayed(order.slice(0, i).reverse()) ?? order[i] : order[i]);
	for (const actor of new Set(combat.combatants.map((c) => c.actor).filter(Boolean))) {
		for (const fx of [...(actor.effects ?? [])]) {
			const d = durationOf(fx);
			if (!(d.rounds > 0) || d.startRound === null || durationCombat(fx) !== combat.id) continue;
			const turn = placeOf(d.startTurn);
			if (turn >= 0 && turn !== d.startTurn) await fx.update({ "start.turn": turn });
		}
	}
}

/** Um dado só para os inimigos, com o menor bônus entre eles (opcional do livro, p. 224). */
export async function groupInitiative(combat, ids) {
	const list = ids.map((id) => combat.combatants.get(id)).filter(Boolean);
	if (!list.length) return;
	const bonus = Math.min(...list.map((c) => Number(c.actor?.system?.skills?.init?.total) || 0));
	const roll = await new foundry.dice.Roll("1d20").evaluate();
	const curId = combat.combatant?.id;
	const order = combat.turns.map((c) => c.id);
	await combat.updateEmbeddedDocuments("Combatant", list.map((c) => ({ _id: c.id, initiative: roll.total + bonus })), { turnEvents: false, trpgReorder: true });
	const turn = combat.turns.findIndex((c) => c.id === curId);
	if (combat.started && turn >= 0 && turn !== combat.turn) await combat.update({ turn }, { turnEvents: false, trpgReorder: { from: combat.turn } });
	if (combat.started) await moveStartTurns(combat, order, list.map((c) => c.id));
	await foundry.documents.ChatMessage.create({ whisper: game.users.filter((u) => u.isGM).map((u) => u.id), content: `<p><i class="fas fa-users" aria-hidden="true"></i> Iniciativa dos inimigos: ${roll.total} ${bonus < 0 ? "−" : "+"} ${Math.abs(bonus)} = <strong>${roll.total + bonus}</strong> (${list.length}).</p>` });
}
