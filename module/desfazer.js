/**
 * Desfazer no chat: o cartão de dano ou cura devolve os PV de cada alvo, e o cartão de uso devolve PM, usos e cópias.
 * Guarda a DIFERENÇA, não o valor antigo: o que aconteceu depois (outra cura, outro gasto) continua valendo.
 */
import { applyCondition } from "./condition-effects.js";
import { healAbilities, hurtAbilities } from "./dano-habilidade.js";
import { preparedCopyCosts } from "./rules.js";

const VITAL = ["inconsciente", "sangrando"];
const HP = "system.attributes.hp";
const num = (n) => Number(n) || 0;
const hpNow = (a) => ({ value: num(a.system?.attributes?.hp?.value), temp: num(a.system?.attributes?.hp?.temp), blocked: num(a.flags?.trpg?.noFastHeal) });

/** Cartão público não leva os PV exatos de um NPC: o retrato fica na ficha dele e o cartão guarda só o código. */
export async function sealUndo(list) {
	for (const e of list ?? []) {
		if (!("to" in e)) continue;
		const a = await fromUuid(e.uuid); if (!a || a.hasPlayerOwner || !a.isOwner) continue;
		const id = foundry.utils.randomID(); await a.update({ "flags.trpg.undoMark": { id, to: e.to } }); delete e.to; delete e.was; e.mark = id;
	}
}
/** Os PV continuam como o golpe deixou? */
const untouched = (a, e, now) => { const m = a.flags?.trpg?.undoMark; return e.mark ? m?.id === e.mark && m.to === now : now === e.to; };
const oldPrep = (doc, e) => e.cycle !== undefined && e.cycle !== num(doc?.flags?.trpg?.prepCycle);

/** Retrato dos PV antes de aplicar. */
export const snapshot = (a) => ({ ...hpNow(a), statuses: VITAL.filter((id) => a.statuses?.has?.(id)) });

/** O que gravar no cartão para poder desfazer (null = nada mudou). */
export function undoEntry(a, before) {
	const now = hpNow(a);
	const d = { hp: before.value - now.value, temp: before.temp - now.temp, blocked: before.blocked - now.blocked, to: now.value };
	return d.hp || d.temp || d.blocked ? { uuid: a.uuid, ...d, ...(d.temp > 0 ? { was: before.temp } : {}), statuses: before.statuses } : null;
}

/**
 * Desfaz uma vez só. Com mestre conectado, só o ativo grava: dois computadores clicando juntos não devolvem em dobro.
 * @param {(docs: object[]) => Promise<void>} work  @returns {Promise<boolean>} false = não desfez nem pediu
 */
async function undoOnce(message, list, kind, work) {
	if (!message || message.flags?.trpg?.undone || message._undoing || !list?.length) return false;
	message._undoing = true; // dois cliques não devolvem duas vezes
	try {
		const docs = await Promise.all(list.map((e) => fromUuid(e.uuid)));
		const missing = docs.some((d, i) => !d && !list[i].remove && !list[i].pool && !list[i].restore); // efeito que já acabou não impede de devolver o resto
		if (missing || docs.some((d) => d && !d.isOwner)) {
			ui.notifications.warn(missing ? "Não dá para desfazer: a ficha ou o item não existe mais." : "Só quem controla todos os alvos (ou o mestre) desfaz.");
			return false;
		}
		const gm = game.users?.activeGM;
		if (gm && !gm.isSelf) {
			game.socket.emit("system.trpg", { type: "undo", messageId: message.id, kind, userId: game.user.id }, { recipients: [gm.id] });
			return true;
		}
		await message.setFlag("trpg", "undone", true);
		try { await work(docs); } catch (err) {
			console.error("TRPG | desfazer", err);
			ui.notifications.error(`Só parte foi desfeita. Confira os números de: ${[...new Set(docs.map((d) => d?.name ?? d?.actor?.name).filter(Boolean))].join(", ")}.`);
			return false;
		}
		return true;
	} finally { delete message._undoing; }
}

/** Pedido recebido pelo mestre ativo: vale para o autor do cartão ou outro mestre. */
export async function onUndoSocket({ messageId, kind, userId }, sender = userId) {
	if (sender !== userId) return false; // o Foundry diz quem mandou: ninguém pede em nome de outro
	const message = game.messages.get(messageId);
	const user = game.users.get(userId);
	if (!message || !user || !(user.isGM || message.author?.id === user.id)) return false;
	return kind === "spent" ? undoSpent(message) : undoDamage(message);
}

/** Pele Rochosa, Proteção contra Energia: volta o que o golpe gastou; se a magia acabou com ele, ela volta. */
async function givePool(fx, { pool, data, actor }) {
	if (fx) return fx.update({ "flags.trpg.pool": num(fx.flags?.trpg?.pool) + pool });
	const owner = data ? await fromUuid(actor) : null;
	if (owner?.isOwner) await owner.createEmbeddedDocuments("ActiveEffect", [data], { keepId: true });
}

