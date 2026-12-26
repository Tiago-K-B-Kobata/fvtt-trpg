import { enhanceA11y } from "../a11y.js";
import { emptyHouse, exportHouse, importHouse, problemsOf, usedBy } from "../casa.js";
import { bindHouse, newState } from "../casa-ui.js";
import { baseLibrary } from "./wizard.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const ID = "trpg-house";
let state = null; // aba e escolha sobrevivem a fechar a janela
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const house = () => game.settings.get("trpg", "houseBook");
const store = (h) => game.settings.set("trpg", "houseBook", h);
const same = { feats: (l) => l.feats, races: (l) => l.races.filter((r) => !r.ally), classes: (l) => l.classes.filter((c) => !c.prestige && !c.variantOf && !c.ally), prestige: (l) => l.classes.filter((c) => c.prestige), items: (l) => l.treasure.items.filter((x) => ["acessorio", "artefato"].includes(x.kind)), creatures: (l) => l.creatures.filter((c) => !c.hidden) };

/** Oficina do mestre: cria e muda raças, classes, talentos, itens e criaturas da casa. */
export default class HouseBook extends ApplicationV2 {
	static DEFAULT_OPTIONS = { id: ID, classes: ["dnd5e", "trpg-config-app", "trpg-hazards-app", "trpg-house-app"], window: { title: "Oficina do mestre", icon: "fas fa-hammer", resizable: true }, position: { width: 900, height: 700 } };
	static open() { return game.user.isGM ? (foundry.applications.instances?.get(ID) ?? new HouseBook()).render({ force: true }) : null; }
	async _prepareContext() { this.lib = await baseLibrary(); return {}; }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = `<div class="trpg-hz trpg-bt trpg-ca"></div>`; }
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		state ??= newState();
		const lists = Object.fromEntries(Object.entries(same).map(([k, f]) => [k, [...f(this.lib)].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))]));
		this.ui = bindHouse(this.element.querySelector(".trpg-ca"), state, () => ({ house: house(), poisons: this.lib.hazards.poisons, sources: (k) => lists[k], source: (k, id) => lists[k].find((x) => x.id === id), used: (k, id) => usedBy(game.actors, k, id) }), {
			save: async (h, x) => { await store(h); ui.notifications.info(`${x.name}: salvo${x.open ? " e liberado para os jogadores" : ""}.`); },
			leave: (x) => DialogV2.confirm({ window: { title: "Sair sem salvar?" }, content: `<p>As mudanças em <strong>${esc(x.name)}</strong> ainda não foram salvas.</p>`, yes: { label: "Sair sem salvar" }, no: { label: "Continuar editando", default: true }, rejectClose: false }).then(Boolean),
			remove: async (kind, x, used, quick) => {
				const yes = (quick && !used.length) || (await DialogV2.confirm({ window: { title: `Apagar ${x.name}?` }, content: used.length ? `<p>Está em uso por <strong>${esc(used.join(", "))}</strong>. O que já está na ficha continua lá, mas para subir ou desfazer nível essas fichas precisam dele. Melhor só desmarcar “Liberado”.</p>` : "<p>Não dá para desfazer. Exporte antes se quiser guardar.</p>", yes: { label: "Apagar" }, no: { label: "Manter", default: true }, rejectClose: false }));
				if (!yes) return false;
				const h = { ...emptyHouse(), ...foundry.utils.deepClone(house()) };
				h[kind] = h[kind].filter((y) => y.id !== x.id);
				await store(h);
				return true;
			},
			exportAll: (only) => foundry.utils.saveDataToFile(exportHouse(house(), only), "application/json", `${only ? only.entry.id : "livro-da-casa"}.json`),
			importFile: () => new Promise((done) => {
				const f = document.createElement("input");
				f.type = "file"; f.accept = ".json";
				f.addEventListener("cancel", () => done(false));
				f.addEventListener("change", async () => {
					const r = importHouse(house(), f.files[0] ? await f.files[0].text() : "");
					if (r.added) await store(r.house);
					ui.notifications[r.bad.length ? "warn" : "info"](`${r.added} ${r.added === 1 ? "criação veio" : "criações vieram"} do arquivo.${r.bad.length ? ` Não entraram: ${r.bad.join("; ")}` : ""}`, { permanent: r.bad.length > 0 });
					done(r.added > 0);
				});
				f.click();
			}),
		});
		queueMicrotask(() => enhanceA11y(this.element));
	}
	async close(options) {
		if (state?.dirty && state.draft && !options?.force) {
			const x = state.draft;
			const go = await DialogV2.confirm({ window: { title: "Fechar sem salvar?" }, content: `<p>As mudanças em <strong>${esc(x.name)}</strong> ainda não foram salvas.${problemsOf(state.kind, x).length ? ` ${esc(problemsOf(state.kind, x)[0])}` : ""}</p>`, yes: { label: "Fechar sem salvar" }, no: { label: "Continuar editando", default: true }, rejectClose: false });
			if (!go) return this;
			Object.assign(state, { dirty: false, draft: null, id: "" });
		}
		return super.close(options);
	}
}
