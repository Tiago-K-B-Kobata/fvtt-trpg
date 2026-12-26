/**
 * Atualização protegida: antes de mexer em qualquer ficha, guarda uma cópia de todas em um compêndio do mundo
 * que só o mestre vê; depois converte, compara os números de antes e de depois e deixa voltar ficha por ficha.
 */
import { numberChanges, sheetNumbers } from "./converter.js";

const KEEP = 5; // cópias automáticas guardadas; as feitas à mão ficam até o mestre apagar
const PACK = "copias-das-fichas";

/** Conversões de dados entre versões: { id, run(dados da ficha) → atualizações ou null }. Cada uma precisa poder rodar de novo sem estragar. */
export const STEPS = [];

/* ---- Regras (`pack` = { sets, addSet, add, dropSet }) ---- */

/** Mundo novo (sem versão anotada) ou versão igual: nada a fazer. */
export const needsUpdate = (was, now) => Boolean(was) && was !== now;

function copyOf(actor) {
	const { _id, folder, sort, ownership, _stats, ...data } = actor.toObject();
	return { ...data, flags: { ...data.flags, trpg: { ...data.flags?.trpg, copy: { of: _id } } } };
}

/** @param {{pack: object, reason: "update"|"restore"|"manual", version?: string, now?: number}} o */
export async function saveCopies(actors, { pack, reason, version = "", now = Date.now() }) {
	const set = await pack.addSet(new Date(now).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }), { trpg: { copies: { reason, version, at: now } } });
	try { await pack.add(actors.map(copyOf), set.id); } catch (err) { await pack.dropSet(set.id); throw err; }
	const info = (s) => s.flags?.trpg?.copies ?? {};
	// Cada motivo tem o seu limite: restaurar fichas não apaga a cópia da atualização
	const auto = [...pack.sets].filter((s) => info(s).reason === reason && reason !== "manual").sort((a, b) => info(b).at - info(a).at);
	for (const old of auto.slice(KEEP)) await pack.dropSet(old.id);
	return set;
}

/** Copia, converte e compara. Sem cópia, lança o erro e não mexe em nada. */
export async function runUpdate({ actors, pack, from, to, steps = STEPS, was = {}, measure = sheetNumbers, now = Date.now() }) {
	await saveCopies(actors, { pack, reason: "update", version: from, now });
	const failed = [];
	const sheets = [];
	let compared = 0;
	for (const actor of actors) {
		try {
			for (const step of steps) { const changes = step.run(actor.toObject()); if (changes && Object.keys(changes).length) await actor.update(changes, { trpgDiary: false }); }
			if (!was[actor.id]) continue;
			compared++;
			const changes = numberChanges(was[actor.id], measure(actor)).filter((c) => c.before !== undefined);
			if (changes.length) sheets.push({ id: actor.id, name: actor.name, changes });
		} catch (err) {
			console.error(`TRPG | atualizar ${actor.name}`, err);
			failed.push(actor.name);
		}
	}
	return { from, to, total: actors.length, compared, sheets, failed };
}

/** Volta a ficha à cópia, guardando antes a de agora. */
export async function restoreCopy(copy, { pack, find, create, version = "", now = Date.now() }) {
	const { _id, folder, sort, ownership, _stats, ...data } = copy.toObject();
	const { copy: from, ...trpg } = data.flags.trpg;
	const source = { ...data, _id: from.of, flags: { ...data.flags, trpg } };
	const actor = find(from.of);
	if (!actor) return create([source]);
	await saveCopies([actor], { pack, reason: "restore", version, now });
	return actor.importFromJSON(JSON.stringify(source));
}

/* ---- Ligação com o Foundry ---- */

/** O compêndio das cópias; criado na primeira vez. */
export async function copiesPack({ make = true } = {}) {
	let pack = game.packs.get(`world.${PACK}`);
	if (!pack && !make) return null;
	if (!pack) {
		pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ name: PACK, label: "Cópias das fichas", type: "Actor" });
		await pack.configure({ ownership: { GAMEMASTER: "OWNER", ASSISTANT: "OWNER", TRUSTED: "NONE", PLAYER: "NONE" } });
	}
	const Actor = CONFIG.Actor.documentClass;
	const Folder = foundry.documents.Folder;
	const opt = { pack: pack.collection, trpgDiary: false };
	return {
		get sets() { return [...pack.folders]; },
		addSet: (name, flags) => Folder.create({ name, type: "Actor", flags }, { pack: pack.collection }),
		add: (list, set) => Actor.createDocuments(list.map((d) => ({ ...d, folder: set })), opt),
		dropSet: async (id) => { const ids = [...(await pack.getIndex({ fields: ["folder"] }))].filter((d) => d.folder === id).map((d) => d._id); if (ids.length) await Actor.deleteDocuments(ids, opt); await pack.folders.get(id)?.delete({ pack: pack.collection }); },
		index: () => pack.getIndex({ fields: ["folder", "img", "flags.trpg.copy"] }),
		get: (id) => pack.getDocument(id),
	};
}

/** As fichas que valem a pena guardar: personagens e NPCs que algum jogador controla. */
export const guarded = () => game.actors.filter((a) => a.type === "character" || a.hasPlayerOwner);

const numbersNow = () => Object.fromEntries(guarded().filter((a) => a.type === "character").map((a) => [a.id, sheetNumbers(a)]));

/** Hook ready: versão nova do sistema → cópia, conversão e a janela com o que mudou. */
export async function onReadyUpdate() {
	if (!game.users.activeGM?.isSelf) return null;
	const [was, now] = [game.settings.get("trpg", "systemMigrationVersion"), game.system.version];
	let report = null;
	if (needsUpdate(was, now) && guarded().length) {
		try {
			report = await runUpdate({ actors: guarded(), pack: await copiesPack(), from: was, to: now, was: game.settings.get("trpg", "sheetNumbers") });
		} catch (err) {
			console.error("TRPG | atualização protegida", err);
			ui.notifications.error("O sistema foi atualizado, mas não consegui guardar a cópia das fichas. Nada foi convertido; tento de novo quando o mundo abrir.", { permanent: true });
			return null;
		}
	}
	if (was !== now) await game.settings.set("trpg", "systemMigrationVersion", now);
	await game.settings.set("trpg", "sheetNumbers", numbersNow());
	watchNumbers();
	return report;
}

/** Guarda os números de cada personagem um tempo depois da última mudança, para a próxima atualização comparar. */
function watchNumbers() {
	const save = foundry.utils.debounce(() => { if (game.users.activeGM?.isSelf) void game.settings.set("trpg", "sheetNumbers", numbersNow()); }, 60000);
	for (const h of ["updateActor", "createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(h, (doc) => { if ((doc.documentName === "Actor" ? doc : doc.actor ?? doc.parent)?.type === "character") save(); });
}
