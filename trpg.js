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
import { CONDITIONS } from "./module/rules.js";
import { applyTrpgThemeSettings, registerSystemSettings } from "./module/settings.js";
import { preloadHandlebarsTemplates } from "./module/templates.js";

// Import Documents
import Actor5e from "./module/actor/entity.js";
import Item5e from "./module/item/entity.js";
import { Token5e, TokenDocument5e } from "./module/token.js";

// Import Applications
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
import PartySummary from "./module/apps/party-summary.js";
import { durationCombat, durationData, durationOf, roundsStatus } from "./module/combat-rules.js";
import { bindTargetResults } from "./module/target-results.js";
import * as dice from "./module/dice.js";
import * as macros from "./module/macros.js";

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
		openPartySummary: () => PartySummary.open(), // macro: game.trpg.openPartySummary()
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

	// Condições de Tormenta (p. 239) como efeitos de status: aparecem no token e no menu do token,
	// e Actor5e.prepareDerivedData aplica as penalidades (module/rules.js → CONDITIONS).
	// Só ícones da lista padrão de status do Foundry (icons/svg/*). Provisórios: o mestre pode trocar aqui.
	const conditionIcons = {
		abalado: "icons/svg/terror.svg", agarrado: "icons/svg/net.svg", apavorado: "icons/svg/lightning.svg",
		atordoado: "icons/svg/daze.svg", caido: "icons/svg/falling.svg", cego: "icons/svg/blind.svg",
		confuso: "icons/svg/biohazard.svg", desprevenido: "icons/svg/target.svg", enjoado: "icons/svg/poison.svg",
		enredado: "icons/svg/acid.svg", exausto: "icons/svg/degen.svg", fascinado: "icons/svg/eye.svg",
		fatigado: "icons/svg/downgrade.svg", inconsciente: "icons/svg/unconscious.svg", indefeso: "icons/svg/sleep.svg",
		invisivel: "icons/svg/invisible.svg", lento: "icons/svg/frozen.svg", ofuscado: "icons/svg/sun.svg",
		paralisado: "icons/svg/paralysis.svg", pasmo: "icons/svg/silenced.svg", sangrando: "icons/svg/blood.svg",
		surdo: "icons/svg/deaf.svg", surpreendido: "icons/svg/upgrade.svg",
	};
	const dead = CONFIG.statusEffects.find((s) => s.id === "dead");
	CONFIG.statusEffects = [
		...(dead ? [dead] : []),
		...Object.entries(CONDITIONS).map(([id, c]) => ({ id, name: c.label, img: conditionIcons[id] ?? "icons/svg/aura.svg" })),
	];

	CONFIG.Dice.DamageRoll = dice.DamageRoll;
	CONFIG.Dice.D20Roll = dice.D20Roll;

	// Register System Settings
	registerSystemSettings();

	// Patch Core Functions
	CONFIG.Combat.initiative.formula = "1d20 + @skills.init.total";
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
		"toolTypes",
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
	applyTrpgThemeSettings();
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
	bindTargetResults(html, message);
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

// FIXME: This helper is needed for the vehicle sheet. It should probably be refactored.
Handlebars.registerHelper("getProperty", function (data, property) {
	return foundry.utils.getProperty(data, property);
});

/* -------------------------------------------- */
/*  Condições com duração em rodadas            */
/* -------------------------------------------- */

// A cada rodada/turno: condição com N rodadas aplicada fora do combate passa a contar; a que completou sai e avisa.
const _trpgEnding = new Set(); // efeitos sendo removidos (o hook pode disparar de novo antes de terminar)
Hooks.on("updateCombat", async (combat, changed) => {
	if (!game.users.activeGM?.isSelf) return;
	if (!("round" in changed || "turn" in changed) || !combat.started) return;
	const now = { round: combat.round, turn: combat.turn };
	const seen = new Set();
	for (const cb of combat.combatants) {
		const actor = cb.actor;
		if (!actor || seen.has(actor.uuid)) continue;
		seen.add(actor.uuid);
		for (const fx of [...actor.effects]) {
			const d = durationOf(fx);
			if (!(d.rounds > 0) || _trpgEnding.has(fx.uuid)) continue;
			const fxCombat = durationCombat(fx);
			// Sem início, ou veio de outro combate: a contagem começa neste
			if (d.startRound === null || (fxCombat && fxCombat !== combat.id)) {
				await fx.update(durationData(d.rounds, combat));
				continue;
			}
			if (!roundsStatus(d, now).expired) continue;
			const name = fx.name;
			_trpgEnding.add(fx.uuid);
			try {
				await fx.delete();
			} catch (err) {
				console.warn("TRPG | não removeu a condição vencida", err);
				continue;
			} finally {
				_trpgEnding.delete(fx.uuid);
			}
			await foundry.documents.ChatMessage.create({
				// NPC: aviso só para o mestre (não revela inimigo escondido)
				...(actor.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }),
				speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
				content: `<p><i class="fas fa-hourglass-end"></i> <strong>${foundry.utils.escapeHTML(name)}</strong> terminou em <strong>${foundry.utils.escapeHTML(actor.name)}</strong> (${d.rounds} rodada${d.rounds > 1 ? "s" : ""}).</p>`,
			});
		}
	}
});

/* -------------------------------------------- */
/*  Resumo do grupo (botão na aba Atores, só o mestre) */
/* -------------------------------------------- */
Hooks.on("renderActorDirectory", (app, html) => {
	if (!game.user.isGM) return;
	const root = html instanceof HTMLElement ? html : html?.[0];
	if (!root || root.querySelector("[data-trpg-party]")) return;
	const where = root.querySelector(".header-actions") ?? root.querySelector(".directory-header");
	if (!where) return;
	const btn = document.createElement("button");
	btn.type = "button";
	btn.dataset.trpgParty = "1";
	btn.className = "trpg-party-open";
	btn.innerHTML = '<i class="fas fa-users" aria-hidden="true"></i> Resumo do grupo';
	btn.addEventListener("click", () => PartySummary.open());
	where.append(btn);
});
