/** Imagem, som e falas no chat, retratos que mudam com os PV e a janela "Aparência e falas". */
import { faceFor, faceState, isVideo, pickLine } from "./aparencia.js";
import { kindOf, onFxMessage } from "./animacoes.js";
import { getMessageMode } from "./dice/message-mode.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const setting = (key, def) => { try { return game.settings.get("trpg", key) ?? def; } catch { return def; } };
const last = new Map(); // última fala de cada personagem, para não repetir
const line = (key, text) => { const l = pickLine(text, last.get(key)); if (l) last.set(key, l); return l; };

/** Vai no cartão do item: imagem ou vídeo e uma fala. "" se não tem. */
export function mediaHTML(item) {
	const m = item.flags?.trpg?.media ?? {};
	const say = line(item.uuid ?? item.id, m.lines);
	const src = esc(m.img);
	return `${m.img ? `<figure class="trpg-card-media">${isVideo(m.img) ? `<video src="${src}" autoplay loop muted playsinline></video>` : `<img src="${src}" alt="">`}</figure>` : ""}${say ? `<p class="trpg-line">${esc(say)}</p>` : ""}`;
}
/** Ataque direto pela ficha, sem cartão: a imagem, o som e a fala da arma saem numa mensagem própria. */
export function showMedia(item, mode) {
	const html = mediaHTML(item);
	const sound = item.flags?.trpg?.media?.sound;
	if (!html && !sound) return null;
	const Msg = foundry.documents.ChatMessage;
	const data = { speaker: Msg.getSpeaker({ actor: item.actor }), content: html || `<p class="trpg-line is-quiet">${esc(item.name)}</p>`, ...(sound ? { flags: { trpg: { sound } } } : {}) };
	Msg.applyMode(data, getMessageMode(mode)); // ataque secreto continua secreto
	return Msg.create(data);
}
/** Fala do personagem num acontecimento (critico, falha, caiu, voltou, nivel). */
export function speak(actor, event) {
	const text = line(`${actor.uuid}.${event}`, actor.flags?.trpg?.look?.lines?.[event]);
	if (!text) return null;
	const Msg = foundry.documents.ChatMessage;
	return Msg.create({ speaker: Msg.getSpeaker({ actor }), content: `<p class="trpg-line">${esc(text)}</p>` });
}
/** Para onde vai a animação do dano: do token de quem usa até os alvos marcados. */
export function fxFlag(item, { critical = false } = {}) {
	const to = [...(game.user?.targets ?? [])].map((t) => ({ id: t.id })).filter((t) => t.id);
	if (!to.length) return null;
	const from = item.actor?.token?.id ?? item.actor?.getActiveTokens?.()[0]?.id ?? "";
	const types = item.system.actionType === "heal" ? ["healing"] : (item.system.damage?.parts ?? []).map((p) => p[1]).filter(Boolean);
	return { from, to, types, ranged: ["rwak", "rsak"].includes(item.system.actionType), ...(critical ? { crit: true } : {}), kind: kindOf(types) };
}

/** PV mudou: fala ao cair e voltar, e troca o retrato (só no computador de quem mudou). */
async function hpMoved(actor, before) {
	const hp = actor.system.attributes.hp;
	const now = faceState(hp);
	if (before && now !== before) { if (now === "caido") await speak(actor, "caiu"); else if (before === "caido") await speak(actor, "voltou"); }
	const look = actor.flags?.trpg?.look;
	if ([...(actor.effects ?? [])].some((e) => e.flags?.trpg?.form)) return; // transformado: a imagem é da forma
	const img = faceFor(look, hp, actor.img);
	if (!img) return;
	await actor.update({ img });
	if (look.faceToken) for (const t of actor.getActiveTokens?.() ?? []) if (t.document.texture.src !== img) await t.document.update({ "texture.src": img });
}
const STATE = new Map();
/** Liga tudo no Foundry. */
export function bindMedia() {
	Hooks.on("preUpdateActor", (actor, change) => { if (change.system?.attributes?.hp) STATE.set(actor.uuid, faceState(actor.system.attributes.hp)); });
	Hooks.on("updateActor", (actor, change, _o, userId) => {
		if (userId !== game.user.id || !change.system?.attributes?.hp) return;
		const before = STATE.get(actor.uuid); STATE.delete(actor.uuid);
		void hpMoved(actor, before).catch((err) => console.error("TRPG | retrato", err));
	});
	Hooks.on("createChatMessage", (message, _o, userId) => {
		try { onFxMessage(message); } catch (err) { console.error("TRPG | animação", err); }
		const sound = message.flags?.trpg?.sound;
		if (sound && message.visible && setting("itemSounds", true)) void foundry.audio.AudioHelper.play({ src: sound, volume: 0.8, autoplay: true, loop: false }, false);
		// Crítico e erro crítico no ataque: quem rolou fala
		const roll = message.rolls?.[0];
		if (userId !== game.user.id || message.flags?.trpg?.roll?.type !== "attack" || !roll) return;
		if (message.blind || message.whisper?.length) return; // a fala entregaria o resultado de uma rolagem secreta
		const event = roll.isCritical ? "critico" : roll.isFumble ? "falha" : "";
		const actor = event && foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
		if (actor) void speak(actor, event);
	});
}
/** Escolher arquivo no Foundry. @returns {Promise<string|null>} */
export const pickFile = (type, current) => new Promise((done) => {
	if (!game.user.can("FILES_BROWSE")) { ui.notifications.warn("Seu usuário não pode navegar nos arquivos. Cole o endereço no campo, ou peça ao mestre para liberar (Configurar Permissões)."); return done(null); }
	const Picker = foundry.applications.apps.FilePicker.implementation;
	const p = new Picker({ type, current, callback: (path) => done(path) });
	p.addEventListener?.("close", () => done(null), { once: true });
	void p.browse();
});
