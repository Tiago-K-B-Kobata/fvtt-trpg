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
import Reveal, { bindKnown, GroupBook, hideKnowledgeRoll, onKnowledgeRoll } from "./module/apps/conhecimento.js";
import { forgetNotes } from "./module/notas-mestre.js";
import Treasure from "./module/apps/tesouro.js";
import Automations from "./module/apps/automacoes.js";
import HouseBook from "./module/apps/casa.js";
import Journey from "./module/apps/jornada.js";
import Lookup from "./module/apps/consulta.js";
import { warnModules } from "./module/modulos.js";
Hooks.once("ready", () => void warnModules().catch((err) => console.error("TRPG | módulos", err)));
import { bindMap } from "./module/mapa.js";
Hooks.once("setup", bindMap);
import { bindMedia } from "./module/midia.js";
Hooks.once("setup", bindMedia);
Hooks.once("init", () => game.settings.registerMenu("trpg", "automations", { name: "Automações", label: "Abrir", hint: "Tudo o que o sistema faz sozinho, numa tela só, com liga e desliga e três modos: Manual, Assistido e Automático.", icon: "fas fa-gears", type: Automations, restricted: true }));
import Bestiary, { onDropCreature } from "./module/apps/criaturas.js";
Hooks.on("dropCanvasData", onDropCreature);
import { restPowers } from "./module/poderes.js";
import { _getInitiativeFormula, combatClass } from "./module/combat.js";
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
import { currentIcon } from "./module/icones-antigos.js";
import PartySummary from "./module/apps/party-summary.js";
import { bindAllyCard, followOwner, refreshOwner } from "./module/aliados-mesa.js";
import { shapeGone, shapeOnStatus } from "./module/forma.js";
import { statusEffectList, sweepExpired, tickConditions } from "./module/condition-effects.js";
import { bindVitals, tickVitals } from "./module/defesas.js";
import { markWaiting, refreshTurnBars } from "./module/turno-barra.js";
import { bindUndo } from "./module/desfazer.js";
import { bindReroll } from "./module/repetir.js";
import { bindConcentration, concentrationGone, magicGone } from "./module/magia-ativa.js";
import { summonFell, summonGone } from "./module/invocar.js";
import { bindRide } from "./module/montado.js";
import { effectGone } from "./module/habilidade-ativa.js";
import { afterUpdate, beforeItem, beforeUpdate, combatEnded, itemCreated, itemDeleted, itemUpdated, noteDiary } from "./module/diario.js";
import SheetCopies from "./module/apps/copias.js";
import { onReadyUpdate } from "./module/copias.js";
import { openImport } from "./module/ficha-arquivo.js";
import { openSpellBuilder } from "./module/apps/spell-builder.js";
import { bindActiveSpell, tickActive } from "./module/active-spell.js";
import { bindDotTick, tickDots } from "./module/dot.js";
import { restHazards, tickHazards } from "./module/perigos.js";
import Hazards from "./module/apps/perigos.js";
import { bindTargetResults, onSocket } from "./module/target-results.js";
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
		openWorkshop: () => HouseBook.open(), // macro: game.trpg.openWorkshop()
		openRules: (q) => Lookup.open(q), // macro: game.trpg.openRules()
		openJourney: () => Journey.open(), // macro: game.trpg.openJourney()
		openAutomations: () => Automations.open(), // macro: game.trpg.openAutomations()
		openKnown: () => GroupBook.open(), // macro: game.trpg.openKnown() (Bestiário do grupo)
		reveal: (actor) => Reveal.open(actor),
		openBestiary: () => Bestiary.open(), // macro: game.trpg.openBestiary()
		openTreasure: () => Treasure.open(), // macro: game.trpg.openTreasure() (jogador: baú do grupo)
		openHazards: () => Hazards.open(), // macro: game.trpg.openHazards()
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
		fatigado: "icons/svg/downgrade.svg", inconsciente: "icons/svg/unconscious.svg", incorporeo: "icons/svg/mystery-man.svg", indefeso: "icons/svg/sleep.svg", investida: "icons/svg/wingfoot.svg",
		invisivel: "icons/svg/invisible.svg", lento: "icons/svg/frozen.svg", montado: "icons/svg/pawprint.svg", ofuscado: "icons/svg/sun.svg",
		paralisado: "icons/svg/paralysis.svg", pasmo: "icons/svg/silenced.svg", sangrando: "icons/svg/blood.svg",
		surdo: "icons/svg/deaf.svg", surpreendido: "icons/svg/upgrade.svg",
	};
	CONFIG.statusEffects = statusEffectList(CONFIG.statusEffects, CONDITIONS, conditionIcons);

	CONFIG.Dice.DamageRoll = dice.DamageRoll;
	CONFIG.Dice.D20Roll = dice.D20Roll;

	// Register System Settings
	registerSystemSettings();
	game.settings.registerMenu("trpg", "sheetCopies", { name: "Cópias das fichas", label: "Abrir cópias", hint: "Guardar uma cópia de todas as fichas, ou voltar uma ficha a uma cópia. O sistema guarda uma sozinho antes de cada atualização.", icon: "fas fa-copy", type: SheetCopies, restricted: true });

	// Patch Core Functions
	CONFIG.Combat.initiative.formula = "1d20 + @skills.init.total";
	foundry.documents.Combatant.prototype._getInitiativeFormula = _getInitiativeFormula;
	CONFIG.Combat.documentClass = combatClass(CONFIG.Combat.documentClass);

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
	// Cartões só do mestre (CA, RD/RE) pedidos pelos jogadores
	game.socket.on("system.trpg", onSocket);
	// Wait to register hotbar drop hook on ready so that modules could register earlier if they want to
	Hooks.on("hotbarDrop", (bar, data, slot) => {
		if (data.type === "Item" && data.uuid) {
			void macros.create5eMacro(data, slot).catch((error) => ui.notifications.error(error.message));
			return false;
		}
	});

	void onReadyUpdate().then((report) => report && SheetCopies.open(report)).catch((err) => console.error("TRPG | atualização", err));
});

