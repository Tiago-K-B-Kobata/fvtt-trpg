import { enhanceA11y } from "../a11y.js";
import { ABILITY_PT, healAbilities, hurtAbilities } from "../dano-habilidade.js";
import { ailments, expose, fallDice, fromDisease, fromPoison, leaveEnvironment, springTrap, testEnvironment, testHazard, treat } from "../perigos.js";
import { abilityDamageHTML, bindHazards, newState } from "../perigos-ui.js";
import { poisonItem } from "../loja.js";
import { userTargets } from "../target-results.js";
import { loadLibrary } from "./wizard.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const ID = "trpg-hazards";
const num = (n) => Number(n) || 0;

/** O que a faixa e a janela mostram desta ficha. */
export function ailmentView(actor) {
	const clean = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => ABILITY_PT[k] && num(v) > 0).map(([k, v]) => [k, num(v)]));
	const f = actor.flags?.trpg ?? {};
	return { uuid: actor.uuid, name: actor.token?.name ?? actor.name, img: actor.token?.texture?.src ?? actor.img, damage: clean(f.abilityDamage), loss: clean(f.abilityLoss), hazards: ailments(actor).map((e) => ({ uuid: e.uuid, h: e.flags.trpg.hazard })) };
}

/** Botões da faixa: testar, tratar e tirar. */
export async function onHazardAct(act, uuid) {
	const fx = await fromUuid(uuid);
	if (!fx) return ui.notifications.info("Isso já acabou.");
	if (act === "test") return testHazard(fx);
	if (act === "drop") return fx.delete();
	// Quem trata: o token selecionado, senão o personagem do jogador, senão a própria pessoa (−5, p. 84)
	return treat(fx, globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character ?? fx.parent);
}

/** Janela "Dano de habilidade": digitar o que perdeu ou recuperou. */
export async function openAbilityDamage(actor) {
	const rows = Object.keys(ABILITY_PT).map((id) => { const a = actor.system.abilities[id]; return { id, value: num(a.left) + num(a.damage) + num(a.loss), damage: num(a.damage), loss: num(a.loss) }; });
	const next = await DialogV2.prompt({
		window: { title: `Dano de habilidade: ${actor.name}`, icon: "fas fa-heart-crack" }, classes: ["dnd5e", "trpg-config-app", "trpg-abdmg-app"], position: { width: 380 }, rejectClose: false,
		content: abilityDamageHTML(rows),
		ok: { label: "Salvar", icon: "fas fa-check", callback: (_e, b) => Object.fromEntries([...b.form.elements].filter((e) => /^(damage|loss)\./.test(e.name)).map((e) => [e.name, Math.max(0, Math.floor(num(e.value)))])) },
	});
	if (!next) return;
	for (const [kind, perm] of [["damage", false], ["loss", true]]) {
		const more = {};
		const less = {};
		for (const r of rows) { const d = next[`${kind}.${r.id}`] - r[kind]; if (d > 0) more[r.id] = d; if (d < 0) less[r.id] = -d; }
		if (Object.keys(less).length) await healAbilities(actor, less, { perm });
		if (Object.keys(more).length) { const r = await hurtAbilities(actor, more, { perm }); if (r.immune) ui.notifications.info(`${actor.name} é imune a dano de habilidade.`); }
	}
}

/** Perigos (só o mestre): armadilhas, venenos, doenças e ambiente nos alvos marcados. */
export default class Hazards extends ApplicationV2 {
	static DEFAULT_OPTIONS = {
		id: ID, classes: ["dnd5e", "trpg-config-app", "trpg-hazards-app"],
		window: { title: "Perigos", icon: "fas fa-skull-crossbones", resizable: true },
		position: { width: 780, height: 600 },
	};

	/** Abre ou traz para a frente. */
	static open() {
		const open = foundry.applications.instances?.get(ID);
		if (open) { open.bringToFront?.(); return open; }
		return new Hazards().render({ force: true });
	}

	async _prepareContext() { this.book = (await loadLibrary()).hazards; return {}; }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = `<div class="trpg-hz"></div>`; }

	_active() {
		const seen = new Map();
		for (const a of [...(canvas?.tokens?.placeables ?? []).map((t) => t.actor), ...game.actors.filter((x) => x.hasPlayerOwner)]) if (a && !seen.has(a.uuid)) seen.set(a.uuid, a);
		return [...seen.values()].map(ailmentView).filter((v) => v.hazards.length || Object.keys(v.damage).length || Object.keys(v.loss).length);
	}

	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		const book = this.book;
		this.view = bindHazards(this.element.querySelector(".trpg-hz"), book, (this.state ??= newState()), {
			targets: () => userTargets().map((t) => t.name),
			active: () => this._active(),
			go: (x, s) => {
				const t = userTargets();
				if (s.tab === "traps") return springTrap(t, x, { book });
				if (s.tab === "poisons") return expose(t, fromPoison(x));
				if (s.tab === "diseases") return expose(t, fromDisease(x));
				const formula = x.fall ? fallDice(s.height, s) : "";
				if (x.fall && !formula) return ui.notifications.info("Esta queda não causa dano.");
				return testEnvironment(t, x, x.options ? (x.options.some((o) => o.id === s.option) ? s.option : x.options[0].id) : "", { formula });
			},
			flask: async (x) => { const t = userTargets(); for (const k of t) await k.actor.createEmbeddedDocuments("Item", [poisonItem(x)]); ui.notifications.info(`${x.name}: um frasco para ${t.map((k) => k.name).join(", ")}.`); },
			leave: (x) => leaveEnvironment(userTargets(), x),
			hazard: onHazardAct,
			ability: async (uuid) => openAbilityDamage(await fromUuid(uuid)),
		});
		const later = foundry.utils.debounce(() => { this.view.refresh(); enhanceA11y(this.element); }, 60);
		this._hooks = ["targetToken", "updateActor", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "canvasReady"].map((h) => [h, Hooks.on(h, later)]);
		queueMicrotask(() => enhanceA11y(this.element));
	}

	_onClose(options) {
		super._onClose?.(options);
		for (const [h, id] of this._hooks ?? []) Hooks.off(h, id);
	}
}
