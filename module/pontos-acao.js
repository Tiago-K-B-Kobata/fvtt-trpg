/**
 * Pontos de ação (Básico p. 124–125): só personagens de jogador. Cada sessão começa com 1; o mestre dá mais.
 * Guardados em flags.trpg.actionPoints (vazio = 1). Um ponto por benefício por rodada.
 */
import { combatantOf, turnView } from "./acoes.js";
import { durationData, saveOutcome } from "./combat-rules.js";
import { GM_SOCKET, boostAttack, createWithMode, naturalD20, postResults } from "./target-results.js";

const TIERS = [["1d4", "1d8+1"], ["1d6", "2d8+3"], ["1d8", "3d8+5"], ["1d10", "4d8+7"], ["1d12", "5d8+9"]];
const RECENT = 10 * 60e3; // a última rolagem precisa ser de agora há pouco
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const enabled = () => { try { return game.settings.get("trpg", "actionPoints") !== false; } catch { return true; } };

/** Dado extra e PV recuperados no nível: { die, heal }. */
export function pointDice(level) {
	const [die, heal] = TIERS[Math.min(4, Math.max(0, Math.ceil((Number(level) || 1) / 4) - 1))];
	return { die, heal };
}

/** Quantos pontos tem; null = esta ficha não usa (NPC ou ajuste desligado). */
export function pointsOf(actor) {
	if (actor?.type !== "character" || actor.flags?.trpg?.ally?.of || actor.flags?.trpg?.npc || !enabled()) return null;
	const n = actor.flags?.trpg?.actionPoints;
	return n === undefined || n === null ? sessionPoints(actor) : Math.max(0, Number(n) || 0);
}
/** Com quantos começa a sessão: 1, mais o que um talento der. */
const sessionPoints = (actor) => Math.max(0, 1 + (actor.bookEffects?.sum?.(["actionPoint"]).total ?? 0));

const mineRow = (tr, actor) => tr?.type === "save" && tr.results?.find((r) => r.actorUuid === actor.uuid && r.total !== undefined);

/** Última jogada do personagem que ainda pode receber o dado: { kind: "roll"|"save", message, label, total, attack? } ou null. */
export function lastRoll(actor, messages = game.messages?.contents ?? [], now = Date.now()) {
	const used = new Set(messages.map((m) => m.flags?.trpg?.boosted).filter(Boolean));
	// Depois de recarregar a página a lista é a mesma; a marca local cobre a mensagem que ainda não chegou
	for (let i = messages.length - 1; i >= 0; i--) {
		const m = messages[i];
		if (now - m.timestamp > RECENT) break;
		if (m.visible === false || m.isContentVisible === false || (m.blind && !game.user.isGM) || used.has(m.id) || RECENTLY.has(m.id)) { if (mineRow(m.flags?.trpg?.targetResults, actor) || (m.speaker?.actor === actor.id && naturalD20(m.rolls?.[0]))) return null; continue; }
		const row = mineRow(m.flags?.trpg?.targetResults, actor);
		if (row) return { kind: "save", message: m, label: row.label ?? "Resistência", total: row.total, row };
		const roll = m.rolls?.[0];
		if (m.speaker?.actor !== actor.id || !roll?.dice?.some((d) => d.faces === 20)) continue;
		const attack = messages.slice(i + 1).find((x) => x.flags?.trpg?.targetResults?.type === "attack" && x.flags.trpg.targetResults.actorId === actor.id) ?? null;
		return { kind: "roll", message: m, label: m.flavor || "Jogada", total: roll.total, attack };
	}
	return null;
}
const RECENTLY = new Set();

/** Efeitos que continuam e deixam tentar de novo: têm teste e CD. */
export const resistable = (actor) => [...(actor.effects ?? [])].flatMap((e) => {
	const m = e.flags?.trpg?.magic, d = e.flags?.trpg?.dot?.save;
	const [save, dc] = m?.save && Number(m.dc) ? [m.save, Number(m.dc)] : d?.ability && Number(d.dc) ? [d.ability, Number(d.dc)] : [];
	return save ? [{ id: e.id, name: e.name, save, dc, effect: e }] : [];
});

const usedNow = (actor) => {
	const r = actor.flags?.trpg?.apRound;
	return game.combat?.started && r?.combat === game.combat.id && r.round === game.combat.round ? r.used ?? [] : [];
};