/** Botão "Desfazer" do dano ou da cura. Tudo ou nada: sem permissão em um alvo, não mexe em ninguém. */
export async function undoDamage(message) {
	const list = message?.flags?.trpg?.targetResults?.undo;
	return undoOnce(message, list, "damage", async (docs) => {
		for (const [i, e] of list.entries()) {
			const a = docs[i];
			if (e.remove) { await a?.delete(); continue; }
			if (e.pool) { await givePool(a, e); continue; }
			// Veneno ou doença de volta ao que era antes do teste; apagado, volta a existir
			if (e.restore) { if (a) await a.update({ flags: e.restore.flags }); else await (await fromUuid(e.actor))?.createEmbeddedDocuments("ActiveEffect", [e.restore], { keepId: true }); continue; }
			if (e.set) { await a.update(e.set); continue; }
			if (e.unheal) { await hurtAbilities(a, e.unheal, { perm: e.perm }); continue; }
			if (e.ability) { await healAbilities(a, e.ability, { perm: e.perm, hp: e.hp }); continue; }
			const now = hpNow(a);
			const top = (Number(a.system.attributes.hp.max) || 0) + (parseInt(a.system.attributes.hp.tempmax) || 0); // curou depois do golpe: não passa do máximo
			const updates = { [`${HP}.value`]: e.hp > 0 && top > 0 ? Math.max(now.value, Math.min(top, now.value + e.hp)) : now.value + e.hp, [`${HP}.temp`]: Math.max(0, e.was === undefined ? now.temp + e.temp : Math.min(now.temp + e.temp, Math.max(now.temp, e.was))) /* PV temporários de outra fonte não somam */ };
			if (e.blocked) updates["flags.trpg.noFastHeal"] = Math.max(0, now.blocked + e.blocked);
			// As condições voltam ao que eram; recalcular aqui faria quem já estava estável sangrar de novo
			await a.update(updates, { trpgNoVitals: true, trpgUndo: true });
			// Nada mudou depois: volta ao retrato. Mudou: vale o que os PV de agora dizem
			const hp = now.value + e.hp;
			const has = VITAL.filter((id) => a.statuses?.has(id));
			const want = untouched(a, e, now.value) ? e.statuses : hp > 0 ? [] : [...new Set(["inconsciente", ...has])];
			for (const fx of [...(a.effects ?? [])].filter((x) => VITAL.some((id) => x.statuses?.has?.(id) && !want.includes(id)))) await fx.delete();
			for (const id of want) if (!a.statuses?.has(id)) await applyCondition(a, id);
		}
	});
}

/** Lista do que uma gravação vai gastar, para o cartão de uso devolver depois. */
export function spentOf(doc, updates = {}) {
	const list = Object.entries(updates).flatMap(([path, after]) => {
		const before = foundry.utils.getProperty(doc, path);
		if (JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) return [];
		if (typeof after === "number") return [{ uuid: doc.uuid, path, delta: num(before) - after }];
		if (Array.isArray(after) && path.endsWith("preparedCosts")) { const rest = [...after], had = preparedCopyCosts(before, num(doc.flags?.trpg?.preparedCount), doc.spellCostPM); return [{ uuid: doc.uuid, path, took: had.filter((x) => { const i = rest.indexOf(x); if (i >= 0) rest.splice(i, 1); return i < 0; }) }]; }
		return [{ uuid: doc.uuid, path, before: before ?? null }];
	});
	return list.map((e) => (/^flags\.trpg\.prepared/.test(e.path) ? { ...e, cycle: num(doc.flags?.trpg?.prepCycle) } : e));
}

/** Soma de volta sem passar do máximo: quem já descansou ou recuperou não fica com PM ou usos sobrando. */
function refill(doc, { path, delta }) {
	const now = num(foundry.utils.getProperty(doc, path));
	const pool = path.endsWith(".value") ? foundry.utils.getProperty(doc, path.slice(0, -6)) : null;
	const top = Number(pool?.max) > 0 ? Number(pool.max) + num(pool.tempmax) : Infinity;
	return delta > 0 ? Math.max(now, Math.min(top, now + delta)) : now + delta;
}

/** Botão "Devolver" do cartão de uso (magia lançada ou poder usado por engano). */
export async function undoSpent(message) {
	const list = message?.flags?.trpg?.spent;
	return undoOnce(message, list, "spent", async (docs) => {
		const byDoc = new Map(); let old = false;
		for (const [i, e] of list.entries()) {
			if (e.remove) { await docs[i]?.delete(); continue; }
			if (oldPrep(docs[i], e)) { old = true; continue; } // já descansou e preparou de novo
			const u = byDoc.get(docs[i]) ?? {};
			if (e.took) u[e.path] = [...(foundry.utils.getProperty(docs[i], e.path) ?? []), ...e.took]; // o que mudou depois fica
			else u[e.path] = "delta" in e ? refill(docs[i], e) : e.before;
			byDoc.set(docs[i], u);
		}
		for (const [doc, updates] of byDoc) await doc.update(updates);
		if (old) ui.notifications.info("A magia era de um preparo que já acabou: a cópia não volta.");
	});
}

/** Liga os botões "Desfazer" e "Devolver" e mostra o cartão já desfeito. Só aparece para quem pode usar. */
export function bindUndo(html, message) {
	const undone = Boolean(message?.flags?.trpg?.undone);
	for (const [sel, fn] of [["[data-trpg-undo]", undoDamage], ["[data-trpg-refund]", undoSpent]]) {
		for (const btn of html?.querySelectorAll?.(sel) ?? []) {
			if (undone) {
				btn.disabled = true;
				btn.textContent = "Desfeito";
				html.querySelector(".trpg-target-results, .chat-card")?.classList.add("is-undone");
				continue;
			}
			if (!game.user.isGM && !message.isAuthor) { btn.remove(); continue; }
			btn.addEventListener("click", async (ev) => {
				ev.preventDefault(); ev.stopPropagation();
				btn.disabled = true;
				if (!(await fn(message))) btn.disabled = Boolean(message.flags?.trpg?.undone);
			});
		}
	}
}
