/** Revelar criaturas ao grupo (mestre) e Bestiário do grupo (todos). */
import { enhanceA11y } from "../a11y.js";
import { creatureFromActor, factsOf, falseClue, identify, keyOf, learn } from "../conhecimento.js";
import { bindBook, bindReveal } from "../conhecimento-ui.js";
import { attackOf, damageOf } from "../roll20.js";
import { packNow, vault } from "../notas-mestre.js";
const { ApplicationV2 } = foundry.applications.api;
const esc = (t) => foundry.utils.escapeHTML(String(t ?? "")), gmIds = () => game.users.filter((u) => u.isGM).map((u) => u.id);
const MAP = "mapaDeCriaturas0";
/** Código público da espécie, sorteado. Qual é qual fica no compêndio do mestre. */
export async function publicKey(c) {
	const real = keyOf(c).replace(/[^\w-]/g, "_"), pack = packNow() ?? (await vault()), doc = await pack.getDocument(MAP), had = doc?.flags?.trpg?.known?.[real]; if (had) return had;
	const key = foundry.utils.randomID();
	if (doc) await doc.update({ [`flags.trpg.known.${real}`]: key }); else await (CONFIG.JournalEntry?.documentClass ?? foundry.documents.JournalEntry).createDocuments([{ _id: MAP, name: "Criaturas reveladas (não apagar)", flags: { trpg: { known: { [real]: key } } } }], { pack: pack.collection, keepId: true });
	return key;
}
export const known = () => game.settings.get("trpg", "knownCreatures") ?? {};
const CLASSES = ["dnd5e", "trpg-config-app", "trpg-hazards-app"];

