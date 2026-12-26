import { enhanceA11y } from "../a11y.js";
import { bindLook } from "../aparencia-ui.js";
import { pickFile } from "../midia.js";
const { ApplicationV2, DialogV2 } = foundry.applications.api;

/** Por uuid: dois tokens soltos da mesma ficha têm janelas diferentes. */
const windowId = (actor) => `trpg-look-${actor.uuid.replaceAll(".", "-")}`;
/** Aparência e falas de um personagem: menu ⋮ da ficha. */
export default class LookSheet extends ApplicationV2 {
	constructor(actor, options = {}) { super({ ...options, id: windowId(actor) }); this.actor = actor; }
	static DEFAULT_OPTIONS = { classes: ["dnd5e", "trpg-config-app", "trpg-hazards-app", "trpg-look-app"], window: { icon: "fas fa-palette", resizable: true }, position: { width: 560, height: 620 } };
	get title() { return `Aparência e falas — ${this.actor.name}`; }
	static open(actor) { return (foundry.applications.instances?.get(windowId(actor)) ?? new LookSheet(actor)).render({ force: true }); }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = '<div class="trpg-hz trpg-lk"></div>'; }
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		const a = this.actor;
		bindLook(this.element.querySelector(".trpg-lk"), () => ({ look: a.flags.trpg?.look ?? {}, img: a.img, classes: a.items.filter((i) => i.type === "class"), deity: a.flags.trpg?.deity ?? "" }), {
			set: (path, value) => a.update({ [`flags.trpg.look.${path}`]: value, ...(path.startsWith("faces.") && path !== "faces.normal" && !a.flags.trpg?.look?.faces?.normal ? { "flags.trpg.look.faces.normal": a.img } : {}), ...(path === "faces.normal" && value ? { img: value } : {}) }),
			pick: pickFile,
			reset: async () => {
				if (!(await DialogV2.confirm({ window: { title: "Voltar ao padrão?" }, content: "<p>Apaga cor, letra, moldura, fundo, retratos por estado, falas e o que foi escondido desta ficha.</p>", yes: { label: "Voltar ao padrão" }, no: { label: "Manter", default: true }, rejectClose: false }))) return false;
				await a.update({ "flags.trpg.-=look": null });
				return true;
			},
		});
		queueMicrotask(() => enhanceA11y(this.element));
	}
}
