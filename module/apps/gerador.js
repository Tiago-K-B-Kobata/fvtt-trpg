/** Cria no mundo as fichas do gerador de NPC. */
import { applyPlan } from "../ficha-itens.js";
import { npcItems } from "../gerador.js";
import { moneyFields } from "../loja.js";
import { npcFlags } from "../modelos.js";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
/** Ficha de personagem sem dono: sobe de nível como as outras e fica fora do grupo, do baú e do XP. */
export async function createNpc(npc, lib) {
	const folder = game.folders.find((f) => f.type === "Actor" && f.name === "NPCs") ?? (await foundry.documents.Folder.create({ name: "NPCs", type: "Actor", color: "#4a3b2a" }));
	const name = npc.name.trim() || "NPC", img = "icons/svg/mystery-man.svg", t = npc.traits;
	const actor = await CONFIG.Actor.documentClass.create({ name, type: "character", img, folder: folder.id, ownership: { default: 0 }, prototypeToken: { name, actorLink: true, disposition: npc.side, texture: { src: img } }, flags: { trpg: { ...npcFlags(npc.model), npc: { profile: npc.profile, cr: npc.cr }, treasure: "nenhum" } } });
	try {
		await applyPlan(actor, npc.plan, lib);
		const items = npcItems(npc, lib);
		if (items.length) await actor.createEmbeddedDocuments("Item", items, { trpgDiary: false });
		await actor.update({ ...moneyFields(npc.gear.coins), "system.details.biography.public": `<p>${esc(t.look[0].toUpperCase() + t.look.slice(1))}.</p>`,
			"system.details.biography.value": `<p><strong>Jeito:</strong> ${esc(t.manner)}.</p><p><strong>Quer:</strong> ${esc(t.goal)}.</p><p><strong>Segredo:</strong> ${esc(t.secret)}.</p>${npc.checks.length ? `<p><strong>Confirmar com a mesa:</strong></p><ul>${npc.checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}` }, { trpgDiary: false });
		const hp = actor.system.attributes.hp, mp = actor.system.attributes.mp;
		await actor.update({ "system.attributes.hp.value": hp.max, ...(mp?.max ? { "system.attributes.mp.value": mp.max } : {}) }, { trpgDiary: false });
	} catch (err) { await actor.delete(); throw err; } // ficha pela metade não fica no mundo
	return actor;
}
/** Tokens lado a lado no centro da tela. */
export async function placeNpcs(actors) {
	const scene = canvas.scene; if (!scene) return void ui.notifications.warn("Abra uma cena primeiro.");
	const grid = scene.grid.size, cols = Math.ceil(Math.sqrt(actors.length)), at = canvas.stage.pivot, docs = [];
	for (const [i, a] of actors.entries()) docs.push((await a.getTokenDocument({ x: (Math.round(at.x / grid) + (i % cols)) * grid, y: (Math.round(at.y / grid) + Math.floor(i / cols)) * grid })).toObject());
	return scene.createEmbeddedDocuments("Token", docs);
}