/** O que dá para fazer com um ponto agora: [{ id, name, text, why }]; `why` = por que não dá. */
export function options(actor) {
	const { die, heal } = pointDice(actor.system.details?.level);
	const used = usedNow(actor);
	const roll = lastRoll(actor);
	const hp = actor.system.attributes.hp;
	const turn = turnView(actor);
	const list = [
		{ id: "die", icon: "fa-dice-d20", name: `Somar ${die} na última jogada`, text: roll ? `${roll.label}: ${roll.total}` : "Ataque, perícia, habilidade ou resistência", why: roll ? "" : "Faça a rolagem primeiro" },
		{ id: "ac", icon: "fa-shield-halved", name: `Somar ${die} na CA`, text: "Até o começo do seu próximo turno", why: "" },
		{ id: "save", icon: "fa-rotate-right", name: "Tentar resistir de novo", text: "Contra um efeito que continua em você", why: resistable(actor).length ? "" : "Nenhum efeito com teste ativo" },
		{ id: "action", icon: "fa-person-running", name: "Uma ação a mais", text: "Padrão ou de movimento, nesta rodada", why: !game.combat?.started ? "Só em combate" : !turn?.mine ? "Só na sua vez" : turn.std || turn.move ? "" : "Você ainda tem as duas ações" },
		{ id: "heal", icon: "fa-heart", name: `Recuperar ${heal} PV`, text: `PV: ${hp.value} de ${hp.max}`, why: Number(hp.value) >= Number(hp.max) + (Number(hp.tempmax) || 0) ? "Seus PV já estão cheios" : hp.state === "morto" ? "O personagem morreu" : "" },
	];
	return list.map((o) => (used.includes(o.id) ? { ...o, why: "Já usado nesta rodada" } : o));
}

const roll = async (formula) => new foundry.dice.Roll(formula).evaluate();
const say = (actor, text, { rolls = [], flags = {}, source = null, undo = null } = {}) => {
	const data = {
		speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), rolls,
		content: `<div class="trpg-ap-card"><p><i class="fas fa-star" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> gastou um ponto de ação: ${text}</p>${undo ? `<button type="button" class="trpg-card-refund" data-trpg-refund title="Gastou por engano: devolve o ponto e desfaz o efeito"><i class="fas fa-rotate-left" aria-hidden="true"></i> Devolver</button>` : ""}</div>`,
		flags: { trpg: { ...flags, ...(undo ? { spent: undo } : {}) } },
	};
	// Jogada escondida: o complemento vai só para quem viu a primeira
	if (source?.whisper?.length) return foundry.documents.ChatMessage.create({ ...data, whisper: [...source.whisper], blind: !!source.blind });
	return createWithMode(data, "public");
};

const BUSY = new Set();
/**
 * Gasta um ponto. @param {"die"|"ac"|"save"|"action"|"heal"} id  @param {{effect?: string, action?: "std"|"move"}} [choice]
 * @returns {Promise<boolean>} false = não gastou
 */
export async function spendPoint(actor, id, choice = {}) {
	const have = pointsOf(actor);
	const option = options(actor).find((o) => o.id === id);
	if (!have || !option || option.why || BUSY.has(actor.uuid)) return false;
	BUSY.add(actor.uuid);
	try {
		const done = await USE[id](actor, pointDice(actor.system.details?.level), choice);
		if (!done) return false;
		const round = game.combat?.started ? { "flags.trpg.apRound": { combat: game.combat.id, round: game.combat.round, used: [...usedNow(actor), id] } } : {};
		await actor.update({ "flags.trpg.actionPoints": have - 1, ...round, ...done.updates });
		const back = done.undo ? [{ uuid: actor.uuid, path: "flags.trpg.actionPoints", delta: 1 }, ...done.undo] : null;
		await say(actor, done.text, { rolls: done.rolls, flags: done.flags, source: done.source, undo: back });
		await done.after?.();
		return true;
	} finally { BUSY.delete(actor.uuid); }
}

