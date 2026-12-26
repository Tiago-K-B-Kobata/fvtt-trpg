import { enhanceA11y } from "../a11y.js";
import { bindConverter, converterContext } from "../converter-ui.js";
import { conversionChanges, convert, revertChanges } from "../converter.js";
import { readPlan } from "../ficha-itens.js";
import { loadLibrary } from "./wizard.js";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

/** Aplica as mudanças numa cópia dos dados e devolve a ficha calculada, sem gravar nada. */
function draft(doc, changes) {
	const data = foundry.utils.deepClone(doc);
	for (const [path, v] of Object.entries(changes.actor)) foundry.utils.setProperty(data, path, v);
	for (const { _id, ...u } of changes.update) { const item = data.items.find((i) => i._id === _id); for (const [path, v] of Object.entries(u)) foundry.utils.setProperty(item, path, v); }
	return new CONFIG.Actor.documentClass(data);
}
/** Grava: primeiro os itens; o plano por último, para um erro no meio poder ser repetido. */
async function write(actor, changes) {
	if (changes.update.length) await actor.updateEmbeddedDocuments("Item", changes.update);
	await actor.update(changes.actor);
}

/** Janela "Preparar para o assistente": antes e depois da ficha feita à mão. */
export default class SheetConverter extends HandlebarsApplicationMixin(ApplicationV2) {
	constructor(actor, options = {}) {
		super(options);
		this.actor = actor;
	}

	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "trpg-config-app", "trpg-converter"],
		tag: "div",
		window: { title: "Preparar para o assistente", icon: "fas fa-list-check", resizable: true },
		position: { width: 640, height: 640 },
	};

	static PARTS = { main: { template: "systems/trpg/templates/apps/converter.html" } };

	get title() {
		return `Preparar para o assistente — ${this.actor.name}`;
	}

	async _prepareContext() {
		this.lib = await loadLibrary();
		this.doc = this.actor.toObject();
		this.result = convert(this.doc, this.lib) ?? { problem: "A ficha ainda não tem classe." };
		return converterContext(this.result, this.lib);
	}

	_onRender(context, options) {
		super._onRender?.(context, options);
		const before = this.result.problem ? null : draft(this.doc, { actor: {}, update: [] });
		bindConverter(this.element.querySelector(".window-content") ?? this.element, {
			preview: (ids) => ({ before, after: draft(this.doc, conversionChanges(this.doc, this.result, ids)) }),
			onConfirm: (ids) => this._confirm(ids),
			onCancel: () => this.close(),
		});
		queueMicrotask(() => enhanceA11y(this.element));
	}

	async _confirm(ids) {
		// Outra pessoa pode ter mexido na ficha com a janela aberta
		if (readPlan(this.actor)) return void ui.notifications.error("Esta ficha já foi preparada.");
		const now = this.actor.toObject();
		if (JSON.stringify([now.items, now.system]) !== JSON.stringify([this.doc.items, this.doc.system])) {
			ui.notifications.warn("A ficha mudou com a janela aberta. Confira de novo.");
			return void this.render({ force: true });
		}
		try {
			await write(this.actor, conversionChanges(this.doc, this.result, ids));
			ui.notifications.info(`${this.actor.name} já pode subir de nível pelo assistente. Para voltar atrás: aba Talentos, "Desfazer preparação".`);
			await this.close();
		} catch (err) {
			console.error("Conversão:", err);
			ui.notifications.error("Não foi possível gravar tudo. Tente de novo com esta janela aberta (detalhes no console, F12).");
		}
	}
}

export async function openConverter(actor) {
	const id = `trpg-converter-${actor.uuid.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
	const open = foundry.applications.instances?.get(id);
	if (open) { open.bringToFront?.(); return open; }
	try { await loadLibrary(); } catch (err) { console.error("Conversão:", err); return void ui.notifications.error("Não foi possível carregar os dados dos livros (veja o console, F12)."); }
	return new SheetConverter(actor, { id }).render({ force: true });
}

/** Volta a ficha ao que era antes de preparar. */
export async function revertConversion(actor) {
	const changes = revertChanges(actor.toObject());
	if (!changes) return void ui.notifications.warn("Desfaça antes os níveis ganhos pelo assistente.");
	const ok = await DialogV2.confirm({
		window: { title: "Desfazer preparação?", icon: "fas fa-rotate-left" },
		classes: ["dnd5e", "trpg-config-app"],
		content: `<p>Os campos que a preparação mudou voltam ao valor de antes. O resto da ficha continua como está.</p>`,
		yes: { label: "Desfazer", icon: "fas fa-rotate-left" },
		no: { label: "Cancelar", icon: "fas fa-xmark", default: true },
		rejectClose: false,
	});
	if (ok !== true) return false;
	await write(actor, changes);
	ui.notifications.info(`${actor.name} voltou a ser como era antes de preparar.`);
	return true;
}
