/**
 * Alvos no chat: acerto contra a CA (número só para o mestre), teste de resistência de cada alvo contra a CD,
 * e "Aplicar dano" nos alvos marcados com RD/RE descontadas. Regras em combat-rules.js (testadas).
 */
import { attackOutcome, reduceDamage, saveEffectFromText, saveOutcome } from "./combat-rules.js";
import { getMessageMode } from "./dice/message-mode.js";

const TEMPLATE = "systems/trpg/templates/chat/target-results.html";
const TYPE_PT = { slashing: "corte", piercing: "perfuração", bludgeoning: "esmagamento", fire: "fogo", cold: "frio", acid: "ácido", lightning: "eletricidade", thunder: "sônico", necrotic: "energia negativa", force: "essência", radiant: "luz", healing: "cura", "": "sem tipo" };

/** Alvos marcados do usuário (tecla T) com ator. */
export function userTargets() {
	return [...(game.user?.targets ?? [])].filter((t) => t?.actor);
}

/** Resultado natural do d20 (o mantido, com vantagem/desvantagem). */
function naturalD20(roll) {
	const die = roll?.dice?.[0];
	if (!die) return null;
	const kept = (die.results ?? []).filter((r) => r.active !== false && !r.discarded);
	return kept.length ? kept[0].result : die.total;
}

async function postResults({ speaker, data, flags, whisperGM = false, source = null, mode = null }) {
	const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, data);
	const chatData = { speaker, content, flags: { trpg: flags } };
	const CM = foundry.documents.ChatMessage;
	// Não revela rolagem privada: copia os destinatários da mensagem original ou segue o modo da rolagem
	try {
		if (whisperGM) chatData.whisper = game.users.filter((u) => u.isGM).map((u) => u.id);
		else if (source?.whisper?.length) {
			chatData.whisper = [...source.whisper];
			chatData.blind = !!source.blind;
		} else if (!source) {
			const m = getMessageMode(mode ?? undefined);
			if (typeof CM.applyMode === "function") CM.applyMode(chatData, m);
			else if (typeof CM.applyRollMode === "function") CM.applyRollMode(chatData, m);
		}
	} catch {
		/* sem ajuste: público */
	}
	return CM.create(chatData);
}

/** Depois do ataque: acertou/errou contra a CA de cada alvo marcado. */
export async function postAttackTargets(item, roll, threshold = 20) {
	const targets = userTargets();
	if (!targets.length || !roll) return;
	const d20 = naturalD20(roll);
	const results = [];
	const rows = targets.map((t) => {
		// CA contra o tipo de ataque (Caído: −4 corpo a corpo, +4 à distância…)
		const acs = t.actor.system.attributes?.ac ?? {};
		const melee = ["mwak", "msak"].includes(item.system?.actionType);
		const ac = Number(melee ? acs.vsMelee ?? acs.value : acs.vsRanged ?? acs.value) || 0;
		const o = attackOutcome({ d20, total: roll.total, ac, threshold });
		// A CA não vai no texto da mensagem: fica nos dados e só a ficha do mestre a mostra
		results.push({ tokenUuid: t.document.uuid, actorUuid: t.actor.uuid, hit: o.hit, crit: o.crit, gmVs: `contra CA ${ac}` });
		return {
			name: t.name,
			img: t.document.texture?.src ?? t.actor.img,
			rollText: `Ataque ${roll.total} (d20: ${d20})`,
			gmFill: true,
			outcome: o.crit ? "Acertou — crítico!" : o.hit ? "Acertou" : "Errou",
			outcomeIcon: o.hit ? (o.crit ? "fa-burst" : "fa-check") : "fa-xmark",
			cls: o.crit ? "is-crit" : o.hit ? "is-good" : "is-bad",
			note: o.auto === "20" ? "20 natural: sempre acerta." : o.auto === "1" ? "1 natural: sempre erra." : "",
		};
	});
	return postResults({
		speaker: foundry.documents.ChatMessage.getSpeaker({ actor: item.actor }),
		data: { kind: "attack", icon: "fa-crosshairs", title: `${item.name}: ataque contra os alvos`, rows },
		flags: { targetResults: { type: "attack", itemId: item.id, actorId: item.actor?.id, results } },
		mode: roll.options?.messageMode ?? roll.options?.rollMode ?? null,
	});
}

