import { enhanceA11y } from "../a11y.js";
import { GROUPS, bindAutomations } from "../automacoes-ui.js";
const { ApplicationV2 } = foundry.applications.api;

/** Os ajustes do mundo, com nome e explicação já traduzidos. */
function readSettings() {
	const out = {};
	for (const k of GROUPS.flatMap(([, l]) => l)) {
		const s = game.settings.settings.get(`trpg.${k}`);
		if (!s) continue;
		out[k] = { name: game.i18n.localize(s.name ?? k), hint: game.i18n.localize(s.hint ?? ""), default: s.default, value: game.settings.get("trpg", k), type: s.type === Boolean ? "boolean" : s.type === Number ? "number" : "text", choices: s.choices ? Object.fromEntries(Object.entries(s.choices).map(([v, l]) => [v, game.i18n.localize(l)])) : null };
	}
	return out;
}
/** Automações: Configurar Ajustes → Tormenta RPG → Automações, ou game.trpg.openAutomations(). */
export default class Automations extends ApplicationV2 {
	static DEFAULT_OPTIONS = { id: "trpg-automations", classes: ["dnd5e", "trpg-config-app", "trpg-hazards-app"], window: { title: "Automações", icon: "fas fa-gears", resizable: true }, position: { width: 720, height: 680 } };
	static open() { return game.user.isGM ? new Automations().render({ force: true }) : null; }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = `<div class="trpg-hz trpg-au"></div>`; }
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		bindAutomations(this.element.querySelector(".trpg-au"), readSettings, (k, v) => game.settings.set("trpg", k, v));
		queueMicrotask(() => enhanceA11y(this.element));
	}
}