export default class Reveal extends ApplicationV2 {
	static DEFAULT_OPTIONS = { id: "trpg-reveal", classes: [...CLASSES, "trpg-reveal-app"], window: { title: "O que o grupo sabe", icon: "fas fa-eye", resizable: true }, position: { width: 560, height: 640 } };
	/** what: criatura do Bestiário ou ficha. o: { hint: {who, userId, text}, note } */
	static async open(what, o = {}) {
		if (!game.user.isGM || !what) return null;
		await foundry.applications.instances?.get("trpg-reveal")?.close();
		const app = new Reveal(); app.c = what.documentName === "Actor" ? creatureFromActor(what, attackOf, damageOf) : what; app.more = o; app.key = await publicKey(app.c); return app.render({ force: true });
	}
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = '<div class="trpg-hz trpg-kn"></div>'; }
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		const { c } = this, { hint = null, note = "" } = this.more;
		bindReveal(this.element.querySelector(".trpg-kn"), { c, key: this.key, known: known(), hint, note }, {
			save: async (ids, look) => { const before = known()[this.key], next = learn(known(), c, ids, { look, key: this.key }); await game.settings.set("trpg", "knownCreatures", next); await tell(before, next[this.key]); await this.close(); },
			lie: (text) => foundry.documents.ChatMessage.create({ speaker: { alias: "Conhecimento" }, whisper: [hint.userId, ...gmIds()], content: `<p><i class="fas fa-lightbulb" aria-hidden="true"></i> Você se lembra de algo:</p><p>${esc(text)}</p>` }),
			fail: (err) => { console.error("TRPG | conhecimento", err); ui.notifications.error("Não consegui gravar. Tente de novo."); },
		});
		queueMicrotask(() => enhanceA11y(this.element));
	}
}
/** Conta ao grupo só o que é novo. */
async function tell(before, now) {
	const fresh = Object.entries(now?.facts ?? {}).filter(([id]) => !before?.facts?.[id]).map(([, f]) => `<li><strong>${esc(f.label)}:</strong> ${esc(f.text)}</li>`), named = now?.named && !before?.named;
	if (fresh.length || named) await foundry.documents.ChatMessage.create({ speaker: { alias: "Bestiário do grupo" }, content: `<p><i class="fas fa-book-skull" aria-hidden="true"></i> O grupo descobriu sobre <strong>${esc(now.name)}</strong>${fresh.length ? ":" : "."}</p>${fresh.length ? `<ul>${fresh.join("")}</ul>` : ""}` });
}
export class GroupBook extends ApplicationV2 {
	static DEFAULT_OPTIONS = { id: "trpg-group-book", classes: [...CLASSES, "trpg-bestiary-app"], window: { title: "Bestiário do grupo", icon: "fas fa-book-skull", resizable: true }, position: { width: 720, height: 540 } };
	static open() { const app = foundry.applications.instances?.get("trpg-group-book"); if (app) { app.bringToFront?.(); return app; } return new GroupBook().render({ force: true }); }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = '<div class="trpg-hz trpg-bt trpg-kb"></div>'; }
	_onFirstRender(context, options) { super._onFirstRender?.(context, options); this.view = bindBook(this.element.querySelector(".trpg-kb"), known); this._hook = Hooks.on("trpgKnown", () => this.view.refresh()); queueMicrotask(() => enhanceA11y(this.element)); }
	_onClose(options) { super._onClose?.(options); Hooks.off("trpgKnown", this._hook); }
}
/** A criatura que este jogador tenta identificar com a rolagem, ou null. */
function identifying(message, user) {
	const roll = message.flags?.trpg?.roll; if (roll?.type !== "skill" || !/^con[A-Z]/.test(roll.skillId ?? "") || !user || user.isGM) return null;
	const aimed = [...(user.targets ?? [])].map((t) => t.actor).filter((a) => a && !a.hasPlayerOwner); return aimed.length === 1 ? aimed[0] : null;
}
/** Antes de criar a mensagem: identificar criatura sai às cegas, senão o número entrega se a pista é falsa. */
export function hideKnowledgeRoll(message, _data, _options, userId) {
	const a = userId === game.user.id ? identifying(message, game.user) : null; // o mestre pode estar em outra cena e não ver o alvo do jogador: vai anotado
	if (!a) return;
	message.updateSource({ whisper: gmIds(), blind: true, "flags.trpg.identify": a.uuid });
	if (!game.users.activeGM) ui.notifications.warn("Nenhum mestre conectado: a rolagem ficou guardada no chat, e só ele vê o resultado.");
}
/** Jogador rolou Conhecimento com uma criatura marcada: só o mestre recebe o resultado e o atalho. */
export async function onKnowledgeRoll(message) {
	const user = message.author, uuid = message.flags?.trpg?.identify; if (!game.users.activeGM?.isSelf || !user || user.isGM) return;
	const a = uuid ? await fromUuid(uuid) : identifying(message, user); if (!a) return;
	const total = message.rolls?.[0]?.total, { dc, result } = identify(total, Number(a.system.details?.level) || Math.ceil(Number(a.system.details?.cr) || 0)), say = { ok: "passou. Escolha uma informação para revelar.", fail: "falhou. Não se lembra de nada.", wrong: "errou feio: tira uma conclusão errada. Mande uma pista falsa, se quiser." }[result];
	await foundry.documents.ChatMessage.create({ speaker: { alias: "Conhecimento (só o mestre)" }, whisper: gmIds(), content: `<p><strong>${esc(user.name)}</strong> tenta identificar <strong>${esc(a.name)}</strong>: ${total} contra CD ${dc}, ${say}</p>${result === "fail" ? "" : `<button type="button" data-trpg-known="${esc(a.uuid)}" data-user="${esc(user.id)}" data-result="${result}"><i class="fas fa-eye" aria-hidden="true"></i> ${result === "ok" ? "Escolher o que revelar" : "Preparar pista falsa"}</button>`}` });
}
export function bindKnown(html) {
	for (const b of html.querySelectorAll("[data-trpg-known]")) { if (!game.user.isGM) { b.remove(); continue; }
		b.addEventListener("click", async () => { const a = await fromUuid(b.dataset.trpgKnown), u = game.users.get(b.dataset.user); if (!a) return void ui.notifications.warn("Essa criatura não existe mais."); await Reveal.open(a, b.dataset.result === "ok" ? { note: `${u?.name ?? "O jogador"} passou no teste: pelo livro, uma informação útil por sucesso.` } : { hint: { who: u?.name ?? "o jogador", userId: u?.id, text: falseClue(creatureFromActor(a, attackOf, damageOf)) } }); }); }
}
export { factsOf };
