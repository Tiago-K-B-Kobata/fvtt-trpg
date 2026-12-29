/**
 * Alvos no chat: acerto contra a CA (número só para o mestre), teste de resistência de cada alvo contra a CD,
 * e "Aplicar dano" nos alvos marcados com RD/RE descontadas. Regras em combat-rules.js (testadas).
 */
import { attackOutcome, drainAmount, isTouchAttack, minimumDamage, opposedWinner, reduceDamage, saveEffectFromText, saveOutcome, settleOpposed } from "./combat-rules.js";
import { getMessageMode } from "./dice/message-mode.js";
import { askCoup, defenseProfile, parseFastHealing } from "./defesas.js";
import { onReorderSocket } from "./acoes.js";
import { onAllySocket } from "./aliados-mesa.js";
import { concentrationCheck, fadeOnMiss, onMagicSocket, poolLimits, usePools } from "./magia-ativa.js";
import { applyCondition, applyFeint } from "./condition-effects.js";
import { acNote, feintOn, versusBonus } from "./efeitos.js";
import { onUndoSocket, sealUndo, snapshot, undoEntry } from "./desfazer.js";
import { rideCheck } from "./montado.js";
import { CONDITIONS } from "./rules.js";
import { ailments, bleedHit, hurtWhileSick, onHazardSocket, poisonHit } from "./perigos.js";
import { hitNotes } from "./poderes.js";
import { applyDot, applyDotTick, dotSummary, onDotSocket } from "./dot.js";

const TEMPLATE = "systems/trpg/templates/chat/target-results.html";
const TYPE_PT = { slashing: "corte", piercing: "perfuração", bludgeoning: "esmagamento", fire: "fogo", cold: "frio", acid: "ácido", lightning: "eletricidade", thunder: "sônico", necrotic: "energia negativa", force: "essência", radiant: "luz", healing: "cura", temphp: "PV temporários", "": "sem tipo" };

const HELPLESS = ["indefeso", "inconsciente", "paralisado"];

/** Alvos marcados do usuário (tecla T) com ator. */
export function userTargets() {
	return [...(game.user?.targets ?? [])].filter((t) => t?.actor);
}

/** Resultado natural do d20 (o mantido, com vantagem/desvantagem). */
export function naturalD20(roll) {
	const die = roll?.dice?.[0];
	if (!die) return null;
	const kept = (die.results ?? []).filter((r) => r.active !== false && !r.discarded);
	return kept.length ? kept[0].result : die.total;
}

export async function postResults({ speaker, data, flags, whisperGM = false, source = null, mode = null }) {
	if (flags?.targetResults?.undo) await sealUndo(flags.targetResults.undo);
	// Rolagem às cegas de um jogador: o Foundry só esconde os dados, e o autor leria este cartão. Quem publica é o mestre
	if (!game.user.isGM && !whisperGM && (source ? source.blind : /^blind/.test(getMessageMode(mode ?? undefined) ?? ""))) {
		if (game.users.activeGM) game.socket.emit(GM_SOCKET, { type: "gmCard", speaker, data, flags }, { recipients: [game.users.activeGM.id] });
		else ui.notifications.warn("Rolagem às cegas sem mestre conectado: o cartão com o resultado não foi criado.");
		return null;
	}
	const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, data);
	const chatData = { speaker, content, flags: { trpg: flags } };
	// Não revela rolagem privada: copia os destinatários da mensagem original ou segue o modo da rolagem
	try {
		if (whisperGM) chatData.whisper = game.users.filter((u) => u.isGM).map((u) => u.id);
		else if (source?.whisper?.length) {
			chatData.whisper = [...source.whisper];
			chatData.blind = !!source.blind;
		} else if (!source) return createWithMode(chatData, mode);
	} catch (err) {
		console.error("TRPG | cartão de resultado", err);
		if (whisperGM || source?.whisper?.length || source?.blind) return null; // na dúvida, não publica o que era só do mestre
	}
	return foundry.documents.ChatMessage.create(chatData);
}

/** Cria a mensagem no modo da rolagem (pública, só o mestre, cega…). */
export function createWithMode(chatData, mode = null) {
	const CM = foundry.documents.ChatMessage;
	const m = getMessageMode(mode ?? undefined);
	if (typeof CM.applyMode === "function") CM.applyMode(chatData, m);
	else if (typeof CM.applyRollMode === "function") CM.applyRollMode(chatData, m);
	return CM.create(chatData);
}

export const GM_SOCKET = "system.trpg";

/** Efeito do teste no dano: o gravado na magia (conferido no livro ou escolhido na ficha) ou, sem ele, o do texto. */
export function saveEffectOf(item) {
	return item.flags?.trpg?.saveEffect || saveEffectFromText(item.system?.description?.value);
}

/**
 * Cartão só para o mestre (CA, RD/RE). O autor de um sussurro sempre o vê: se quem rolou é um jogador,
 * quem cria a mensagem é o mestre ativo. Sem mestre conectado, o cartão não é criado.
 */
async function postGmCard(card) {
	if (game.user.isGM) return postResults({ ...card, whisperGM: true });
	const gm = game.users.activeGM;
	if (gm) game.socket.emit(GM_SOCKET, { type: "gmCard", ...card }, { recipients: [gm.id] });
}