const USE = {
	async die(actor, { die }) {
		const last = lastRoll(actor);
		const r = await roll(die);
		const total = last.total + r.total;
		RECENTLY.add(last.message.id);
		return {
			text: `${esc(last.label)}, ${last.total} + ${r.total} = <strong>${total}</strong>.`, rolls: [r], flags: { boosted: last.message.id }, source: last.message,
			after: async () => {
				if (last.kind === "save") return boostSave(actor, last, r.total);
				if (!last.attack) return;
				const msg = { type: "actionPoint", attackId: last.attack.id, bonus: r.total };
				if (game.user.isGM) return boostAttack(msg);
				if (game.users.activeGM) game.socket.emit(GM_SOCKET, msg, { recipients: [game.users.activeGM.id] });
			},
		};
	},
	async ac(actor, { die }) {
		const r = await roll(die);
		const combat = game.combat?.started && combatantOf(actor) ? game.combat : null;
		const data = durationData(1, combat);
		if (combat) {
			// Acaba quando chegar a vez dele, mesmo gasto na vez de outro
			const at = (combat.turns ?? []).findIndex((c) => c.id === combatantOf(actor).id);
			if (at >= 0) Object.assign(data.start, { turn: at, round: at > (combat.turn ?? 0) ? combat.round - 1 : combat.round });
		}
		const [fx] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: `Ponto de ação: +${r.total} na CA`, img: "icons/svg/shield.svg", ...data, flags: { trpg: { fx: [{ target: "ac", value: r.total }] } } }]);
		return { text: `<strong>+${r.total}</strong> na CA até o começo do próximo turno.`, rolls: [r], undo: fx?.uuid ? [{ uuid: fx.uuid, remove: true }] : [] };
	},
	async save(actor, _dice, { effect }) {
		const all = resistable(actor);
		const e = all.find((x) => x.id === effect) ?? (all.length === 1 ? all[0] : null);
		if (!e) return null;
		const r = await actor.rollAbilitySave(e.save, { fastForward: false });
		if (!r) return null;
		const { success } = saveOutcome({ d20: naturalD20(r), total: r.total, dc: e.dc });
		return { text: `novo teste contra ${esc(e.name)}: <strong>${success ? "passou, o efeito acabou" : "não conseguiu"}</strong>.`, after: async () => { if (success) await e.effect.delete(); } };
	},
	async action(actor, _dice, { action }) {
		const v = turnView(actor);
		const key = action && v[action] ? action : v.std ? "std" : "move";
		const cb = combatantOf(actor);
		const before = cb.flags?.trpg?.turn ?? null;
		await cb.update({ "flags.trpg.turn": { round: game.combat.round, std: v.std, move: v.move, [key]: false } });
		return { text: `mais uma ação <strong>${key === "std" ? "padrão" : "de movimento"}</strong> nesta rodada.`, undo: [{ uuid: cb.uuid, path: "flags.trpg.turn", before }] };
	},
	async heal(actor, { heal }) {
		const r = await roll(heal);
		const hp = actor.system.attributes.hp;
		const now = Number(hp.value) || 0;
		const n = Math.min(r.total, (Number(hp.max) || 0) + (Number(hp.tempmax) || 0) - now);
		return { text: `recupera <strong>${n}</strong> PV.`, rolls: [r], updates: { "system.attributes.hp.value": now + n }, undo: [{ uuid: actor.uuid, path: "system.attributes.hp.value", delta: -n }] };
	},
};

/** Resistência contra uma magia: cartão novo com o resultado refeito; o dano lê sempre o mais novo. */
async function boostSave(actor, { message, row }, bonus) {
	const tr = message.flags.trpg.targetResults;
	const total = row.total + bonus;
	const { success } = saveOutcome({ d20: row.d20, total, dc: row.dc });
	return postResults({
		speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), source: message,
		data: { kind: "save", icon: "fa-star", title: "Ponto de ação na resistência", rows: [{ name: actor.name, img: actor.img, rollText: `${row.label} ${total}`, vsText: `contra CD ${row.dc}`, outcome: success ? "Passou" : "Ainda falhou", outcomeIcon: success ? "fa-shield-halved" : "fa-xmark", cls: success ? "is-good" : "is-bad", note: row.d20 === 1 ? "1 natural: sempre falha." : "" }] },
		flags: { targetResults: { ...tr, results: [{ ...row, total, success }] }, boosted: message.id },
	});
}

/** O mestre dá ou tira. */
export async function givePoint(actor, by = 1) {
	const have = pointsOf(actor);
	if (have !== null) await actor.update({ "flags.trpg.actionPoints": Math.max(0, have + by) });
}

/** Sessão nova: o que sobrou não passa adiante; todos recomeçam (p. 124). */
export async function newSession(actors) {
	const list = actors.filter((a) => pointsOf(a) !== null);
	for (const a of list) await a.update({ "flags.trpg.actionPoints": sessionPoints(a) });
	if (list.length) await foundry.documents.ChatMessage.create({ speaker: {}, content: `<p><i class="fas fa-star" aria-hidden="true"></i> <strong>Sessão nova:</strong> cada personagem começa com 1 ponto de ação.</p>` });
	return list.length;
}