/** Botão "Teste de Resistência" com alvos marcados: rola o teste de cada um contra a CD da magia/habilidade. */
export async function postSaveTargets(item, ability, { event = null, cardId = null } = {}) {
	const targets = userTargets();
	if (!targets.length) return false;
	// Um alvo: abre a janela (condicionais situacionais); vários: rola direto (Shift também rola direto)
	const fastForward = targets.length > 1 || !!event?.shiftKey;
	const effect = saveEffectFromText(item.system?.description?.value);
	const dc = Number(item.system.save?.dc) || 0;
	const label = CONFIG.TRPG.saves?.[ability] ?? ability;
	const results = [];
	const rows = [];
	let saveMode = null;
	for (const t of targets) {
		const roll = await t.actor.rollAbilitySave(ability, { fastForward, chatMessage: false });
		if (!roll) continue;
		saveMode ??= roll.options?.messageMode ?? roll.options?.rollMode ?? null;
		const d20 = naturalD20(roll);
		const o = saveOutcome({ d20, total: roll.total, dc });
		results.push({ tokenUuid: t.document.uuid, actorUuid: t.actor.uuid, success: o.success });
		rows.push({
			name: t.name,
			img: t.document.texture?.src ?? t.actor.img,
			rollText: `${label} ${roll.total} (${roll.formula}; d20: ${d20})`,
			vsText: `contra CD ${dc}`,
			outcome: o.success ? "Passou" : "Falhou",
			outcomeIcon: o.success ? "fa-shield-halved" : "fa-xmark",
			cls: o.success ? "is-good" : "is-bad",
			note: o.auto === "20" ? "20 natural: sempre passa." : o.auto === "1" ? "1 natural: sempre falha." : "",
		});
	}
	if (!rows.length) return true;
	await postResults({
		speaker: foundry.documents.ChatMessage.getSpeaker({ actor: item.actor }),
		data: { kind: "save", icon: "fa-shield-halved", title: `${item.name}: teste de ${label}`, subtitle: `CD ${dc}`, rows },
		flags: { targetResults: { type: "save", itemId: item.id, actorId: item.actor?.id, cardId, effect, results } },
		mode: saveMode,
	});
	return true;
}

/** Teste de resistência deste alvo para ESTE cartão de magia (não vale o de outra conjuração). */
function lastSaveFor(itemId, actorUuid, cardId, tokenUuid = null) {
	if (!cardId) return null;
	for (const m of [...game.messages.contents].reverse()) {
		const tr = m.flags?.trpg?.targetResults;
		if (tr?.type !== "save" || tr.itemId !== itemId || tr.cardId !== cardId) continue;
		const r = tr.results?.find((x) => (tokenUuid && x.tokenUuid ? x.tokenUuid === tokenUuid : x.actorUuid === actorUuid));
		if (r) return { ...r, effect: tr.effect ?? "" };
	}
	return null;
}

/**
 * "Aplicar dano" do chat: alvos marcados (ou, sem alvo, os selecionados). Desconta RD/RE por parte do dano;
 * metade para quem passou no teste deste item. Cura (multiplicador negativo) não sofre redução.
 */
