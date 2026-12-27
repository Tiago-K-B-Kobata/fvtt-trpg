/**
 * Notas do mestre sobre a ficha de um jogador. Ficam num compêndio que só o mestre abre: o que está na ficha ou nos ajustes
 * do mundo chega ao computador de todos. Uma entrada por personagem; revelar manda a nota só ao dono.
 */
import { withSpendLock } from "./item/entity.js";

const PACK = "notas-do-mestre", MAX = 2000;
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const queue = {}, locked = (fn) => withSpendLock(queue, fn);
export const packNow = () => game.packs.get(`world.${PACK}`);
export async function vault() {
	let pack = packNow();
	if (!pack) {
		pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ name: PACK, label: "Notas sobre os personagens (só o mestre)", type: "JournalEntry" });
		await pack.configure({ ownership: { GAMEMASTER: "OWNER", ASSISTANT: "OWNER", TRUSTED: "NONE", PLAYER: "NONE" } });
	}
	return pack;
}
/** Uma entrada por ficha, com código tirado dela: dois mestres não criam duas. */
const idOf = (actor) => (actor.isToken ? actor.token.id : actor.uuid.split(".").at(-1)).padEnd(16, "0").slice(0, 16);
const entryOf = async (actor) => (await packNow()?.getDocument(idOf(actor))) ?? null;
const listOf = (doc) => Object.entries(doc?.flags?.trpg?.notes ?? {}).filter(([, n]) => n?.text).map(([id, n]) => ({ ...structuredClone(n), id })).reverse().sort((a, b) => b.t - a.t);
/** Quem joga com esta ficha (o mestre não conta). */
export const playersOf = (actor) => [...game.users].filter((u) => !u.isGM && actor.testUserPermission(u, "OWNER"));
export const readNotes = async (actor) => (game.user.isGM ? listOf(await entryOf(actor)) : []);
/** Grava só o que mudou, nota por nota: o que outro mestre escreveu ao mesmo tempo fica. */
const change = (actor, updates) => locked(async () => {
	if (!game.user.isGM) return [];
	const doc = await entryOf(actor); if (doc) await doc.update({ ...Object.fromEntries(Object.entries(updates).map(([k, v]) => [`flags.trpg.notes.${k}`, v])), name: actor.name });
	return listOf(await entryOf(actor));
});
const clean = (t) => String(t ?? "").trim().slice(0, MAX);
export async function addNote(actor, text) {
	const id = foundry.utils.randomID(), note = { t: Date.now(), text: clean(text) }; if (!note.text || !game.user.isGM) return readNotes(actor);
	if (!(await entryOf(actor))) {
		const pack = await vault();
		try { await (CONFIG.JournalEntry?.documentClass ?? foundry.documents.JournalEntry).createDocuments([{ _id: idOf(actor), name: actor.name, flags: { trpg: { actor: actor.uuid, notes: { [id]: note } } } }], { pack: pack.collection, keepId: true }); return readNotes(actor); }
		catch (err) { if (!(await entryOf(actor))) throw err; } // outro mestre criou primeiro: soma na dele
	}
	return change(actor, { [id]: note });
}
export const editNote = (actor, id, text) => (clean(text) ? change(actor, { [`${id}.text`]: clean(text) }) : readNotes(actor));
export const dropNote = (actor, id) => change(actor, { [`-=${id}`]: null });
/** O que já foi revelado mora num diário do Foundry que só o dono abre: a ficha pode ser vista por outros jogadores. */
async function keepSecret(actor, note, who) {
	const Doc = CONFIG.JournalEntry?.documentClass ?? foundry.documents.JournalEntry, id = idOf(actor), ownership = { default: 0, ...Object.fromEntries(who.map((u) => [u.id, 2])) };
	const page = { _id: note.id, name: new Date(note.t).toLocaleDateString("pt-BR"), type: "text", text: { format: 1, content: `<p>${esc(note.text).replace(/\n/g, "<br>")}</p>` } }, entry = game.journal.get(id);
	if (!entry) await Doc.createDocuments([{ _id: id, name: `Segredos de ${actor.name}`, ownership, flags: { trpg: { secretsOf: actor.uuid } }, pages: [page] }], { keepId: true });
	else { await entry.update({ ownership }); if (!entry.pages.get(note.id)) await entry.createEmbeddedDocuments("JournalEntryPage", [page], { keepId: true }); }
	return `@UUID[JournalEntry.${id}]{Segredos de ${esc(actor.name)}}`;
}
const showing = new Set();
/** Mostra a nota ao dono: mensagem privada e página num diário só dele. Só então fica marcada como revelada. */
export async function revealNote(actor, id) {
	const key = `${actor.uuid}.${id}`; if (showing.has(key)) return readNotes(actor); showing.add(key);
	try {
		const note = (await readNotes(actor)).find((n) => n.id === id), who = playersOf(actor);
		if (!note || note.shown || !who.length) return readNotes(actor);
		const link = await keepSecret(actor, note, who); // mesmo código da nota: tentar de novo não repete a página
		await foundry.documents.ChatMessage.create({ speaker: { alias: "O mestre revela" }, whisper: [...who, ...[...game.users].filter((u) => u.isGM)].map((u) => u.id), content: `<p><i class="fas fa-eye" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> agora sabe:</p><p>${esc(note.text).replace(/\n/g, "<br>")}</p><p>Guardado em ${link}.</p>` });
		return await change(actor, { [`${id}.shown`]: Date.now() });
	} finally { showing.delete(key); }
}
/** Personagem apagado leva as notas junto. */
export async function forgetNotes(actor) { if (game.users.activeGM?.isSelf && packNow()) await (await entryOf(actor))?.delete(); }
