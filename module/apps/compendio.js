/** Soltar na ficha algo dos compêndios dos livros: classe e raça abrem o assistente; talento pergunta a escolha e dá o que promete. */
import { choicesFor, featGrants, featItem, learnedSpell } from "../compendio.js";
import { levelStatus, loadLibrary, openWizard } from "./wizard.js";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const warn = (t) => { ui.notifications.warn(t); return true; };
const skillsOf = (actor) => Object.entries(actor.system.skills ?? {}).filter(([, s]) => Number(s.value) > 0).map(([id]) => id);
const isAlly = (actor) => Boolean(actor.flags?.trpg?.ally?.of || actor.flags?.trpg?.plan?.ally);

/** @returns {Promise<true | object | null>} true = já resolvido aqui; { item, after } = o que criar no lugar; null = segue o caminho comum */
export async function dropFromBook(actor, data) {
	const from = data.flags?.trpg?.compendio; if (!from || !["race", "class", "feat"].includes(from.kind)) return null;
	const lib = await loadLibrary(), entry = { race: lib.races, class: lib.classes, feat: lib.feats }[from.kind].find((x) => x.id === from.id);
	if (entry && lib.off?.has(entry.book)) return warn(`O mestre desligou o livro de ${entry.name} nesta mesa (Automações, Livros da mesa).`);
	const pc = actor.type === "character" && !actor.flags?.trpg?.npc;
	if (from.kind !== "feat" && isAlly(actor)) return warn("Companheiros, montarias e familiares sobem com o dono: classe e raça de personagem não entram na ficha deles.");
	if (from.kind === "race") {
		if (!pc) return warn("A raça inteira entra pelo assistente, em fichas de personagem. Nesta ficha, arraste os traços que quiser.");
		if (!levelStatus(actor).empty) return warn("Esta ficha já tem níveis: a raça mexe nas habilidades desde o 1º nível. Para usar esta, crie outra ficha.");
		await openWizard(actor, "create", { race: from.id }); return true;
	}
	if (from.kind === "class") {
		if (!pc) return null;
		const s = levelStatus(actor);
		if (!entry || s.byHand) return null; // ficha montada à mão continua à mão
		if (s.empty) { if (entry.prestige) return warn(`${entry.name} é classe de prestígio: crie o personagem com outra classe e entre nela ao subir de nível.`); await openWizard(actor, "create", { class: from.id }); return true; }
		await openWizard(actor, "levelup", { class: from.id }); return true;
	}
	if (!entry) return null;
	const options = choicesFor(entry, lib, skillsOf(actor)); let choice = "";
	if (options.length) {
		choice = await foundry.applications.api.DialogV2.prompt({
			window: { title: entry.name, icon: "fas fa-book" }, classes: ["dnd5e", "trpg-config-app"], rejectClose: false,
			content: `<p>${esc(entry.summary)}</p><label><strong>Escolha</strong> <select name="choice" autofocus>${options.map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join("")}</select></label>`,
			ok: { label: "Pôr na ficha", icon: "fas fa-check", callback: (_ev, button) => button.form.elements.choice.value },
		});
		if (!choice) return true; // fechou a janela: não põe nada
	}
	const item = { ...featItem(entry, lib, choice), ...(data._stats ? { _stats: data._stats } : {}) };
	item.flags.trpg.vez = 1 + [...actor.items].filter((i) => i.flags?.trpg?.livro?.id === entry.id && i.type === "feat").length; // Poder Mágico dá mais a cada vez
	const { updates, texts } = featGrants(entry, choice, actor, lib);
	const spell = learnedSpell(entry, choice, lib);
	return { item, after: async () => { if (spell) await actor.createEmbeddedDocuments("Item", [spell]); if (!texts.length) return; await actor.update(updates); ui.notifications.info(`${entry.name}: ${texts.join(", ")}.`); } };
}