/** Pedido de um jogador recebido pelo socket: só o mestre ativo atende. */
export async function onSocket(msg, sender) {
	if (!game.users.activeGM?.isSelf) return;
	if (sender && msg) msg = { ...msg, userId: sender }; // vale quem o Foundry diz que mandou, não o que está escrito no pedido
	if (["buff", "dispel", "fade"].includes(msg?.type)) return onMagicSocket(msg);
	if (msg?.type === "reorder") return onReorderSocket(msg);
	if (msg?.type === "dot") return onDotSocket(msg);
	if (msg?.type === "chest") return (await import("./bau.js")).onChestSocket(msg);
	if (msg?.type === "hazard") return onHazardSocket(msg);
	if (msg?.type === "feint") return spendFeint(await fromUuid(msg.uuid), { uuid: msg.by });
	if (msg?.type === "actionPoint") return boostAttack(msg);
	if (msg?.type === "ally") return onAllySocket(msg);
	if (msg?.type === "summon") return (await import("./invocar.js")).onSummonSocket(msg);
	if (msg?.type === "undo") return onUndoSocket(msg);
	if (msg?.type === "missedRd") return applyMissedRd(game.messages.get(msg.messageId), msg);
	if (msg?.type === "dotTick") return !game.users.get(msg.userId)?.isGM || ![0, 0.5, 1].includes(Number(msg.mult)) ? null : applyDotTick(game.messages.get(msg.messageId), msg.mult);
	if (msg?.type !== "gmCard") return;
	return postResults({ speaker: msg.speaker, data: msg.data, flags: msg.flags, whisperGM: true });
}

const rollD20 = async () => (await new foundry.dice.Roll("1d20").evaluate()).total;

/** CA que o alvo perde para quem fintou (desprevenido: −4), se já não estiver desprevenido ou indefeso para todos. */
function feinted(target, attacker) {
	const open = [...(target.statuses ?? [])].some((id) => CONDITIONS[id]?.flatFooted || CONDITIONS[id]?.helpless);
	return !open && feintOn(target, attacker?.uuid) ? -4 : 0;
}

/** A finta vale para um ataque só. */
async function spendFeint(target, attacker) {
	const fx = feintOn(target, attacker?.uuid);
	if (!fx) return;
	if (target.isOwner) return fx.delete();
	if (game.users.activeGM) game.socket.emit(GM_SOCKET, { type: "feint", uuid: target.uuid, by: attacker.uuid }, { recipients: [game.users.activeGM.id] });
}

