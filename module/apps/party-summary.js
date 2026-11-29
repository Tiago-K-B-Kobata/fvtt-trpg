import { partyRow } from "../party-summary.js";
import { enhanceA11y } from "../a11y.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Resumo do grupo (só o mestre): personagens dos jogadores e, com combate ativo, os demais combatentes.
 * Atualiza sozinho quando PV/PM, condições ou o combate mudam.
 */
export default class PartySummary extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		id: "trpg-party-summary",
		classes: ["dnd5e", "trpg-config-app", "trpg-party-app"],
		tag: "div",
		window: { title: "Resumo do grupo", icon: "fas fa-users", resizable: true },
		position: { width: 760, height: "auto" },
	};

	static PARTS = { main: { template: "systems/trpg/templates/apps/party-summary.html", scrollable: [".trpg-party"] } };

	/** Abre (ou traz para frente) a janela. */
	static open() {
		const open = foundry.applications.instances?.get("trpg-party-summary");
		if (open) {
			open.bringToFront?.();
			return open;
		}
		return new PartySummary().render({ force: true });
	}

	async _prepareContext() {
		const combat = game.combat?.started ? game.combat : null;
		const now = { round: combat?.round, turn: combat?.turn };
		// Token desvinculado de personagem no combate: usa o ator do token (PV de verdade na cena)
		const synth = new Map();
		for (const cb of combat?.combatants ?? []) {
			if (!cb.actor || !cb.token || cb.token.actorLink) continue;
			if (!synth.has(cb.actor.id)) synth.set(cb.actor.id, []);
			synth.get(cb.actor.id).push(cb.actor);
		}
		const pcs = game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner).flatMap((a) => synth.get(a.id) ?? [a]);
		const pcIds = new Set(pcs.map((a) => a.id));
		const others = [];
		const seen = new Set();
		for (const cb of combat?.combatants ?? []) {
			const a = cb.actor;
			if (!a || pcIds.has(a.id) || seen.has(a.uuid)) continue;
			seen.add(a.uuid);
			others.push(a);
		}
		const sections = [{ label: "Personagens dos jogadores", rows: pcs.map((a) => partyRow(a, now)), empty: "Nenhum personagem com jogador dono." }];
		if (combat) sections.push({ label: `No combate (rodada ${combat.round})`, rows: others.map((a) => partyRow(a, now)), empty: "Nenhum outro combatente." });
		return { sections };
	}

	_onRender(context, options) {
		queueMicrotask(() => enhanceA11y(this.element)); // teclado e leitor de tela
		super._onRender?.(context, options);
		for (const btn of this.element.querySelectorAll("[data-open-actor]")) {
			btn.addEventListener("click", async () => (await fromUuid(btn.dataset.openActor))?.sheet?.render({ force: true }));
		}
		if (!this._hooks) {
			const refresh = foundry.utils.debounce(() => this.rendered && this.render(), 150);
			this._hooks = ["updateActor", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "updateCombat", "createCombatant", "deleteCombatant", "deleteCombat"].map((h) => [h, Hooks.on(h, refresh)]);
		}
	}

	async close(options) {
		for (const [h, id] of this._hooks ?? []) Hooks.off(h, id);
		this._hooks = null;
		return super.close(options);
	}
}
