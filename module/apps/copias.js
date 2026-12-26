import { enhanceA11y } from "../a11y.js";
import { confirmDelete } from "../confirm-delete.js";
import { copiesPack, guarded, restoreCopy, saveCopies } from "../copias.js";
import { copiesHTML } from "../copias-ui.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const ID = "trpg-copies";

/** Cópias das fichas: o que a última atualização mudou, e voltar uma ficha (só o mestre). */
export default class SheetCopies extends ApplicationV2 {
	constructor(options = {}) {
		super(options);
		this.report = options.report ?? null;
	}

	static DEFAULT_OPTIONS = {
		id: ID,
		classes: ["dnd5e", "trpg-config-app", "trpg-copies-app"],
		window: { title: "Cópias das fichas", icon: "fas fa-copy", resizable: true },
		position: { width: 560, height: 600 },
	};

	/** Abre ou traz para a frente. */
	static open(report = null) {
		const open = foundry.applications.instances?.get(ID);
		if (open) { if (report) open.report = report; void open.render(); open.bringToFront?.(); return open; }
		return new SheetCopies({ report }).render({ force: true });
	}

	async _prepareContext() {
		const pack = await copiesPack({ make: false });
		if (!pack) return { report: this.report, sets: [] };
		const docs = [...(await pack.index())];
		const sets = pack.sets.filter((f) => f.flags?.trpg?.copies).map((f) => ({ id: f.id, ...f.flags.trpg.copies, copies: docs.filter((d) => d.folder === f.id).map((d) => ({ id: d._id, name: d.name, img: d.img })) }));
		return { report: this.report, sets: sets.sort((a, b) => b.at - a.at) };
	}

	async _renderHTML(context) {
		return copiesHTML(context);
	}

	_replaceHTML(result, content) {
		content.innerHTML = result;
	}

	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		this.element.addEventListener("click", (ev) => void this._onClick(ev));
	}

	_onRender(context, options) {
		super._onRender?.(context, options);
		queueMicrotask(() => enhanceA11y(this.element));
	}

	async _onClick(ev) {
		const b = ev.target.closest("[data-copy-now], [data-copy-close], [data-copy-restore], [data-copy-drop]");
		if (!b) return;
		ev.preventDefault();
		if ("copyClose" in b.dataset) return this.close();
		b.disabled = true;
		try {
			if ("copyNow" in b.dataset) await this._saveNow();
			else if (b.dataset.copyDrop) await this._drop(b.dataset.copyDrop, ev);
			else await this._restore(b.dataset.copyRestore);
			await this.render();
		} catch (err) {
			console.error("TRPG | cópias", err);
			ui.notifications.error("Não foi possível terminar (detalhes no console, F12). As cópias continuam guardadas.");
		} finally { if (b.isConnected) b.disabled = false; }
	}

	async _saveNow() {
		const actors = guarded();
		if (!actors.length) return void ui.notifications.warn("Ainda não há personagens neste mundo.");
		await saveCopies(actors, { pack: await copiesPack(), reason: "manual", version: game.system.version });
		ui.notifications.info(`${actors.length} ${actors.length === 1 ? "ficha guardada" : "fichas guardadas"}.`);
	}

	async _drop(id, ev) {
		if (await confirmDelete("este grupo de cópias", ev, "cópias")) await (await copiesPack()).dropSet(id);
	}

	async _restore(id) {
		const pack = await copiesPack();
		const copy = await pack.get(id);
		const now = game.actors.get(copy.flags.trpg.copy.of);
		const ok = await DialogV2.confirm({
			window: { title: `Voltar ${copy.name}?`, icon: "fas fa-rotate-left" }, classes: ["dnd5e", "trpg-config-app"],
			content: now ? "<p>A ficha inteira volta a ser a da cópia. O que mudou depois sai, mas a ficha de agora é guardada antes.</p>" : "<p>Esta ficha não existe mais no mundo. Ela é criada de novo a partir da cópia.</p>",
			yes: { label: "Voltar", icon: "fas fa-rotate-left" }, no: { label: "Cancelar", icon: "fas fa-xmark", default: true }, rejectClose: false,
		});
		if (ok !== true) return;
		await restoreCopy(copy, { pack, find: (of) => game.actors.get(of), create: (list) => CONFIG.Actor.documentClass.createDocuments(list, { keepId: true, trpgDiary: false }), version: game.system.version });
		ui.notifications.info(`${copy.name} voltou à cópia.`);
	}
}
