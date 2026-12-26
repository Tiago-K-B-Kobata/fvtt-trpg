/**
 * Define a set of template paths to pre-load
 * Pre-loaded templates are compiled and cached for fast access when rendering
 * @return {Promise}
 */
export const preloadHandlebarsTemplates = async function () {
	return foundry.applications.handlebars.loadTemplates([
		// Sheet bodies
		"systems/trpg/templates/actors/character-sheet.html",
		"systems/trpg/templates/actors/limited-sheet.html",
		"systems/trpg/templates/actors/npc-sheet.html",
		"systems/trpg/templates/items/backpack.html",
		"systems/trpg/templates/items/class.html",
		"systems/trpg/templates/items/consumable.html",
		"systems/trpg/templates/items/equipment.html",
		"systems/trpg/templates/items/feat.html",
		"systems/trpg/templates/items/loot.html",
		"systems/trpg/templates/items/spell.html",
		"systems/trpg/templates/items/tool.html",
		"systems/trpg/templates/items/weapon.html",

		// Shared Partials
		"systems/trpg/templates/actors/parts/active-effects.html",

		// Actor Sheet Partials
		"systems/trpg/templates/actors/parts/actor-traits.html",
		"systems/trpg/templates/actors/parts/actor-turn.html",
		"systems/trpg/templates/actors/parts/actor-inventory.html",
		"systems/trpg/templates/actors/parts/actor-features.html",
		"systems/trpg/templates/actors/parts/actor-spellbook.html",
		"systems/trpg/templates/actors/parts/actor-warnings.html",
		"systems/trpg/templates/actors/parts/actor-conditions.html",
		"systems/trpg/templates/actors/parts/actor-maneuvers.html",
		"systems/trpg/templates/actors/parts/actor-conditionals.html",
		"systems/trpg/templates/actors/parts/actor-custom-rolls.html",

		// Item Sheet Partials
		"systems/trpg/templates/items/parts/item-action.html",
		"systems/trpg/templates/items/parts/item-lasting.html",
		"systems/trpg/templates/items/parts/item-activation.html",
		"systems/trpg/templates/items/parts/item-media.html",
		"systems/trpg/templates/items/parts/item-description.html",
		"systems/trpg/templates/items/parts/item-mountable.html",
	]);
};
