/**
 * Magias e poderes que trazem criaturas (Invocar Monstro, Criar Mortos-Vivos, Animar Objetos…): flags.trpg.summon do item →
 *   { options: [{ id, n, label? }], rounds, vanish, note }   id = criatura do Bestiário; n = quantas ("1", "1d4", "8")
 *   rounds: 0 = fica até ser destruída; vanish: some do mapa com 0 PV
 * Quem lança escolhe; o mestre conectado cria a ficha (uma por conjurador e criatura, com o mesmo dono) e os tokens ao lado.
 * O efeito "Invocação" em quem lançou conta o tempo: acabou ou foi dissipado, os tokens saem. Testado em invocar.test.mjs.
 */
import { durationData } from "./combat-rules.js";

const SOCKET = "system.trpg";
const num = (n) => Number(n) || 0;
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const library = async () => (await import("./apps/wizard.js")).loadLibrary();

/** Lugares livres em volta do conjurador, em anéis de quadrados. `side` em quadrados. */
export function spots(center, count, side, grid, taken = []) {
	const out = [];
	const hit = (x, y, l) => l.some((t) => x < t.x + t.side && x + side > t.x && y < t.y + t.side && y + side > t.y);
	for (let ring = 1; ring < 12 && out.length < count; ring++) for (let dy = -ring - side + 1; dy <= ring + center.side - 1 && out.length < count; dy++) for (let dx = -ring - side + 1; dx <= ring + center.side - 1 && out.length < count; dx++) {
		if (dx > -ring - side + 1 && dx < ring + center.side - 1 && dy > -ring - side + 1 && dy < ring + center.side - 1) continue; // só a borda do anel
		const x = center.x + dx, y = center.y + dy;
		if (x < 0 || y < 0 || hit(x, y, [center, ...taken, ...out])) continue;
		out.push({ x, y, side });
	}
	return out.map((p) => ({ x: p.x * grid, y: p.y * grid }));
}

/** Botão "Invocar" do cartão. */
export async function requestSummon(item) {
	const s = item.flags?.trpg?.summon;
	const lib = await library();
	const options = (s?.options ?? []).map((o) => ({ ...o, creature: lib.creatures.find((c) => c.id === o.id) })).filter((o) => o.creature);
	if (!options.length) return null;
	const label = (o) => `${o.label ?? o.creature.name}${o.n !== "1" ? ` (${/d/.test(o.n) ? o.n : `até ${o.n}`})` : ""}`;
	const pick = options.length === 1 ? 0 : await foundry.applications.api.DialogV2.prompt({
		window: { title: item.name, icon: "fas fa-dragon" }, classes: ["dnd5e", "trpg-config-app"], rejectClose: false,
		content: `<label class="trpg-forge-field"><span>O que aparece</span><select name="pick">${options.map((o, i) => `<option value="${i}">${esc(label(o))}</option>`).join("")}</select></label>`,
		ok: { label: "Invocar", icon: "fas fa-dragon", callback: (_e, b) => b.form.elements.pick.value },
	});
	if (pick === null || pick === undefined || pick === "") return null;
	const o = options[Number(pick)];
	const count = Math.max(1, Math.min(30, (await new foundry.dice.Roll(String(o.n)).evaluate()).total));
	const msg = { type: "summon", caster: item.actor.uuid, creature: o.id, count, rounds: num(s.rounds), vanish: Boolean(s.vanish), conc: Boolean(item.flags.trpg.concentration), name: item.name, level: num(item.system.level), userId: game.user.id, item: item.uuid, token: (item.actor.token ?? item.actor.getActiveTokens?.()[0]?.document)?.uuid ?? "" };
	if (game.user.isGM) return onSummonSocket(msg);
	const gm = game.users.activeGM;
	if (!gm) return void ui.notifications.warn("O mestre precisa estar conectado para a criatura aparecer.");
	game.socket.emit(SOCKET, msg, { recipients: [gm.id] });
	return msg;
}