export async function applyDamageMessage(message, multiplier = 1) {
	const roll = message.rolls?.[0];
	if (!roll) return;
	const marked = userTargets();
	const tokens = marked.length ? marked : canvas.tokens.controlled.filter((t) => t.actor);
	if (!tokens.length) return ui.notifications.warn("Marque um alvo (T) ou selecione um token.");
	const f = message.flags?.trpg ?? {};
	// Só a mensagem de dano tem dano: no cartão de ataque/teste o total não é dano
	if (f.roll?.type && f.roll.type !== "damage") {
		ui.notifications.warn("Use “Aplicar dano” na mensagem de dano, não na de ataque ou teste.");
		return;
	}
	const parts = f.damageParts?.length ? f.damageParts : [{ type: "", total: roll.total }];
	const attack = f.attackInfo ?? {};
	const itemId = f.roll?.itemId;
	const cardId = f.cardId ?? null;
	const rows = [];
	const gmRows = [];
	const skipped = [];
	for (const t of tokens) {
		const a = t.actor;
		if (!a.isOwner) {
			skipped.push(t.name);
			continue;
		}
		if (multiplier < 0) {
			await a.applyDamage(roll.total, multiplier);
			rows.push({ name: t.name, img: t.document.texture?.src ?? a.img, rollText: `Cura ${roll.total}`, outcome: `+${Math.floor(roll.total * -multiplier)} PV`, outcomeIcon: "fa-heart", cls: "is-good" });
			gmRows.push({});
			continue;
		}
		let mult = multiplier;
		let note = "";
		const save = itemId ? lastSaveFor(itemId, a.uuid, cardId, t.document?.uuid) : null;
		if (save?.success && mult === 1) {
			if (save.effect === "negates") {
				mult = 0;
				note = "Passou no teste: a magia anula o dano.";
			} else {
				mult = 0.5;
				note = save.effect === "half" ? "Passou no teste: metade do dano." : "Passou no teste: metade do dano (confira se a magia anula).";
			}
		}
		const r = reduceDamage({ parts, multiplier: mult, rd: a.getFlag("trpg", "rd") ?? "", re: a.getFlag("trpg", "re") ?? "", attack });
		await a.applyDamage(r.final, 1);
		const partsTxt = parts.map((p) => `${Math.floor(p.total * mult)} ${TYPE_PT[p.type] ?? p.type}`).join(" + ");
		const red = [r.rd ? `−${r.rd} RD` : "", ...Object.entries(r.re).map(([k, v]) => `−${v} RE ${TYPE_PT[k] ?? k}`)].filter(Boolean).join(" ");
		if (f.partsUnaligned) note = `${note ? `${note} ` : ""}Dano não separado por tipo: confira RD/RE.`;
		if (r.unknown.length) note = `${note ? `${note} ` : ""}RD com exceção que o sistema não verifica (${r.unknown.join(", ")}): aplicada; o mestre decide.`;
		rows.push({
			name: t.name,
			img: t.document.texture?.src ?? a.img,
			actorUuid: a.uuid,
			rollText: `Dano ${r.base}${mult !== 1 ? ` (×${mult})` : ""}: ${partsTxt}`,
			gmFillDetail: !!red,
			outcome: r.final === r.base ? `−${r.final} PV` : `−${r.final} PV (reduzido)`,
			outcomeIcon: "fa-heart-crack",
			cls: r.final ? "is-bad" : "is-good",
			note,
			undoRd: r.unknown.length && r.rd ? r.rd : 0,
		});
		gmRows.push({ gmDetail: red ? `${red} = ${r.final}` : "" });
	}
	if (skipped.length) ui.notifications.warn(`Sem permissão para alterar: ${skipped.join(", ")} (o mestre aplica).`);
	if (!rows.length) return;
	return postResults({
		speaker: message.speaker,
		data: { kind: "damage", icon: "fa-heart-crack", title: multiplier < 0 ? "Cura aplicada" : "Dano aplicado", rows },
		flags: { targetResults: { type: "damage", itemId, results: gmRows } },
		source: message,
	});
}

/** No chat: o mestre vê a CA e a conta de RD/RE (guardadas nos dados da mensagem); "Devolver a RD" uma vez só. */
export function bindTargetResults(html, message) {
	if (!html?.querySelector?.(".trpg-target-results")) return;
	const results = message?.flags?.trpg?.targetResults?.results ?? [];
	html.querySelectorAll(".trpg-tr-row").forEach((li, i) => {
		const r = results[i] ?? {};
		if (game.user.isGM && r.gmVs) li.querySelector("[data-gm-vs]")?.replaceChildren(document.createTextNode(r.gmVs));
		if (game.user.isGM && r.gmDetail) li.querySelector("[data-gm-detail]")?.replaceChildren(document.createTextNode(r.gmDetail));
	});
	if (!game.user.isGM) for (const el of html.querySelectorAll(".trpg-gm-only")) el.remove();
	const done = message?.flags?.trpg?.rdReturned ?? {};
	html.querySelectorAll(".trpg-tr-row").forEach((li, i) => {
		const btn = li.querySelector("[data-trpg-heal]");
		if (!btn) return;
		const key = `row${i}`;
		if (done[key]) {
			btn.disabled = true;
			btn.textContent = `RD devolvida (+${btn.dataset.trpgHeal} PV)`;
			return;
		}
		btn.addEventListener("click", async (ev) => {
			ev.preventDefault();
			const actor = await fromUuid(btn.dataset.actorUuid);
			if (!actor?.isOwner || btn.disabled) return;
			btn.disabled = true;
			await actor.applyDamage(-Number(btn.dataset.trpgHeal), 1);
			await message?.setFlag?.("trpg", `rdReturned.${key}`, true);
		});
	});
}
