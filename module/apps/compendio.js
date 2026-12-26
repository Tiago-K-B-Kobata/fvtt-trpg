/** Soltar na ficha algo dos compêndios dos livros: classe e raça abrem o assistente; talento com escolha pergunta qual. */
import { choicesFor, featItem } from "../compendio.js";
import { levelStatus, loadLibrary, openWizard } from "./wizard.js";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const warn = (t) => { ui.notifications.warn(t); return true; };
const skillsOf = (actor) => Object.entries(actor.system.skills ?? {}).filter(([, s]) => Number(s.value) > 0).map(([id]) => id);

/** @returns {Promise<true | object | null>} true = já resolvido aqui; objeto = item a criar no lugar; null = segue o caminho comum */
export async function dropFromBook(actor, data) {
	const from = data.flags?.trpg?.compendio; if (!from) return null;
	const pc = actor.type === "character" && !actor.flags?.trpg?.npc;
	if (from.kind === "race") {
		if (!pc) return warn("A raça inteira entra pelo assistente, em fichas de personagem. Nesta ficha, arraste os traços que quiser.");
		if (!levelStatus(actor).empty) return warn("Esta ficha já tem níveis: a raça mexe nas habilidades desde o 1º nível. Para usar esta, crie outra ficha.");
		await openWizard(actor, "create", { race: from.id }); return true;
	}
	if (from.kind === "class") {
		if (!pc) return null;
		const s = levelStatus(actor), lib = await loadLibrary(), cls = lib.classes.find((c) => c.id === from.id);
		if (!cls || s.byHand) return null; // ficha montada à mão continua à mão
		if (s.empty) { if (cls.prestige) return warn(`${cls.name} é classe de prestígio: crie o personagem com outra classe e entre nela ao subir de nível.`); await openWizard(actor, "create", { class: from.id }); return true; }
		await openWizard(actor, "levelup", { class: from.id }); return true;
	}
	if (from.kind === "feat") {
		const lib = await loadLibrary(), feat = lib.feats.find((f) => f.id === from.id); if (!feat?.choice) return null;
		const options = choicesFor(feat, lib, skillsOf(actor)); if (!options.length) return null;
		const choice = await foundry.applications.api.DialogV2.prompt({
			window: { title: feat.name, icon: "fas fa-book" }, classes: ["dnd5e", "trpg-config-app"], rejectClose: false,
			content: `<p>${esc(feat.summary)}</p><label><strong>Escolha</strong> <select name="choice" autofocus>${options.map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join("")}</select></label>`,
			ok: { label: "Pôr na ficha", icon: "fas fa-check", callback: (_ev, button) => button.form.elements.choice.value },
		});
		return choice ? { ...featItem(feat, lib, choice), _stats: data._stats } : true; // fechou a janela: não põe nada
	}
	return null;
}