/** Computador do mestre: ficha com o mesmo dono, tokens ao lado, efeito que conta o tempo. */
export async function onSummonSocket(msg, sender = msg.userId) {
	if (sender !== msg.userId) return null;
	const caster = await fromUuid(msg.caster);
	const user = game.users.get(msg.userId);
	if (!caster || !user || !(user.isGM || caster.testUserPermission(user, "OWNER"))) return null;
	if (!user.isGM) {
		// Pedido de jogador: criatura, quantidade e tempo saem do item dele, não da mensagem
		const item = msg.item ? await fromUuid(msg.item) : null;
		const s = item?.actor?.uuid === caster.uuid ? item.flags?.trpg?.summon : null;
		const o = s?.options?.find((x) => x.id === msg.creature);
		if (!o) return null;
		const most = (await new foundry.dice.Roll(String(o.n)).evaluate({ maximize: true })).total;
		msg = { ...msg, count: Math.max(1, Math.min(30, most, num(msg.count))), rounds: num(s.rounds), vanish: Boolean(s.vanish) };
	}
	const lib = await library();
	const c = lib.creatures.find((x) => x.id === msg.creature);
	// O mestre pode estar em outra cena: vale o token de quem invocou
	const doc = msg.token ? await fromUuid(msg.token) : null;
	const token = doc?.actor?.uuid === caster.uuid ? { document: doc } : caster.token?.object ?? caster.getActiveTokens?.()[0];
	if (!c) return null;
	if (!token) return void ui.notifications.warn(`${caster.name} precisa de um token na cena para ${c.name} aparecer ao lado.`);
	const scene = token.document.parent ?? canvas.scene;
	const count = Math.max(1, Math.min(30, Math.floor(num(msg.count))));
	const world = game.actors.get(caster.id) ?? caster;
	let actor = [...game.actors].find((a) => a.flags?.trpg?.summoned?.of === world.uuid && a.flags.trpg.summoned.creature === c.id);
	if (!actor) {
		const { creatureData } = await import("./criaturas.js");
		const Doc = CONFIG.Actor.documentClass;
		const data = creatureData(c, lib, { draft: (d) => new Doc(foundry.utils.deepClone(d)), sizes: CONFIG.TRPG.tokenSizes });
		data.flags.trpg.summoned = { of: world.uuid, creature: c.id };
		data.flags.trpg.treasure = "nenhum";
		const folder = game.folders.find((f) => f.type === "Actor" && f.name === "Invocados") ?? (await foundry.documents.Folder.create({ name: "Invocados", type: "Actor", color: "#4a3a7a" }));
		actor = await Doc.create({ ...data, name: `${c.name} de ${caster.name}`, folder: folder.id, ownership: { ...(world.ownership ?? {}) } });
	}
	const grid = scene.grid.size;
	const box = (d) => ({ x: Math.round(d.x / grid), y: Math.round(d.y / grid), side: Math.max(1, Math.ceil(d.width || 1)) });
	const side = Math.max(1, num(actor.prototypeToken.width) || 1);
	const at = spots(box(token.document), count, side, grid, [...scene.tokens].filter((t) => t.id !== token.document.id).map(box));
	const docs = [];
	for (const [i, p] of at.entries()) docs.push((await actor.getTokenDocument({ ...p, actorLink: false, hidden: Boolean(token.document.hidden), disposition: token.document.disposition, name: count > 1 ? `${c.name} ${i + 1}` : c.name, ...(token.document.level !== undefined ? { level: token.document.level } : {}), flags: { trpg: { summoned: { vanish: msg.vanish } } } })).toObject());
	const made = await scene.createEmbeddedDocuments("Token", docs);
	try {
		if (msg.rounds > 0) await caster.createEmbeddedDocuments("ActiveEffect", [{
			name: `Invocação: ${c.name}${count > 1 ? ` ×${count}` : ""}`, img: "icons/svg/pawprint.svg", description: "<p>Quando este efeito sai, as criaturas invocadas desaparecem.</p>", ...durationData(msg.rounds, game.combat),
			flags: { trpg: { fx: [], spell: true, summon: { tokens: made.map((t) => t.uuid), conc: msg.conc }, magic: { name: msg.name, level: msg.level, dc: 0, caster: caster.uuid, cancels: [] } } },
		}]);
	} catch (err) { await scene.deleteEmbeddedDocuments("Token", made.map((t) => t.id)); throw err; } // sem o efeito, ninguém as tiraria do mapa depois
	const secret = !caster.hasPlayerOwner || token.document.hidden; // invocação do mestre: PV e CA não vão para o chat aberto
	await foundry.documents.ChatMessage.create({ ...(secret ? { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) } : {}), speaker: foundry.documents.ChatMessage.getSpeaker({ actor: caster }), content: `<p><i class="fas fa-dragon" aria-hidden="true"></i> <strong>${esc(caster.name)}</strong> traz ${count > 1 ? `${count}× ` : ""}<strong>${esc(c.name)}</strong> com ${esc(msg.name)}. ${c.hp} PV, CA ${c.ac}.</p>` });
	return made;
}

/** Hook deleteActiveEffect: acabou a invocação, os tokens saem. Perder a concentração deixa mais uma rodada (p. 178). */
export async function summonGone(fx) {
	if (!game.users.activeGM?.isSelf) return;
	const f = fx.flags?.trpg;
	if (f?.summon) for (const uuid of f.summon.tokens) await (await fromUuid(uuid))?.delete();
	if (!f?.concentration) return;
	for (const e of [...(fx.parent?.effects ?? [])].filter((x) => x.flags?.trpg?.summon?.conc && x.flags.trpg.magic?.name === f.concentration.name)) {
		if (game.combat?.started) await e.update(durationData(1, game.combat));
		else await e.delete();
	}
}
/** Hook updateActor: criatura invocada com 0 PV desaparece. */
export async function summonFell(actor, changes) {
	if (!game.users.activeGM?.isSelf || foundry.utils.getProperty(changes, "system.attributes.hp.value") === undefined) return;
	if (actor.token?.flags?.trpg?.summoned?.vanish && num(actor.system.attributes.hp.value) <= 0) await actor.token.delete();
}