/** Depois do ataque: acertou/errou contra a CA de cada alvo marcado. */
export async function postAttackTargets(item, roll, threshold = 20, { cardId = null } = {}) {
	const targets = userTargets();
	if (!targets.length || !roll) return;
	const d20 = naturalD20(roll);
	const results = [];
	const touch = isTouchAttack(item);
	const rows = [];
	const vs = []; // contra o que foi: fica só no cartão do mestre (ponto de ação refaz a conta)
	for (const t of targets) {
		// CA contra o tipo de ataque (Caído: −4 corpo a corpo, +4 à distância…)
		const acs = t.actor.system.attributes?.ac ?? {};
		const melee = ["mwak", "msak"].includes(item.system?.actionType);
		const ac = (Number(melee ? acs.vsMelee ?? acs.value : acs.vsRanged ?? acs.value) || 0) + versusBonus(t.actor, item.actor, "ac") + feinted(t.actor, item.actor);
		// Ataque de toque: contra o teste de Reflexos do alvo, não contra a CA (Básico, p. 226)
		let need = ac;
		let against = ac;
		let gmVs = `contra CA ${ac}`;
		if (touch) {
			let mine = { total: roll.total, d20 };
			for (let i = 0; i < 20; i++) {
				const ref = await t.actor.rollAbilitySave("reflex", { fastForward: true, chatMessage: false });
				if (!ref) break;
				const winner = opposedWinner(mine, { total: ref.total, d20: naturalD20(ref) });
				gmVs = `contra Reflexos ${ref.total} (d20: ${naturalD20(ref)})`;
				against = ref.total;
				if (!winner) { // empate total: os dois rolam de novo (p. 79)
					const n = await rollD20();
					mine = { total: roll.total - d20 + n, d20: n };
					continue;
				}
				need = winner === "a" ? -Infinity : Infinity;
				break;
			}
		}
		const o = attackOutcome({ d20, total: roll.total, ac: need, threshold });
		// Golpe de misericórdia: crítico automático no alvo indefeso (p. 227)
		const coup = roll.options?.situations?.includes("sit-misericordia") && HELPLESS.some((c) => t.actor.statuses?.has?.(c));
		if (coup) Object.assign(o, { hit: true, crit: true, auto: null });
		const critImmune = o.crit && defenseProfile(t.actor).critImmune;
		if (critImmune) o.crit = false;
		// Anatomia Insana: 25% de ignorar o crítico
		const shrug = o.crit && !coup ? t.actor.bookEffects?.sum?.(["critIgnore"]).total ?? 0 : 0;
		if (shrug && (await new foundry.dice.Roll("1d100").evaluate()).total <= shrug) o.crit = false;
		// Camuflagem (20% / 50%): acertou, mas pode ter golpeado o vazio — vale até com 20 natural. Arma caçadora anula
		const seeking = item.flags?.trpg?.forged?.sel?.poderes?.includes("cacadora");
		const conceal = Math.max(0, ...(t.actor.bookEffects?.active?.(["conceal"]) ?? []).map((e) => t.actor.bookEffects.valueOf(e) ?? 0)); // Nublar, Deslocamento
		const chance = coup || seeking ? 0 : Math.max(Number(roll.options?.missChance) || 0, conceal);
		let blur = 0;
		if (o.hit && chance) {
			blur = (await new foundry.dice.Roll("1d100").evaluate()).total;
			if (blur <= chance) Object.assign(o, { hit: false, crit: false, auto: null, missed: true });
		}
		if (!o.hit) await fadeOnMiss(t.actor);
		await spendFeint(t.actor, item.actor);
		results.push({ tokenUuid: t.document.uuid, actorUuid: t.actor.uuid, hit: o.hit, crit: o.crit, ...(coup ? { coup: true } : {}), ...(isSoft(item, roll.options?.situations) ? { soft: true } : {}) });
		vs.push({ tokenUuid: t.document.uuid, name: t.name, img: t.document.texture?.src ?? t.actor.img, need: against, total: roll.total, d20, blur: !!o.missed });
		rows.push({
			name: t.name,
			img: t.document.texture?.src ?? t.actor.img,
			rollText: `${touch ? "Toque" : "Ataque"} ${roll.total} (d20: ${d20})`,
			gmVs,
			outcome: o.crit ? "Acertou — crítico!" : o.hit ? "Acertou" : o.missed ? "Errou pela camuflagem" : "Errou",
			outcomeIcon: o.hit ? (o.crit ? "fa-burst" : "fa-check") : "fa-xmark",
			cls: o.crit ? "is-crit" : o.hit ? "is-good" : "is-bad",
			gmNote: [critImmune ? "Imune a acerto crítico: role o dano normal." : "", touch || o.auto || coup ? "" : acNote(t.actor, item.actor, { total: roll.total, ac, hit: o.hit })].filter(Boolean).join(" "),
			extra: o.hit ? hitNotes(item, { crit: o.crit, d20 }) : "",
			note: coup ? "Golpe de misericórdia: acerto crítico automático." : blur ? `Chance de falha ${chance}%: tirou ${blur} no d100.` : o.auto === "20" ? "20 natural: sempre acerta." : o.auto === "1" ? "1 natural: sempre erra." : "",
		});
	}
	for (const r of rows) { r.note = [r.note, r.extra].filter(Boolean).join(" "); delete r.extra; }
	const speaker = foundry.documents.ChatMessage.getSpeaker({ actor: item.actor });
	const mode = roll.options?.messageMode ?? roll.options?.rollMode ?? null;
	const title = `${item.name}: ataque contra os alvos`;
	// A CA não pode ir em mensagem que o jogador recebe (nem nos dados): vai numa mensagem só para o mestre.
	// Se o mestre rolou só para ele (privada/cega), um cartão só, com a CA.
	if (game.user.isGM && gmOnlyMode(mode)) {
		return postResults({ speaker, data: { kind: "attack", icon: "fa-crosshairs", title, rows: rows.map(withVs) }, flags: { targetResults: { type: "attack", itemId: item.id, actorId: item.actor?.id, cardId, results, vs } }, mode });
	}
	const pub = rows.map(({ gmVs, gmNote, ...r }) => r);
	const msg = await postResults({ speaker, data: { kind: "attack", icon: "fa-crosshairs", title, rows: pub }, flags: { targetResults: { type: "attack", itemId: item.id, actorId: item.actor?.id, cardId, results } }, mode });
	// "Só eu": o jogador rolou só para ele, o mestre também não recebe
	if (getMessageMode(mode ?? undefined) !== "self") await postGmCard({ speaker, data: { kind: "attack", icon: "fa-user-secret", title: `${item.name}: ${touch ? "Reflexos" : "CA"} dos alvos (só o mestre)`, rows: rows.map(withVs) }, flags: { targetResults: { type: "gm-attack", itemId: item.id, of: msg?.id ?? null, vs } } });
	return msg;
}

/**
 * Ponto de ação somado num ataque já rolado (só o mestre executa: a CA está no cartão dele). Mostra quem passou a ser
 * acertado; 1 natural e golpe perdido na camuflagem continuam errando.
 */
export async function boostAttack({ attackId, bonus }) {
	const attack = game.messages.get(attackId);
	const tr = attack?.flags?.trpg?.targetResults;
	const n = Math.max(0, Math.min(12, Number(bonus) || 0)); // o maior dado é 1d12
	const vs = tr?.vs ?? game.messages.contents.find((m) => m.flags?.trpg?.targetResults?.of === attackId)?.flags.trpg.targetResults.vs;
	if (!vs || !n) return null;
	const missed = vs.filter((v) => !tr.results.find((r) => r.tokenUuid === v.tokenUuid)?.hit);
	if (!missed.length) return null;
	const rows = missed.map((v) => {
		const hit = !v.blur && v.d20 !== 1 && v.total + n >= v.need;
		return { tokenUuid: v.tokenUuid, hit, name: v.name, img: v.img, rollText: `Ataque ${v.total} + ${n} = ${v.total + n}`, outcome: hit ? "Acertou" : "Ainda errou", outcomeIcon: hit ? "fa-check" : "fa-xmark", cls: hit ? "is-good" : "is-bad", note: v.d20 === 1 ? "1 natural: sempre erra." : v.blur ? "Errou pela camuflagem." : "" };
	});
	const results = tr.results.map((r) => ({ ...r, hit: r.hit || !!rows.find((x) => x.tokenUuid === r.tokenUuid)?.hit }));
	return postResults({
		speaker: attack.speaker ?? {}, source: attack,
		data: { kind: "attack", icon: "fa-star", title: "Ponto de ação no ataque", rows: rows.map(({ tokenUuid, hit, ...r }) => r) },
		flags: { targetResults: { type: "attack", itemId: tr.itemId, actorId: tr.actorId, cardId: tr.cardId ?? null, results } },
	});
}

