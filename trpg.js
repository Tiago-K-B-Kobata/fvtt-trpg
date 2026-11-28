/**
 * The DnD5e game system for Foundry Virtual Tabletop
 * A system for playing the fifth edition of the worlds most popular roleplaying game.
 * Author: Atropos
 * Software License: GNU GPLv3
 * Content License: https://media.wizards.com/2016/downloads/DND/SRD-OGL_V5.1.pdf
 * Repository: https://gitlab.com/foundrynet/dnd5e
 * Issue Tracker: https://gitlab.com/foundrynet/dnd5e/issues
 */

// Import Modules
import { _getInitiativeFormula } from "./module/combat.js";
import { TRPG } from "./module/config.js";
import { registerSystemSettings } from "./module/settings.js";
import { preloadHandlebarsTemplates } from "./module/templates.js";

// Import Documents
import Actor5e from "./module/actor/entity.js";
import Item5e from "./module/item/entity.js";
import { Token5e, TokenDocument5e } from "./module/token.js";

// Import Applications
import { injectActorSheet } from "./module/actor/sheets/base.js";
import ActorSheet5eCharacter from "./module/actor/sheets/character.js";
import ActorSheet5eNPC from "./module/actor/sheets/npc.js";
import AbilityUseDialog from "./module/apps/ability-use-dialog.js";
import ActorSheetFlags from "./module/apps/actor-flags.js";
import ActorMovementConfig from "./module/apps/movement-config.js";
import ActorSensesConfig from "./module/apps/senses-config.js";
import TraitSelector from "./module/apps/trait-selector.js";
import ItemSheet5e from "./module/item/sheet.js";
import AbilityTemplate from "./module/pixi/ability-template.js";

// Import Helpers
import ActiveEffect5e from "./module/active-effect.js";
import * as chat from "./module/chat.js";
import * as dice from "./module/dice.js";
import * as macros from "./module/macros.js";
import * as migrations from "./module/migration.js";

/* -------------------------------------------- */
/*  Foundry VTT Initialization                  */
/* -------------------------------------------- */

Hooks.once("init", function () {
	console.log(`TRPG | Iniciando o Sistema de Jogo TRPG`); //\n${TRPG.ASCII}

	// Create a namespace within the game global
	game.trpg = {
		applications: {
			AbilityUseDialog,
			ActorSheetFlags,
			ActorSheet5eCharacter,
			ActorSheet5eNPC,
			ItemSheet5e,
			TraitSelector,
			ActorMovementConfig,
			ActorSensesConfig,
		},
		canvas: {
			AbilityTemplate,
		},
		config: TRPG,
		dice: dice,
		entities: {
			Actor5e,
			Item5e,
			TokenDocument5e,
			Token5e,
		},
		macros: macros,
		migrations: migrations,
		rollItemMacro: macros.rollItemMacro,
	};

	// Record Configuration Values
	CONFIG.TRPG = TRPG;
	CONFIG.ActiveEffect.documentClass = ActiveEffect5e;
	CONFIG.Actor.documentClass = Actor5e;
	CONFIG.Item.documentClass = Item5e;
	CONFIG.Token.documentClass = TokenDocument5e;
	CONFIG.Token.objectClass = Token5e;
	CONFIG.time.roundTime = 6;

	CONFIG.Dice.DamageRoll = dice.DamageRoll;
	CONFIG.Dice.D20Roll = dice.D20Roll;

	// Register System Settings
	registerSystemSettings();

	// Patch Core Functions
	CONFIG.Combat.initiative.formula = "1d20 + @skills.init.mod + @skills.init.prof + @bonus";
	foundry.documents.Combatant.prototype._getInitiativeFormula = _getInitiativeFormula;

	// Register Roll Extensions
	CONFIG.Dice.rolls.push(dice.D20Roll);
	CONFIG.Dice.rolls.push(dice.DamageRoll);

	// Register sheet application classes
	const { DocumentSheetConfig } = foundry.applications.apps;
	DocumentSheetConfig.registerSheet(foundry.documents.Actor, "trpg", ActorSheet5eCharacter, {
		types: ["character"],
		makeDefault: true,
		label: "TRPG.SheetClassCharacter",
	});
	DocumentSheetConfig.registerSheet(foundry.documents.Actor, "trpg", ActorSheet5eNPC, {
		types: ["npc"],
		makeDefault: true,
		label: "TRPG.SheetClassNPC",
	});
	DocumentSheetConfig.registerSheet(foundry.documents.Item, "trpg", ItemSheet5e, {
		makeDefault: true,
		label: "TRPG.SheetClassItem",
	});

	// Preload Handlebars Templates
	return preloadHandlebarsTemplates();
});

