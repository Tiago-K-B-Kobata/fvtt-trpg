/**
 * Dano (ou cura) contínuo de magias e habilidades: flags.trpg.dot do item →
 *   { formula, type, turns, who:"alvo"|"conjurador"|"area", onFail, attr, note }
 * "alvo"/"conjurador": efeito ativo preso no alvo, que rola no início do turno do alvo ou de quem lançou.
 * "area": a região marcada no mapa guarda o dano; sofre quem começa o turno dentro dela.
 * O mestre ativo rola e publica; aplicar é um clique (ou automático, no ajuste do sistema).
 */
import { isNewTurn } from "./combat-rules.js";
import { parseAbilityDamage } from "./dano-habilidade.js";
import { hurtCard } from "./perigos.js";
import { metaFormula, multiplyTurns } from "./metamagia.js";
import { formulaBonusesTyped, hasDice } from "./rules.js";
import { applyDamageMessage, GM_SOCKET, postResults, userTargets } from "./target-results.js";

const HEAL = ["healing", "temphp"];
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

/**
 * Dano contínuo pronto para usar. Regra da mesa: no dano que corre sozinho o ½ nível entra uma vez por magia, na
 * primeira rolagem (halfLevel vem 0 se ele já entrou no dano da hora). A lista é por turno; a última se repete.
 * @param {object} dot   flags.trpg.dot do item
 * @param {{name?:string, img?:string, itemUuid?:string, casterUuid?:string, halfLevel?:number, rollData?:object, save?:object}} src
 */
export function dotData(dot, { name = "", img = "", itemUuid = null, casterUuid = null, halfLevel = 0, rollData = null, save = null, meta = {}, magic = false } = {}) {
	const raw = String(dot?.formula ?? "").split(";").map((f) => f.trim()).filter(Boolean);
	if (!raw.length) return null;
	const heal = HEAL.includes(dot.type);
	if (raw.length === 1) raw.push(raw[0]);
	const all = raw.map((f, i) => {
		const r = rollData && f.includes("@") ? foundry.dice.Roll.replaceFormulaData(f, rollData, { missing: "0" }) : f;
		return metaFormula(i === 0 && halfLevel > 0 && !heal && !dot.attr && hasDice(r) && !formulaBonusesTyped(f).halfLevel ? `${r} + ${halfLevel}` : r, meta);
	});
	const formulas = all.length === 2 && all[0] === all[1] ? [all[0]] : all;
	return {
		formulas, name, img, itemUuid, casterUuid, heal, save, magic,
		type: dot.type ?? "", turns: multiplyTurns(dot.turns, meta.duration), who: dot.who || "alvo",
		onFail: !!dot.onFail, attr: dot.attr ?? "", note: dot.note ?? "",
	};
}

/** Texto curto: "2d4 + 3 por 2 turnos". */
export function dotSummary(d) {
	const uniq = [...new Set(d.formulas)];
	const f = uniq.length === 2 && d.formulas.length === 2 ? `${uniq[0]} na primeira vez, depois ${uniq[1]}` : uniq.join(" / ");
	return `${f}${d.attr ? ` de ${d.attr}` : ""} por turno${d.turns ? ` (${d.turns} turno${d.turns === "1" ? "" : "s"})` : ", até retirar"}`;
}

/** Campos da ficha do item: segundo dano, dano por turno, continua ativa e efeito do teste. */
export function lastingContext(item, tflags = item.flags?.trpg ?? {}) {
	const d = item.dotData ?? null;
	return {
		altLabel: tflags.altLabel ?? "", dot: { who: "alvo", ...tflags.dot }, active: tflags.active ?? {}, saveEffect: tflags.saveEffect ?? "", drain: tflags.drain ?? "",
		dotSummary: d ? dotSummary(d) : "",
		drainChoices: { "": "Não", hp: "Recupera PV", temp: "Ganha PV temporários" },
		whoChoices: { alvo: "No início do turno do alvo", conjurador: "No início do turno de quem lançou", area: "Em quem começa o turno dentro da área" },
		saveChoices: { "": "Pelo texto da descrição", half: "Sofre metade do dano", negates: "Não sofre dano", full: "Sofre o dano inteiro (evita outro efeito)" },
	};
}

/** Número de turnos; em dado ("1d4", "(1d4) * 2") é sorteado agora. */
async function rollTurns(turns) {
	return Math.max(1, hasDice(turns) ? (await new foundry.dice.Roll(turns).evaluate()).total : parseInt(turns) || 1);
}

/**
 * Prende o dano contínuo nos alvos (um efeito por aplicação: duas flechas são dois efeitos).
 * @returns {Promise<object[]>} linhas para o cartão
 */
