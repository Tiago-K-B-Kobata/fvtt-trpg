import { enhanceA11y } from "../a11y.js";
import { bindLookup } from "../consulta-ui.js";
const { ApplicationV2 } = foundry.applications.api;

/** Consulta rápida de regras, para todos: menu ⋮ da ficha ou game.trpg.openRules(). */
export default class Lookup extends ApplicationV2 {
	static DEFAULT_OPTIONS = { id: "trpg-lookup", classes: ["dnd5e", "trpg-config-app", "trpg-hazards-app", "trpg-lookup-app"], window: { title: "Consulta rápida", icon: "fas fa-book-open", resizable: true }, position: { width: 520, height: 620 } };
	static open(q = "") { const app = foundry.applications.instances?.get("trpg-lookup") ?? new Lookup(); app.query = q; return app.render({ force: true }); }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = '<div class="trpg-hz trpg-cq"></div>'; }
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		bindLookup(this.element.querySelector(".trpg-cq"), this.query);
		queueMicrotask(() => enhanceA11y(this.element));
	}
}