/** O que a manobra vencedora faz (Básico p. 226–227): condição para aplicar e o texto do resultado. */
export function maneuverEffect(id, margin = 0) {
	const push = 1.5 + 1.5 * Math.floor(Math.max(0, margin) / 5);
	return {
		agarrar: { condition: "agarrado", note: "Agarrado: −2 nos ataques, desprevenido e sem se mover. Você fica com uma mão ocupada." },
		atropelar: { condition: "caido", note: "Derruba o alvo e continua avançando." },
		derrubar: { condition: "caido", note: "O alvo cai." },
		desarmar: { note: "O item cai no lugar em que o alvo está." },
		empurrar: { note: `Empurra até ${String(push).replace(".", ",")} m; você avança junto.` },
		separar: { note: "Acertou o item: role o dano contra ele." },
		fintar: { condition: "desprevenido", rounds: 2, note: "Desprevenido só para você, no seu próximo ataque contra ele, até o fim da próxima rodada." },
	}[id] ?? {};
}

/** Manobra com alvos marcados: cada alvo rola o teste oposto (fintar: Iniciativa). O número do alvo só o mestre vê. */
export async function postManeuverTargets(actor, id, roll) {
	const targets = userTargets().filter((t) => t.actor !== actor);
	if (!targets.length || !roll) return;
	const label = CONFIG.TRPG.maneuvers?.[id] ?? id;
	const mine = { total: roll.total, d20: naturalD20(roll) };
	const rows = [];
	const results = [];
	for (const t of targets) {
		if (id !== "fintar" && t.actor.statuses?.has?.("incorporeo")) {
			rows.push({ name: t.name, img: t.document.texture?.src ?? t.actor.img, rollText: `${label} ${mine.total}`, gmVs: "", outcome: "Não funciona", outcomeIcon: "fa-xmark", cls: "is-bad", note: "Criatura sem corpo: imune a manobras." });
			continue;
		}
		// Defesa: o mesmo teste, sem o bônus que o alvo tem para FAZER esta manobra
		const m = id === "fintar" ? null : t.actor.getManeuver(id);
		const own = m ? actor.getManeuver?.(id) : null;
		// Exterminador de Monstros, Pequeno Campeão: o bônus de tamanho do outro lado não conta
		const lostMine = m?.negatesResisting ? Math.max(0, own?.size ?? 0) : 0;
		const lostTheirs = own?.negates ? Math.max(0, m.size ?? 0) : 0;
		const me = { ...mine, total: mine.total - lostMine };
		const bonus = m ? (m.resist ?? m.total - (Number(m.bonus) || 0)) - lostTheirs : Number(t.actor.system.skills?.init?.total) || 0;
		const { winner, theirs: { d20 }, again } = await settleOpposed(me, bonus, rollD20);
		const won = winner === "a";
		const effect = won ? maneuverEffect(id, (again?.[0] ?? me.total) - (d20 + bonus)) : {};
		results.push({ tokenUuid: t.document.uuid, actorUuid: t.actor.uuid, won });
		rows.push({
			name: t.name, img: t.document.texture?.src ?? t.actor.img,
			rollText: `${label} ${mine.total} (d20: ${mine.d20})`,
			gmVs: `contra ${id === "fintar" ? "Iniciativa" : "manobra"} ${d20 + bonus} (d20: ${d20})`,
			gmNote: again ? `Empate total: os dois rolaram de novo, ${again[0]} contra ${again[1]}.` : lostMine ? `O alvo anula o bônus de tamanho de quem fez: ${mine.total} − ${lostMine} = ${me.total}.` : lostTheirs ? `Quem fez anula o bônus de tamanho do alvo (−${lostTheirs}).` : "",
			outcome: won ? "Conseguiu" : "Resistiu", outcomeIcon: won ? "fa-check" : "fa-shield-halved", cls: won ? "is-good" : "is-bad",
			note: effect.note ?? "",
			...(effect.condition ? { condition: effect.condition, conditionLabel: CONDITIONS[effect.condition]?.label, rounds: effect.rounds ?? 0, actorUuid: t.actor.uuid, ...(id === "fintar" ? { feintBy: actor.uuid } : {}) } : {}),
		});
	}
	return postOpposedCards({ actor, roll, rows, title: `${label}: teste oposto`, gmTitle: `${label}: teste dos alvos (só o mestre)`, icon: "fa-hand-fist", flags: { targetResults: { type: "maneuver", maneuverId: id, results } } });
}

/** Cartões de um teste oposto: o público sem o número do alvo, o do mestre com ele. `secret`: só o do mestre. */
export async function postOpposedCards({ actor, roll, rows, title, gmTitle, icon, flags, secret = false }) {
	const speaker = foundry.documents.ChatMessage.getSpeaker({ actor });
	const mode = roll.options?.messageMode ?? roll.options?.rollMode ?? null;
	const data = { kind: "attack", icon, title };
	if (game.user.isGM && gmOnlyMode(mode)) return postResults({ speaker, data: { ...data, rows: rows.map(withVs) }, flags, mode });
	const msg = secret ? null : await postResults({ speaker, data: { ...data, rows: rows.map(({ gmVs, gmNote, ...r }) => r) }, flags, mode });
	if (getMessageMode(mode ?? undefined) !== "self") await postGmCard({ speaker, data: { ...data, icon: "fa-user-secret", title: gmTitle, rows: rows.map(({ condition, note, ...r }) => withVs(r)) }, flags: { targetResults: { type: `gm-${flags.targetResults.type}` } } });
	return msg;
}

/** Linha com a CA à mostra (cartão do mestre). */
function withVs({ gmVs, gmNote, ...r }) {
	return { ...r, vsText: gmVs, detail: gmNote };
}