export async function applyDot(tokens, dot) {
	if (!dot?.formulas?.length || dot.who === "area") return [];
	const rows = [];
	for (const t of tokens) {
		// Duração em dado ("1d4 rodadas") é sorteada para cada alvo
		const left = dot.turns ? await rollTurns(dot.turns) : null;
		const always = globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS;
		const made = await t.actor.createEmbeddedDocuments("ActiveEffect", [{
			name: `${dot.name}: ${dot.heal ? "cura" : "dano"} por turno`,
			img: dot.img || "icons/svg/degen.svg",
			description: `<p>${esc(dotSummary({ ...dot, turns: left === null ? "" : String(left) }))}.${dot.note ? ` ${esc(dot.note)}` : ""}</p>`,
			...(always === undefined ? {} : { showIcon: always }),
			flags: { trpg: { dot: { ...dot, left, tick: 0 } } },
		}]);
		rows.push({
			name: t.name, img: t.document?.texture?.src ?? t.actor.img, rollText: [...new Set(dot.formulas)].join(" / "),
			outcome: left === null ? "até retirar" : `${left} turno${left > 1 ? "s" : ""}`, outcomeIcon: "fa-hourglass-half", cls: dot.heal ? "is-good" : "is-bad", note: dot.note, effectUuid: made?.[0]?.uuid ?? null,
		});
	}
	return rows;
}

/** Botão "Por turno" do cartão: prende nos alvos marcados (o jogador pede ao mestre se não controla o alvo). */
export async function requestDot(item) {
	const dot = item.dotData;
	const targets = userTargets();
	if (!dot || dot.who === "area") return;
	if (!targets.length) return ui.notifications.warn("Marque o alvo (T) para prender o efeito.");
	if (targets.every((t) => t.actor.isOwner)) return applyAndPost(targets, dot);
	const gm = game.users.activeGM;
	if (!gm) return ui.notifications.warn("É preciso um mestre conectado para aplicar neste alvo.");
	game.socket.emit(GM_SOCKET, { type: "dot", tokens: targets.map((t) => t.document.uuid), dot }, { recipients: [gm.id] });
}

export async function applyAndPost(tokens, dot) {
	const rows = await applyDot(tokens, dot);
	if (rows.length) await postResults({ speaker: {}, data: { kind: "damage", icon: "fa-hourglass-half", title: `${dot.name}: por turno`, rows }, flags: { targetResults: { type: "dot" } } });
}

/** Pedido do jogador recebido pelo mestre ativo. */
export async function onDotSocket(msg) {
	const docs = (await Promise.all((msg.tokens ?? []).map((u) => fromUuid(u)))).filter((d) => d?.actor);
	return applyAndPost(docs.map(asToken), msg.dot);
}

const asToken = (doc) => doc.object ?? { name: doc.name, actor: doc.actor, document: doc };

/* -------------------------------------------- */

const lastTick = new Map(); // combate → último turno contado (voltar e repetir o turno não causa dano de novo)

/** Hook updateCombat: rola o que acontece no início do turno de quem age agora. */
export async function tickDots(combat, changed, options = {}) {
	if (!game.users.activeGM?.isSelf || !isNewTurn(lastTick, combat, changed, options)) return;
	const now = combat.combatant;
	if (!now?.actor) return;

	const others = [...combat.combatants].filter((c) => c.actor);
	const casters = new Set(others.map((c) => c.actor.uuid));
	const seen = new Set();
	// Alvo que está na cena mas fora do combate: conta no turno de quem lançou
	const outside = [...(combat.scene?.tokens ?? [])].filter((t) => t.actor && !casters.has(t.actor.uuid)).map((t) => ({ actor: t.actor, token: t }));
	for (const cb of [...others, ...outside]) {
		if (seen.has(cb.actor.uuid)) continue;
		seen.add(cb.actor.uuid);
		for (const fx of [...cb.actor.effects]) {
			const d = fx.flags?.trpg?.dot;
			if (!d || fx.disabled) continue;
			// Conjurador fora do combate: conta no turno do próprio alvo
			const byCaster = d.who === "conjurador" || !casters.has(cb.actor.uuid);
			const owner = byCaster && casters.has(d.casterUuid) ? d.casterUuid : cb.actor.uuid;
			if (owner === now.actor.uuid) await tickEffect(fx, d, cb);
		}
	}
	for (const region of combat.scene?.regions ?? canvas.scene?.regions ?? []) await tickRegion(region, combat, now);
}

async function tickEffect(fx, d, cb) {
	const n = Number(d.tick) || 0;
	const left = d.left === null || d.left === undefined ? null : Number(d.left) - 1;
	await postTick(d, d.formulas[Math.min(n, d.formulas.length - 1)], cb, left === null ? "até retirar" : left > 0 ? `resta${left > 1 ? "m" : ""} ${left}` : "último turno");
	if (left !== null && left <= 0) return fx.delete();
	return fx.update({ "flags.trpg.dot.tick": n + 1, "flags.trpg.dot.left": left });
}

