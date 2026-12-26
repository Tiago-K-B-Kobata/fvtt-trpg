import { compareCombatants, groupInitiative } from "./acoes.js";

/** Combate do sistema: desempate do livro (p. 224) e, se o mestre ligar, um dado só para os inimigos. */
export const combatClass = (Base) => class Combat5e extends Base {
	_sortCombatants(a, b) { return compareCombatants(a, b); }

	async rollNPC(options = {}) {
		if (!game.settings.get("trpg", "groupInitiative")) return super.rollNPC(options);
		await groupInitiative(this, this.combatants.filter((c) => c.isNPC && c.initiative === null).map((c) => c.id));
		return this;
	}

	async rollAll(options = {}) {
		if (!game.settings.get("trpg", "groupInitiative")) return super.rollAll(options);
		await this.rollNPC(options);
		return super.rollAll(options);
	}
};

/**
 * Override the default Initiative formula to customize special behaviors of the system.
 * Apply advantage, proficiency, or bonuses where appropriate
 * Apply the dexterity score as a decimal tiebreaker if requested
 * See Combat._getInitiativeFormula for more detail.
 */
export const _getInitiativeFormula = function () {
	const actor = this.actor;
	if (!actor) return "1d20";
	const init = actor.system.skills?.init ?? {};

	// Construct initiative formula parts
	let nd = 1;
	let mods = "";
	if (actor.getFlag("trpg", "halflingLucky")) mods += "r1=1";
	if (actor.getFlag("trpg", "initiativeAdv")) {
		nd = 2;
		mods += "kh";
	}
	// Mesmo total que a ficha mostra em Iniciativa (treino, condições, níveis negativos, bônus manual)
	const total = Number.isFinite(Number(init.total)) ? Number(init.total) : (Number(init.mod) || 0) + (Number(init.prof) || 0) + (Number(init.bonus) || 0);
	const parts = [`${nd}d20${mods}`, total];
	// Bônus manual de Iniciativa com dado ("1d4") entra na rolagem, como em rolar a perícia
	const initBonus = String(actor.getFlag("trpg", "init.skill-bonus") ?? "").replace(/\s+/g, "");
	if (initBonus && !/^[+-]?\d+$/.test(initBonus)) parts.push(initBonus.replace(/^\+/, ""));

	// Optionally apply Dexterity tiebreaker
	const tiebreaker = game.settings.get("trpg", "initiativeDexTiebreaker");
	if (tiebreaker) parts.push(actor.system.abilities.dex.value / 100);
	return parts.filter((p) => p !== null).join(" + ");
};