/** Modo de mensagem que só o mestre vê (privada para o mestre, cega ou "só eu"). */
function gmOnlyMode(mode) {
	const m = getMessageMode(mode ?? undefined);
	return m === "gm" || m === "blind" || m === "self";
}

/** Botão "Teste de Resistência" com alvos marcados: rola o teste de cada um contra a CD da magia/habilidade. */
export async function postSaveTargets(item, ability, { event = null, cardId = null } = {}) {
	const targets = userTargets();
	if (!targets.length) return false;
	// Um alvo: abre a janela (condicionais situacionais); vários: rola direto (Shift também rola direto)
	const quick = targets.length > 1 || !!event?.shiftKey;
	const effect = saveEffectOf(item);
	const dc = Number(item.system.save?.dc) || 0;
	const label = CONFIG.TRPG.saves?.[ability] ?? ability;
	const results = [];
	const rows = [];
	const gmRows = [];
	let saveMode = null;
	for (const t of targets) {
		// A janela mostra os bônus: o jogador não abre a de um NPC
		const npc = !t.actor.hasPlayerOwner;
		const fastForward = quick || (npc && !t.actor.isOwner);
		// Resistência a magia: bônus só contra magias (p. 277)
		const rm = item.isSpellLike ? Number(t.actor.magicResistance) || 0 : 0;
		const roll = await t.actor.rollAbilitySave(ability, { fastForward, chatMessage: false, against: item.isSpellLike ? ["magia", ...(item.system.school === "enc" ? ["encantamento"] : [])] : [], ...(rm ? { parts: [String(rm)] } : {}) });
		if (!roll) continue;
		saveMode ??= roll.options?.messageMode ?? roll.options?.rollMode ?? null;
		const d20 = naturalD20(roll);
		// Domínio do Bem, do Mal…: CD maior contra a tendência deste alvo
		const mine = dc + versusBonus(item.actor, t.actor, item.system.spellList ? `dc.list.${item.system.spellList}` : "");
		const o = saveOutcome({ d20, total: roll.total, dc: mine });
		// NPC: o que ele rolou é segredo do mestre (nem nos dados da mensagem); os outros veem só se passou
		const secret = npc && !(game.user.isGM && gmOnlyMode(saveMode));
		results.push({ tokenUuid: t.document.uuid, actorUuid: t.actor.uuid, success: o.success, ...(secret ? {} : { total: roll.total, dc: mine, d20, label }) });
		const row = {
			name: t.name,
			img: t.document.texture?.src ?? t.actor.img,
			rollText: `${label} ${roll.total} (${roll.formula}; d20: ${d20})`,
			vsText: `contra CD ${mine}`,
			outcome: o.success ? "Passou" : "Falhou",
			outcomeIcon: o.success ? "fa-shield-halved" : "fa-xmark",
			cls: o.success ? "is-good" : "is-bad",
			note: o.auto === "20" ? "20 natural: sempre passa." : o.auto === "1" ? "1 natural: sempre falha." : "",
		};
		rows.push(secret ? { ...row, rollText: label, vsText: "", note: "" } : row);
		if (secret) gmRows.push(row);
	}
	if (!rows.length) return true;
	const speaker = foundry.documents.ChatMessage.getSpeaker({ actor: item.actor });
	await postResults({
		speaker,
		data: { kind: "save", icon: "fa-shield-halved", title: `${item.name}: teste de ${label}`, subtitle: `CD ${dc}`, rows },
		flags: { targetResults: { type: "save", itemId: item.id, actorId: item.actor?.id, cardId, effect, results } },
		mode: saveMode,
	});
	if (gmRows.length && getMessageMode(saveMode ?? undefined) !== "self") await postGmCard({ speaker, data: { kind: "save", icon: "fa-user-secret", title: `${item.name}: resistência dos alvos (só o mestre)`, rows: gmRows }, flags: { targetResults: { type: "gm-save" } } });
	return true;
}

/** Teste de resistência deste alvo para ESTE cartão de magia (não vale o de outra conjuração). */
export function lastSaveFor(itemId, actorUuid, cardId, tokenUuid = null) {
	if (!cardId) return null;
	for (const m of [...game.messages.contents].reverse()) {
		const tr = m.flags?.trpg?.targetResults;
		if (tr?.type !== "save" || tr.itemId !== itemId || tr.cardId !== cardId) continue;
		const r = tr.results?.find((x) => (tokenUuid && x.tokenUuid ? x.tokenUuid === tokenUuid : x.actorUuid === actorUuid));
		if (r) return { ...r, effect: tr.effect ?? "" };
	}
	return null;
}

/** Resultados do último ataque com este item, até o momento do dano. */
/** Cópias do mesmo monstro têm itens com o mesmo código: só vale o ataque do mesmo token (ou, sem token, da mesma ficha). */
const sameAttacker = (a, b) => (a?.token && b?.token ? a.token === b.token : !a?.actor || !b?.actor || a.actor === b.actor);
function lastAttack(itemId, when = Infinity, by = null, cardId = null) {
	if (!itemId) return [];
	const last = [...game.messages.contents].reverse().find((m) => !(m.timestamp > when) && m.flags?.trpg?.targetResults?.type === "attack" && m.flags.trpg.targetResults.itemId === itemId && (!cardId || !m.flags.trpg.targetResults.cardId || m.flags.trpg.targetResults.cardId === cardId) && sameAttacker(by, m.speaker)); // dano do cartão A só olha o ataque do cartão A
	return last?.flags.trpg.targetResults.results ?? [];
}
/** O último ataque com este item contra este alvo foi golpe de misericórdia? */
const lastWasCoup = (itemId, tokenUuid, when, by, cardId) => Boolean(lastAttack(itemId, when, by, cardId).find((r) => r.tokenUuid === tokenUuid)?.coup);