async function tickRegion(region, combat, now) {
	const f = region.flags?.trpg;
	const d = f?.dot;
	if (!d || !now.token) return;
	let start = f.start;
	if (start?.combat !== combat.id) {
		start = { combat: combat.id, round: combat.round, turn: combat.turn, turns: d.turns ? await rollTurns(d.turns) : null };
		await region.update({ "flags.trpg.start": start });
	}
	const elapsed = combat.round - start.round - (combat.turn < start.turn ? 1 : 0);
	if (start.turns && elapsed >= start.turns) return; // a magia acabou (a área pode ser apagada)
	if (!region.tokens?.has(now.token)) return;
	const n = f.start?.combat === combat.id ? Number(f.ticks) || 0 : 0;
	await postTick(d, d.formulas[Math.min(n, d.formulas.length - 1)], now, "dentro da área");
	await region.update({ "flags.trpg.ticks": n + 1 });
}

async function postTick(d, formula, cb, when) {
	const roll = await new foundry.dice.Roll(formula).evaluate();
	const name = cb.token?.name ?? cb.name ?? cb.actor.name;
	const save = d.save ? ` ${esc(d.save.label)} CD ${d.save.dc}${{ half: " reduz à metade", negates: " anula" }[d.save.effect] ?? ""}.` : "";
	const message = await roll.toMessage({
		speaker: foundry.documents.ChatMessage.getSpeaker({ token: cb.token, actor: cb.actor }),
		flavor: `<strong>${esc(d.name)}</strong> em <strong>${esc(name)}</strong>${d.attr ? ` (${esc(d.attr)})` : ""} — ${when}.${save}${d.note ? `<br><em>${esc(d.note)}</em>` : ""}`,
		flags: {
			trpg: {
				roll: { type: d.attr ? "other" : "damage" },
				damageParts: [{ type: d.type, total: roll.total }],
				attackInfo: { magic: Boolean(d.magic) }, // incorpóreo e RD/mágica
				dotTick: { name: d.name, tokenUuid: cb.token?.uuid ?? null, actorUuid: cb.actor.uuid, heal: d.heal, attr: d.attr, save: d.save?.effect ?? "" },
			},
		},
	});
	if (!d.save && game.settings.get("trpg", "dotAutoApply")) await applyDotTick(message);
}

/** Aplica o dano do turno no alvo, uma vez só. mult 0.5 = passou no teste (metade); 0 = passou (anula). */
export async function applyDotTick(message, mult = 1) {
	const t = message?.flags?.trpg?.dotTick;
	if (!t || message.flags.trpg.dotDone || message._trpgDotBusy || !game.user.isGM) return;
	// Um mestre só grava (o ativo): dois cliques em computadores diferentes não aplicam duas vezes
	const gm = game.users.activeGM;
	if (gm && !gm.isSelf) return void game.socket.emit(GM_SOCKET, { type: "dotTick", messageId: message.id, mult, userId: game.user.id }, { recipients: [gm.id] });
	message._trpgDotBusy = true; // clique duplo antes de gravar
	try {
		const doc = (t.tokenUuid && (await fromUuid(t.tokenUuid))) || null;
		const actor = doc?.actor ?? (await fromUuid(t.actorUuid));
		if (!actor) return ui.notifications.warn("O alvo não está mais na cena.");
		const lost = Math.floor((message.rolls?.[0]?.total ?? 0) * mult);
		const hurt = t.attr ? parseAbilityDamage(`${lost} ${t.attr}`) : null;
		if (mult > 0 && hurt && lost > 0) await hurtCard(doc ? asToken(doc) : { name: actor.name, actor, document: { uuid: actor.uuid } }, `${message.flags.trpg.dotTick.name || "Dano por turno"}`, hurt);
		else if (mult > 0 && !hurt) await applyDamageMessage(message, t.heal ? -1 : mult, { tokens: [doc ? asToken(doc) : { name: actor.name, actor, document: { uuid: actor.uuid } }] });
		await message.setFlag("trpg", "dotDone", mult > 0 ? "sim" : "nao");
	} finally {
		message._trpgDotBusy = false;
	}
}

/** Botões na mensagem do turno (só para o mestre). */
export function bindDotTick(html, message) {
	const f = message?.flags?.trpg;
	if (!f?.dotTick || !game.user.isGM) return;
	const box = document.createElement("div");
	box.className = "trpg-dot-actions";
	const total = f.damageParts?.[0]?.total ?? 0;
	const add = (label, icon, mult) => {
		const b = document.createElement("button");
		b.type = "button";
		b.innerHTML = `<i class="fas ${icon}" aria-hidden="true"></i> ${label}`;
		b.disabled = !!f.dotDone;
		b.addEventListener("click", () => { for (const x of box.children) x.disabled = true; void applyDotTick(message, mult); });
		box.append(b);
	};
	if (f.dotDone) add(f.dotDone === "sim" ? "Aplicado" : "Passou no teste: sem dano", "fa-check", 0);
	else {
		add(f.dotTick.heal ? `Curar ${total}` : f.dotTick.attr ? `Aplicar −${total} ${f.dotTick.attr}` : `Aplicar ${total} de dano`, f.dotTick.heal ? "fa-heart" : "fa-heart-crack", 1);
		if (f.dotTick.save === "half") add("Passou: metade", "fa-shield-halved", 0.5);
		if (f.dotTick.save === "negates") add("Passou: sem dano", "fa-shield-halved", 0);
	}
	(html.querySelector(".message-content") ?? html).append(box);
}