/* -------------------------------------------- */
/*  Foundry VTT Setup                           */
/* -------------------------------------------- */

/**
 * This function runs after game data has been requested and loaded from the servers, so entities exist
 */
Hooks.once("i18nInit", function () {
	// Localize CONFIG objects once up-front
	const toLocalize = [
		"abilities",
		"abilityAbbreviations",
		"abilityActivationTypes",
		"abilityConsumptionTypes",
		"actorSizes",
		"alignments",
		"armorClasses",
		"armorProficiencies",
		"bab",
		"conditionTypes",
		"consumableTypes",
		"cover",
		"currencies",
		"damageResistanceTypes",
		"damageTypes",
		"distanceUnits",
		"equipmentTypes",
		"healingTypes",
		"itemActionTypes",
		"itemRarity",
		"languages",
		"limitedUsePeriods",
		"movementTypes",
		"movementUnits",
		"proficiencyLevels",
		"saves",
		"senses",
		"skills",
		"spellComponents",
		"spellLevels",
		"spellPreparationModes",
		"spellScalingModes",
		"spellSchools",
		"targetTypes",
		"timePeriods",
		"weaponProficiencies",
		"weaponProperties",
		"weaponTypes",
	];

	// Exclude some from sorting where the default order matters
	const noSort = [
		"abilities",
		"actorSizes",
		"alignments",
		"armorClasses",
		"armorProficiencies",
		"currencies",
		"distanceUnits",
		"movementUnits",
		"itemActionTypes",
		"itemRarity",
		"proficiencyLevels",
		"limitedUsePeriods",
		"spellComponents",
		"spellLevels",
		"spellPreparationModes",
		"weaponProficiencies",
		"weaponTypes",
	];

	// Localize and sort CONFIG objects
	for (let o of toLocalize) {
		const localized = Object.entries(CONFIG.TRPG[o]).map(([k, v]) => {
			if (v.label) v.label = game.i18n.localize(v.label);
			if (typeof v === "string") return [k, game.i18n.localize(v)];
			return [k, v];
		});
		if (!noSort.includes(o)) localized.sort((a, b) => (a[1].label ?? a[1]).localeCompare(b[1].label ?? b[1]));
		CONFIG.TRPG[o] = localized.reduce((obj, e) => {
			obj[e[0]] = e[1];
			return obj;
		}, {});
	}
});

/* -------------------------------------------- */

/**
 * Initialize hotbar handling and record the system version for a fresh world.
 */
Hooks.once("ready", function () {
	// Wait to register hotbar drop hook on ready so that modules could register earlier if they want to
	Hooks.on("hotbarDrop", (bar, data, slot) => {
		if (data.type === "Item" && data.uuid) {
			void macros.create5eMacro(data, slot).catch((error) => ui.notifications.error(error.message));
			return false;
		}
	});

	if (game.user.isGM && !game.settings.get("trpg", "systemMigrationVersion")) {
		return game.settings.set("trpg", "systemMigrationVersion", game.system.version);
	}
});

Hooks.on("renderChatMessageHTML", (message, html) => {
	chat.displayChatActionButtons(message, html);
	chat.highlightCriticalSuccessFailure(message, html);
	if (game.settings.get("trpg", "autoCollapseItemCards")) {
		html.querySelectorAll(".card-content").forEach((content) => { content.hidden = true; });
	}
	Item5e.chatListeners(html);
});
Hooks.on("getChatMessageContextOptions", chat.addChatMessageContextOptions);
Hooks.on("renderSettings", (app, html) => {
	const details = html.querySelector("#game-details");
	if (!details || details.querySelector("[data-trpg-publisher]")) return;
	const button = document.createElement("button");
	button.type = "button";
	button.dataset.trpgPublisher = "";
	button.textContent = "Jambô Editora";
	button.addEventListener("click", () => window.open("https://jamboeditora.com.br/"));
	details.append(button);
});
//Skill Bonus
Hooks.on("renderActorSheet", (app, html, data) => injectActorSheet(app, html, data));

// FIXME: This helper is needed for the vehicle sheet. It should probably be refactored.
Handlebars.registerHelper("getProperty", function (data, property) {
	return foundry.utils.getProperty(data, property);
});