/** Ataque não letal (p. 227): desarmado sem o talento já é; marcar a caixa inverte. */
export function isSoft(item, situations = []) {
	const bare = item?.type === "weapon" && /desarmad/i.test(item.name) && !item.actor?.items?.some?.((i) => i.type === "feat" && /^ataque desarmado aprimorado/i.test(i.name));
	return bare !== situations.includes("sit-naoletal");
}
/** Dano não letal derruba, mas não mata: para um ponto antes da morte. Construto e morto-vivo caem com 0 PV de qualquer jeito. */
export function softDamage(final, { value = 0, temp = 0, deathAt = 0 } = {}) {
	return deathAt < 0 ? Math.min(final, Math.max(0, value + temp - deathAt - 1)) : final;
}

/**
 * "Aplicar dano" do chat: alvos marcados (ou, sem alvo, os selecionados). Desconta RD/RE por parte do dano;
 * metade para quem passou no teste deste item. Cura (multiplicador negativo) não sofre redução.
 * `collect: { rows, gmRows, undo }` recebe o resultado em vez de publicar o cartão (armadilhas).
 */
export async function applyDamageMessage(message, multiplier = 1, { tokens: only = null, collect = null, many = false } = {}) {
	const roll = message.rolls?.[0];
	if (!roll) return;
	const marked = userTargets();
	const tokens = only ?? (marked.length ? marked : canvas.tokens.controlled.filter((t) => t.actor));
	if (!tokens.length) return ui.notifications.warn("Marque um alvo (T) ou selecione um token.");
	// Visíveis e escondidos juntos: um cartão para cada grupo, e o dos escondidos fica com o mestre
	const veiled = tokens.filter((t) => t.document?.hidden);
	if (!collect && veiled.length && veiled.length < tokens.length) {
		const shown = await applyDamageMessage(message, multiplier, { tokens: tokens.filter((t) => !t.document?.hidden), many: true });
		await applyDamageMessage(message, multiplier, { tokens: veiled, many: true });
		return shown;
	}
	const f = message.flags?.trpg ?? {};
	// Só a mensagem de dano tem dano: no cartão de ataque/teste o total não é dano
	if (f.roll?.type && f.roll.type !== "damage") {
		ui.notifications.warn("Use “Aplicar dano” na mensagem de dano, não na de ataque ou teste.");
		return;
	}
	const attack = f.attackInfo ?? {};
	const parts = minimumDamage(f.damageParts?.length ? f.damageParts : [{ type: "", total: roll.total }], attack.fromWeapon);
	const itemId = f.roll?.itemId;
	const cardId = f.cardId ?? null;
	const rows = [];
	const gmRows = [];
	const skipped = [];
	const dotTargets = [];
	const coups = [];
	const seenActors = new Set();
	const undo = [];
	const riders = [];
	const hits = [];
	let drained = 0;
	const struck = multiplier > 0 ? lastAttack(itemId, message.timestamp, message.speaker, cardId) : [];
	for (const t of tokens) {
		const a = t.actor;
		const aim = struck.find((r) => r.tokenUuid === t.document?.uuid);
		// Vários marcados: quem o ataque errou não leva o dano de quem foi acertado. Marcado sozinho, vale a decisão de quem clicou
		if (aim?.hit === false && (many || tokens.length > 1)) {
			rows.push({ name: t.name, img: t.document.texture?.src ?? a.img, rollText: "O ataque errou", outcome: "Sem dano", outcomeIcon: "fa-shield-halved", cls: "is-good", note: "Para aplicar assim mesmo, marque só este alvo." });
			continue;
		}
		// Tokens vinculados à mesma ficha: o dano vai uma vez só (tokens desvinculados têm atores próprios)
		if (seenActors.has(a.uuid)) continue;
		seenActors.add(a.uuid);
		if (!a.isOwner) {
			skipped.push(t.name);
			continue;
		}
		const body = defenseProfile(a);
		const before = snapshot(a);
		const changed = () => { const e = undoEntry(a, before); if (e) undo.push(e); };
		// Energia positiva fere morto-vivo (Curar Ferimentos, Canalizar Energia): a cura vira dano
		const harms = multiplier < 0 && body.undead && parts.some((p) => p.type === "healing");
		if (harms) {
			const n = Math.floor(parts.filter((p) => p.type === "healing").reduce((s, p) => s + p.total, 0) * -multiplier);
			await a.applyDamage(n, 1);
			changed();
			rows.push({ name: t.name, img: t.document.texture?.src ?? a.img, rollText: `Cura ${roll.total}`, outcome: `−${n} PV`, outcomeIcon: "fa-heart-crack", cls: "is-bad", note: "Morto-vivo: energia positiva causa dano." });
			continue;
		}
		if (multiplier < 0) {
			// PV temporários não curam: valem os maiores (não somam com os que já tem)
			const temp = Math.floor(parts.filter((p) => p.type === "temphp").reduce((s, p) => s + p.total, 0) * -multiplier);
			const heal = Math.floor(roll.total * -multiplier) - temp;
			if (temp > 0) await a.applyTempHP(temp);
			if (heal > 0) await a.applyDamage(heal, -1);
			changed();
			const gain = [heal > 0 ? `+${heal} PV` : "", temp > 0 ? `${temp} PV temporários` : ""].filter(Boolean).join(" e ");
			rows.push({ name: t.name, img: t.document.texture?.src ?? a.img, rollText: `${heal > 0 ? "Cura" : "PV temporários"} ${roll.total}`, outcome: gain || "+0 PV", outcomeIcon: "fa-heart", cls: "is-good" });
			continue;
		}
		let mult = multiplier;
		let note = "";
		const save = itemId ? lastSaveFor(itemId, a.uuid, cardId, t.document?.uuid) : null;
		if (save?.success && mult === 1) {
			if (save.effect === "negates") {
				mult = 0;
				note = "Passou no teste: a magia anula o dano.";
			} else if (save.effect === "full") {
				note = "Passou no teste: evita os outros efeitos, não o dano.";
			} else {
				mult = 0.5;
				note = save.effect === "half" ? "Passou no teste: metade do dano." : "Passou no teste: metade do dano (confira se a magia anula).";
			}
		}
		// Dano por turno (Flecha Ácida, Erupção de Aleph…): prende em quem sofreu este dano
		if (f.dot && f.dot.who !== "area" && mult > 0) {
			const passed = save?.success || multiplier < 1;
			if (!f.dot.onFail) dotTargets.push(t);
			else if (!passed && save) dotTargets.push(t);
			else if (!save && multiplier >= 1) note = `Se falhou no teste: ${dotSummary(f.dot)} (role o teste pelo cartão da magia antes de aplicar).`;
		}
		const d100 = body.incorporeal ? (await new foundry.dice.Roll("1d100").evaluate()).total : 100;
		const r = reduceDamage({ parts, multiplier: mult, ...body, pools: poolLimits(a), d100, rd: a.getDamageReduction?.() ?? a.getFlag("trpg", "rd") ?? "", re: a.getEnergyResistance?.() ?? a.getFlag("trpg", "re") ?? "", attack });
		if (aim?.soft) {
			const { value, temp, deathAt } = a.system.attributes.hp;
			const kept = softDamage(r.final, { value: Number(value) || 0, temp: Number(temp) || 0, deathAt: Number(deathAt) || 0 });
			note = [note, kept < r.final ? "Dano não letal: derruba, mas não mata." : "Dano não letal."].filter(Boolean).join(" ");
			r.final = kept;
		}
		if (r.final || !r.heal) await a.applyDamage(r.final, 1, { nonlethal: Boolean(aim?.soft) });
		if (r.heal) await a.applyDamage(r.heal, -1);
		// Dano que a cura acelerada dele não recupera (5/ácido ou fogo)
		const except = parseFastHealing(a.getFastHealing?.())?.except ?? [];
		const lasting = r.final && except.length ? Math.min(r.final, Math.floor(parts.filter((p) => except.includes(p.type)).reduce((s, p) => s + Math.max(0, p.total * mult - (Number(r.immune[p.type]) || 0) - (Number(r.re[p.type]) || 0)), 0))) : 0;
		if (lasting > 0) await a.setFlag("trpg", "noFastHeal", (Number(a.getFlag("trpg", "noFastHeal")) || 0) + lasting);
		undo.push(...await usePools(a, r));
		changed();
		if (r.final) await concentrationCheck(a, r.final);
		drained += drainAmount({ kind: attack.drain, dealt: r.final, had: Math.max(0, before.value) + before.temp, living: !body.undead && a.system.details?.type?.value !== "construto" });
		if (r.final) riders.push([a, r.final]);
		if (mult > 0) hits.push({ token: t, dealt: r.final });
		if (r.final && lastWasCoup(itemId, t.document?.uuid, message.timestamp, message.speaker, cardId)) coups.push([a, r.final]);
		const partsTxt = parts.map((p) => `${Math.floor(p.total * mult)} ${TYPE_PT[p.type] ?? p.type}`).join(" + ");
		const typed = (o, sign, label) => Object.entries(o).map(([k, v]) => `${sign}${v} ${label} ${TYPE_PT[k] ?? (k === "physical" ? "físico" : k)}`);
		const red = [r.ghost, ...typed(r.immune, "−", "imune a"), ...typed(r.vulnerable, "+", "vulnerável a"), r.rd ? `−${r.rd} RD` : "", ...Object.entries(r.re).map(([k, v]) => `−${v} RE ${TYPE_PT[k] ?? k}`)].filter(Boolean).join(" ");
		if (f.partsUnaligned) note = `${note ? `${note} ` : ""}Dano não separado por tipo: confira RD/RE.`;
		const row = {
			name: t.name,
			img: t.document.texture?.src ?? a.img,
			rollText: `Dano ${r.base}${mult !== 1 ? ` (×${mult})` : ""}: ${partsTxt}`,
			outcome: r.heal ? `+${r.heal} PV${r.final ? ` e −${r.final} PV` : ""}` : r.final === r.base ? `−${r.final} PV` : r.final === 0 ? "Sem efeito" : r.final > r.base ? `−${r.final} PV (aumentado)` : `−${r.final} PV (reduzido)`,
			outcomeIcon: "fa-heart-crack",
			cls: r.final ? "is-bad" : "is-good",
			note: r.heal ? `${note ? `${note} ` : ""}Morto-vivo: energia negativa cura.` : note,
		};
		rows.push(row);
		if (red || r.unknown.length) {
			gmRows.push({
				...row,
				actorUuid: a.uuid,
				detail: red ? `${red} = ${r.final}` : "",
				note: r.unknown.length ? `RD com exceção que o sistema não verifica (${r.unknown.join(", ")}): aplicada. Se o ataque furou a RD, aplique o que ela absorveu.` : note,
				applyRd: r.unknown.length && r.rd ? r.rd : 0,
			});
		}
	}
	if (skipped.length) ui.notifications.warn(`Sem permissão para alterar: ${skipped.join(", ")} (o mestre aplica).`);
	if (!rows.length) return;
	// Dreno (Toque Vampírico): o que o alvo perdeu vai para quem atacou
	const drainer = drained > 0 ? message.speakerActor : null;
	if (drainer?.isOwner) {
		const before = snapshot(drainer);
		if (attack.drain === "temp") await drainer.applyTempHP(drained);
		else await drainer.applyDamage(drained, -1);
		const e = undoEntry(drainer, before);
		if (e) undo.push(e);
		rows.push({ name: drainer.name, img: drainer.img, rollText: "Dreno: o que o alvo perdeu", outcome: attack.drain === "temp" ? `${drained} PV temporários` : `+${drained} PV`, outcomeIcon: "fa-heart", cls: "is-good" });
	}
	// Prende o dano por turno antes do cartão: "Desfazer" tira junto
	const dotRows = dotTargets.length ? await applyDot(dotTargets, f.dot) : [];
	undo.push(...dotRows.filter((r) => r.effectUuid).map((r) => ({ uuid: r.effectUuid, remove: true })));
	if (collect) {
		collect.rows.push(...rows); collect.gmRows.push(...gmRows); collect.undo.push(...undo);
		for (const [a, n] of riders) { await rideCheck(a, n); if (ailments(a).length) await hurtWhileSick(a); }
		return null;
	}
	const msg = await postResults({
		speaker: message.speaker,
		data: { kind: "damage", icon: "fa-heart-crack", title: multiplier < 0 ? "Cura aplicada" : "Dano aplicado", rows, undo: undo.length > 0 },
		flags: { targetResults: { type: "damage", itemId, undo } },
		whisperGM: tokens.length > 0 && tokens.every((t) => t.document?.hidden), // alvo escondido não aparece no chat
		source: message,
	});
	if (dotRows.length) {
		await postResults({ speaker: message.speaker, data: { kind: "damage", icon: "fa-hourglass-half", title: `${f.dot.name}: por turno`, rows: dotRows }, flags: { targetResults: { type: "dot", itemId } }, whisperGM: tokens.every((t) => t.document?.hidden), source: message });
	}
	for (const [a, n] of coups) await askCoup(a, n);
	for (const [a, n] of riders) { await rideCheck(a, n); if (ailments(a).length) await hurtWhileSick(a); }
	await poisonHit(hits, attack);
	if (f.bleed) await bleedHit(hits, f.itemName);
	if (gmRows.length) {
		await postGmCard({
			speaker: message.speaker,
			data: { kind: "damage", icon: "fa-user-secret", title: "Defesas dos alvos (só o mestre)", rows: gmRows },
			flags: { targetResults: { type: "gm-damage", itemId } },
		});
	}
	return msg;
}