Hooks.on("renderChatMessageHTML", (message, html) => {
	chat.displayChatActionButtons(message, html);
	chat.highlightCriticalSuccessFailure(message, html);
	if (game.settings.get("trpg", "autoCollapseItemCards")) {
		html.querySelectorAll(".card-content").forEach((content) => { content.hidden = true; });
	}
	Item5e.chatListeners(html);
	bindTargetResults(html, message);
	bindDotTick(html, message);
	bindActiveSpell(html);
	bindKnown(html);
	bindVitals(html);
	bindUndo(html, message);
	bindReroll(html, message);
	bindRide(html);
	bindConcentration(html);
	bindAllyCard(html);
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

for (const h of ["updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant"]) Hooks.on(h, refreshTurnBars);
Hooks.on("renderCombatTracker", markWaiting);
Hooks.on("updateCombat", tickConditions);
Hooks.on("updateWorldTime", sweepExpired); // v14: efeito vencido só fica marcado, não some sozinho
Hooks.on("updateActor", followOwner);
for (const h of ["createActor", "updateActor", "deleteActor"]) Hooks.on(h, refreshOwner);
for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, (item) => item.parent && refreshOwner(item.parent));
// Diário automático do personagem
for (const [h, fn] of Object.entries({ preUpdateActor: beforeUpdate, updateActor: afterUpdate, createItem: itemCreated, deleteItem: itemDeleted, preUpdateItem: beforeItem, updateItem: itemUpdated, deleteCombat: combatEnded })) Hooks.on(h, fn);
Hooks.on("restCompleted", (actor, result) => result?.longRest && noteDiary(actor, { k: "rest" }));
Hooks.on("deleteActiveEffect", effectGone);
Hooks.on("deleteActiveEffect", shapeGone);
Hooks.on("createActiveEffect", shapeOnStatus);
Hooks.on("deleteActiveEffect", magicGone);
Hooks.on("deleteActiveEffect", concentrationGone);
Hooks.on("deleteActiveEffect", summonGone);
Hooks.on("updateActor", summonFell);
Hooks.on("updateCombat", tickVitals);
Hooks.on("updateCombat", tickDots);
Hooks.on("updateCombat", tickHazards);
Hooks.on("restCompleted", (actor, result) => { if (result?.longRest && result?.newDay) void restHazards(actor).catch((err) => console.error("TRPG | perigos no descanso", err)); });
Hooks.on("updateCombat", tickActive);
Hooks.on("restCompleted", (actor, result) => { if (result?.newDay) void restPowers(actor).catch((err) => console.error("TRPG | poderes no descanso", err)); });

// Lista do compêndio: troca a imagem dos ícones apagados do sistema (os itens abertos já vêm certos, ver Item5e.migrateData)
Hooks.on("renderCompendium", (app, html) => {
	const root = html instanceof HTMLElement ? html : html?.[0];
	for (const img of root?.querySelectorAll("img") ?? []) {
		for (const attr of ["src", "data-src"]) {
			const path = img.getAttribute(attr)?.replace(/^\//, "");
			if (path && currentIcon(path) !== path) img.setAttribute(attr, currentIcon(path));
		}
	}
});

// Botão "Montar magia" na aba Itens (só o mestre)
Hooks.on("renderItemDirectory", (app, html) => {
	if (!game.user.isGM) return;
	const root = html instanceof HTMLElement ? html : html?.[0];
	const where = root?.querySelector(".header-actions") ?? root?.querySelector(".directory-header");
	if (!where || root.querySelector("[data-trpg-montador]")) return;
	const btn = document.createElement("button");
	btn.type = "button";
	btn.dataset.trpgMontador = "1";
	btn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> Montar magia';
	btn.addEventListener("click", () => openSpellBuilder());
	where.append(btn);
	const shop = document.createElement("button");
	shop.type = "button";
	shop.innerHTML = '<i class="fas fa-hammer" aria-hidden="true"></i> Oficina do mestre';
	shop.title = "Criar raças, classes, talentos, itens e criaturas da casa";
	shop.addEventListener("click", () => HouseBook.open());
	where.append(shop);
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
	const bt = document.createElement("button");
	bt.type = "button";
	bt.innerHTML = '<i class="fas fa-dragon" aria-hidden="true"></i> Bestiário';
	bt.title = "Criaturas dos livros: ler, abrir a ficha e pôr no mapa";
	bt.addEventListener("click", () => Bestiary.open());
	where.append(bt);
	const hz = document.createElement("button");
	hz.type = "button";
	hz.innerHTML = '<i class="fas fa-skull-crossbones" aria-hidden="true"></i> Perigos';
	hz.title = "Armadilhas, venenos, doenças, quedas, fogo…";
	hz.addEventListener("click", () => Hazards.open());
	where.append(hz);
	const tr = document.createElement("button");
	tr.type = "button";
	tr.innerHTML = '<i class="fas fa-gem" aria-hidden="true"></i> Tesouro';
	tr.title = "Sortear, revisar e dividir o tesouro; baú do grupo";
	tr.addEventListener("click", () => Treasure.open());
	where.append(tr);
	const jo = document.createElement("button");
	jo.type = "button";
	jo.innerHTML = '<i class="fas fa-route" aria-hidden="true"></i> Jornada';
	jo.title = "Viagem, clima, eventos, custo de vida e testes longos";
	jo.addEventListener("click", () => Journey.open());
	where.append(jo);
	const load = document.createElement("button");
	load.type = "button";
	load.innerHTML = '<i class="fas fa-file-import" aria-hidden="true"></i> Importar ficha';
	load.addEventListener("click", () => openImport());
	where.append(load);
});

// Esconder a vida ou mudar a permissão refaz a barra na hora
Hooks.on("updateActor", (actor, changed) => { if (changed.ownership || "hideHp" in (changed.flags?.trpg ?? {})) for (const t of actor.getActiveTokens()) t.drawBars(); });
Hooks.on("deleteActor", (actor) => void forgetNotes(actor).catch((err) => console.error("TRPG | notas do mestre", err)));
Hooks.on("preCreateChatMessage", hideKnowledgeRoll);
Hooks.on("createChatMessage", (message) => void onKnowledgeRoll(message).catch((err) => console.error("TRPG | conhecimento", err)));
Hooks.on("deleteItem", (item, _options, userId) => item.type === "feat" && void import("./module/apps/compendio.js").then((m) => m.takeBack(item, userId)).catch((err) => console.error("TRPG | talento apagado", err)));
