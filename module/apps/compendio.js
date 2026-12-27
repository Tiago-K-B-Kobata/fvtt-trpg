/** Soltar na ficha algo dos compêndios dos livros: classe e raça abrem o assistente; talento pergunta a escolha e dá o que promete. */
import { choicesFor, featGrants, featItem, learnedSpell, raceItems, revokeGrants } from "../compendio.js";
import { planActor, readPlan } from "../ficha-itens.js";
import { raceChoice } from "../plano-ficha.js";
import { levelStatus, loadLibrary, openWizard } from "./wizard.js";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const warn = (t) => { ui.notifications.warn(t); return true; };
const skillsOf = (actor) => Object.entries(actor.system.skills ?? {}).filter(([, s]) => Number(s.value) > 0).map(([id]) => id);
const isAlly = (actor) => Boolean(actor.flags?.trpg?.ally?.of || actor.flags?.trpg?.plan?.ally);

async function ask(name, summary, options) {
	return foundry.applications.api.DialogV2.prompt({
		window: { title: name, icon: "fas fa-book" }, classes: ["dnd5e", "trpg-config-app"], rejectClose: false,
		content: `<p>${esc(summary)}</p><label><strong>Escolha</strong> <select name="choice" autofocus>${options.map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join("")}</select></label>`,
		ok: { label: "Pôr na ficha", icon: "fas fa-check", callback: (_ev, button) => button.form.elements.choice.value },
	});
}
/** Traço de raça avulso: pergunta a opção e leva a visão no escuro, que mora na ficha. */
async function dropTrait(actor, data, from, lib) {
	const race = lib.races.find((r) => r.id === from.id), trait = race?.traits.find((t) => t.id === from.trait); if (!trait) return null;
	const options = raceChoice(trait) ?? []; let item = data;
	if (options.length) {
		const choice = await ask(trait.name, trait.summary, options); if (!choice) return true;
		item = raceItems(race, lib, { [trait.id]: choice }).find((i) => i.flags.trpg.compendio.trait === trait.id) ?? data;
		if (data._stats) item._stats = data._stats;
	}
	const see = /vis[ãa]o no escuro/i.test(trait.name) ? Number(race.senses?.darkvision) || 0 : 0;
	return { item, after: async () => { if (see > (Number(actor.system.attributes?.senses?.darkvision) || 0)) await actor.update({ "system.attributes.senses.darkvision": see }); } };
}

/** @returns {Promise<true | object | null>} true = já resolvido aqui; { item, after } = o que criar no lugar; null = segue o caminho comum */
export async function dropFromBook(actor, data) {
	const from = data.flags?.trpg?.compendio; if (!from) return null;
	const lib = await loadLibrary();
	if (lib.off?.has(from.book) && (!game.user.isGM || ["race", "class"].includes(from.kind))) return warn(`O mestre desligou o livro de ${data.name} nesta mesa (Automações, Livros da mesa).`);
	if (from.kind === "trait") return dropTrait(actor, data, from, lib);
	if (!["race", "class", "feat"].includes(from.kind)) return null;
	const entry = { race: lib.races, class: lib.classes, feat: lib.feats }[from.kind].find((x) => x.id === from.id);
	if (entry && lib.off?.has(entry.book) && (!game.user.isGM || from.kind !== "feat")) return warn(`O mestre desligou o livro de ${entry.name} nesta mesa (Automações, Livros da mesa).`);
	const pc = actor.type === "character" && !actor.flags?.trpg?.npc;
	if (from.kind !== "feat" && isAlly(actor)) return warn("Companheiros, montarias e familiares sobem com o dono: classe e raça de personagem não entram na ficha deles.");
	if (from.kind === "race") {
		if (!pc) return warn("A raça inteira entra pelo assistente, em fichas de personagem. Nesta ficha, arraste os traços que quiser.");
		if (!levelStatus(actor).empty) return warn("Esta ficha já tem níveis: a raça mexe nas habilidades desde o 1º nível. Para usar esta, crie outra ficha.");
		await openWizard(actor, "create", { race: from.id }); return true;
	}
	if (from.kind === "class") {
		if (!pc && !readPlan(actor)?.levels?.length) return null; // NPC do gerador tem plano: sobe pelo assistente
		const s = levelStatus(actor);
		if (!entry || s.byHand) return null; // ficha montada à mão continua à mão
		if (s.empty) { if (entry.prestige) return warn(`${entry.name} é classe de prestígio: crie o personagem com outra classe e entre nela ao subir de nível.`); await openWizard(actor, "create", { class: from.id }); return true; }
		await openWizard(actor, "levelup", { class: from.id }); return true;
	}
	if (!entry) return null;
	if (pc && levelStatus(actor).empty) return warn(`Crie o personagem primeiro. ${entry.name} pode ser escolhido no próprio assistente, no passo Escolhas.`);
	const options = choicesFor(entry, lib, skillsOf(actor)); let choice = "";
	if (options.length) {
		choice = await ask(entry.name, entry.summary, options);
		if (!choice) return true; // fechou a janela: não põe nada
	}
	const item = { ...featItem(entry, lib, choice), ...(data._stats ? { _stats: data._stats } : {}) };
	item.flags.trpg.vez = 1 + [...actor.items].filter((i) => i.flags?.trpg?.livro?.id === entry.id && i.type === "feat").length; // Poder Mágico dá mais a cada vez
	if (entry.pick) ui.notifications.info(`${entry.name} tem mais escolhas. O assistente faz sozinho; aqui, marque à mão: ${entry.summary}`);
	const { updates, texts, gave } = featGrants(entry, choice, actor, lib);
	if (Object.keys(gave).length) item.flags.trpg.gave = gave;
	const spell = learnedSpell(entry, choice, lib);
	return { item, after: async (made) => { if (spell) { spell.flags.trpg.from = made?.id ?? ""; await actor.createEmbeddedDocuments("Item", [spell]); } if (!texts.length) return; await actor.update(updates); ui.notifications.info(`${entry.name}: ${texts.join(", ")}.`); } };
}

/** Hook deleteItem: o talento avulso leva junto a perícia, a proficiência e a magia que deu. */
export async function takeBack(item, userId) {
	const actor = item.parent, gave = item.flags?.trpg?.gave; if (userId !== game.user.id || actor?.documentName !== "Actor") return;
	const taught = [...actor.items].filter((i) => i.flags?.trpg?.from && i.flags.trpg.from === item.id).map((i) => i.id);
	if (taught.length) await actor.deleteEmbeddedDocuments("Item", taught);
	if (!gave) return;
	const plan = readPlan(actor), f = plan?.levels?.length ? planActor(plan, await loadLibrary()) : null;
	const updates = revokeGrants(gave, actor, f ? { skills: f.skills, armorProf: f.lists["system.traits.armorProf.value"], weaponProf: f.lists["system.traits.weaponProf.value"] } : {});
	if (Object.keys(updates).length) await actor.update(updates);
}