/** A exceção furou a RD: o alvo leva o que ela tinha absorvido, uma vez. Só o mestre ativo grava (dois mestres podem clicar juntos). */
export async function applyMissedRd(message, { key, uuid, amount }) {
	if (!game.user.isGM || !message || !(amount > 0) || message.flags?.trpg?.rdApplied?.[key]) return;
	const gm = game.users.activeGM;
	if (gm && !gm.isSelf) return void game.socket.emit(GM_SOCKET, { type: "missedRd", messageId: message.id, key, uuid, amount }, { recipients: [gm.id] });
	const busy = (message._rdBusy ??= new Set());
	if (busy.has(key)) return;
	busy.add(key);
	try {
		const actor = await fromUuid(uuid);
		if (!actor) return;
		await message.setFlag("trpg", `rdApplied.${key}`, true);
		await actor.applyDamage(amount, 1);
	} finally { busy.delete(key); }
}

/** No chat: "Aplicar a RD" (a exceção furou a RD) uma vez só por linha; só o mestre usa. */
export function bindTargetResults(html, message) {
	if (!html?.querySelector?.(".trpg-target-results")) return;
	if (!game.user.isGM) for (const el of html.querySelectorAll(".trpg-gm-only")) el.remove();
	// "Aplicar Caído": quem manda no alvo (mestre ou dono) liga a condição
	for (const btn of html.querySelectorAll("[data-trpg-condition]")) {
		btn.addEventListener("click", async (ev) => {
			ev.preventDefault();
			const actor = await fromUuid(btn.dataset.actorUuid);
			if (!actor?.isOwner) return ui.notifications.warn("Só o mestre ou o dono do alvo aplica.");
			if (btn.dataset.feintBy) await applyFeint(actor, await fromUuid(btn.dataset.feintBy), Number(btn.dataset.rounds) || 2);
			else if (!actor.statuses?.has(btn.dataset.trpgCondition)) await applyCondition(actor, btn.dataset.trpgCondition, Number(btn.dataset.rounds) || 0);
			btn.disabled = true;
		});
	}
	const done = message?.flags?.trpg?.rdApplied ?? {};
	html.querySelectorAll(".trpg-tr-row").forEach((li, i) => {
		const btn = li.querySelector("[data-trpg-apply-rd]");
		if (!btn) return;
		const amount = Number(btn.dataset.trpgApplyRd) || 0;
		const key = `row${i}`;
		if (done[key]) {
			btn.disabled = true;
			btn.textContent = `RD aplicada (−${amount} PV)`;
			return;
		}
		btn.addEventListener("click", async (ev) => {
			ev.preventDefault();
			if (btn.disabled) return;
			btn.disabled = true;
			await applyMissedRd(message, { key, uuid: btn.dataset.actorUuid, amount });
		});
	});
}
