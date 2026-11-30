import ActiveEffect5e from "../../active-effect.js";
import { enhanceA11y, widenForScale } from "../../a11y.js";
import { durationData, durationOf, roundsStatus } from "../../combat-rules.js";
import ActorArmorConfig from "../../apps/actor-armor.js";
import ActorSheetFlags from "../../apps/actor-flags.js";
import ActorTypeConfig from "../../apps/actor-type.js";
import ActorMovementConfig from "../../apps/movement-config.js";
import ProficiencySelector from "../../apps/proficiency-selector.js";
import PropertyAttribution from "../../apps/property-attribution.js";
import ActorSensesConfig from "../../apps/senses-config.js";
import ForgeApp from "../../apps/forge.js";
import SpellCompendium from "../../apps/spell-compendium.js";
import TraitSelector from "../../apps/trait-selector.js";
import { confirmDelete } from "../../confirm-delete.js";
import { bindHeaderMode } from "../../header-mode.js";
import { CONDITIONS, flagList, hasDice, sizeModifiers, spellCost } from "../../rules.js";
import Item5e from "../../item/entity.js";
import Actor5e from "../entity.js";

/**
 * Extend the basic ActorSheet class to suppose system-specific logic and functionality.
 * This sheet is an Abstract layer which is not used.
 * @extends {ActorSheet}
 */
export default class ActorSheet5e extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2) {
	constructor(...args) {
		super(...args);

		/**
		 * Track the set of item filters which are applied
		 * @type {Set}
		 */
		this._filters = {
			inventory: new Set(),
			spellbook: new Set(),
			features: new Set(),
			effects: new Set(),
		};
	}

	/* -------------------------------------------- */

	/** @override */
	static DEFAULT_OPTIONS = { classes: ["dnd5e", "sheet", "actor", "trpg-modern"], form: { submitOnChange: true } };
	static PARTS = {
		sheet: {
			template: "systems/trpg/templates/sheet-body.html",
			scrollable: [".inventory-list", ".skills-grid-scroll", ".combat-main-pane"],
		},
	};
	static TABS = { primary: { initial: "attributes", tabs: ["attributes", "skills", "inventory", "features", "spellbook", "effects", "biography"].map((id) => ({ id })) } };

	/* -------------------------------------------- */

	/**
	 * A set of item types that should be prevented from being dropped on this type of actor sheet.
	 * @type {Set<string>}
	 */
	static unsupportedItemTypes = new Set();

	/* -------------------------------------------- */

	/** @override */
	get template() {
		if (!game.user.isGM && this.actor.limited) return "systems/trpg/templates/actors/limited-sheet.html";
		return `systems/trpg/templates/actors/${this.actor.type}-sheet.html`;
	}

	/* -------------------------------------------- */

	/** @override */
	async _prepareContext(options) {
		// Basic data
		let isOwner = this.actor.isOwner;
		const rollData = this.actor.getRollData.bind(this.actor);
		const context = {
			...await super._prepareContext(options),
			sheetTemplate: this.template,
			owner: isOwner,
			limited: this.actor.limited,
			options: this.options,
			editable: this.isEditable,
			cssClass: isOwner ? "editable" : "locked",
			isCharacter: this.actor.type === "character",
			isNPC: this.actor.type === "npc",
			config: CONFIG.TRPG,
			rollData: this.actor.getRollData.bind(this.actor),
		};
		const labels = (context.labels = this.actor.labels || {});

		// The Actor's data
		const source = this.actor.toObject();
		const actorData = this.actor.toObject(false);
		context.actor = actorData;
		context.system = actorData.system;

		// Owned Items
		context.items = actorData.items;
		for (let i of context.items) {
			const item = this.actor.items.get(i._id);
			i.labels = item.labels;
		}
		context.items.sort((a, b) => (a.sort || 0) - (b.sort || 0));

		// Labels and filters
		context.filters = this._filters;

		// Currency Labels
		labels.currencies = Object.entries(CONFIG.TRPG.currencies).reduce((obj, [k, c]) => {
			obj[k] = c.label;
			return obj;
		}, {});

		// Ability Scores (with Temporary delta)
		for (let [a, abl] of Object.entries(actorData.system.abilities)) {
			abl.icon = this._getProficiencyIcon(abl.proficient);
			abl.hover = CONFIG.TRPG.proficiencyLevels[abl.proficient];
			abl.label = CONFIG.TRPG.abilities[a];
			abl.abbr = (CONFIG.TRPG.abilityAbbreviations[a] || a).toLocaleUpperCase();
			abl.baseProf = source.system.abilities[a].proficient;
			const rawTemp = actorData.flags?.trpg?.abilityTemp?.[a];
			abl.temp = rawTemp !== undefined && rawTemp !== 0 && rawTemp !== "0" ? rawTemp : "";
			abl.tempNum = parseInt(rawTemp) || 0;
			abl.isBuff = abl.tempNum > 0;
			abl.isPenalty = abl.tempNum < 0;
		}

		// Saving Throws (Tormenta RPG: 1/2 Level + Ability Mod + Outros)
		const saveAbbrMap = { fortitude: "FORT", reflex: "REF", will: "VON" };
		for (let [a, save] of Object.entries(actorData.system.saves)) {
			save.label = CONFIG.TRPG.saves[a] || CONFIG.TRPG.abilities[a];
			save.abbr = saveAbbrMap[a] || a.slice(0, 4).toLocaleUpperCase();
			save.baseHalfMod = (save.prof || 0) + (save.mod || 0);
		}

		// Vital percentages & Combat Attack Summary (Tormenta RPG size modifiers + external bonuses + negative levels)
		const hpCur = Number(actorData.system.attributes.hp?.value) || 0;
		// Barra considera o máximo temporário (tempmax), como o token e a cura já faziam
		const hpMax = Math.max(1, (Number(actorData.system.attributes.hp?.max) || 0) + (Number(actorData.system.attributes.hp?.tempmax) || 0));
		const mpCur = Number(actorData.system.attributes.mp?.value) || 0;
		const mpMax = Math.max(1, (Number(actorData.system.attributes.mp?.max) || 0) + (Number(actorData.system.attributes.mp?.tempmax) || 0));
		context.hpPct = Math.clamp(Math.round((hpCur / hpMax) * 100), 0, 100);
		context.mpPct = Math.clamp(Math.round((mpCur / mpMax) * 100), 0, 100);
		// PV negativos (regra da mesa): selo no cartão de PV
		const hpSt = actorData.system.attributes.hp ?? {};
		context.hpState = hpSt.state === "morto" || hpSt.state === "negativo" ? hpSt.state : "";
		context.hpStateLabel = hpSt.state === "morto" ? "Morto" : hpSt.state === "negativo" ? `Morre em ${hpSt.deathAt}` : "";
		context.hpStateHint = hpSt.state === "morto"
			? `Chegou a ${hpSt.deathAt} PV (metade dos PV máximos, negativo): morto.`
			: `PV 0 ou menos: ainda pode ser curado. Morre ao chegar a ${hpSt.deathAt} PV.`;

		const negLevels = Math.max(0, parseInt(actorData.flags?.trpg?.negativeLevels) || 0);
		context.negativeLevels = negLevels;
		const babBonusRaw = actorData.flags?.trpg?.babBonus ?? "";
		const meleeBonusRaw = actorData.system.bonuses?.mwak?.attack ?? "";
		const rangedBonusRaw = actorData.system.bonuses?.rwak?.attack ?? "";
		context.babBonus = babBonusRaw !== 0 && babBonusRaw !== "0" ? babBonusRaw : "";
		context.meleeBonus = meleeBonusRaw;
		context.rangedBonus = rangedBonusRaw;

		// Mesmos números que Item5e.getAttackToHit soma na rolagem (tamanho p. 230, condições p. 239)
		const sizeMods = actorData.system.attributes.sizeMods ?? sizeModifiers(actorData.system.traits?.size);
		const condMods = actorData.system.attributes.conditionMods ?? {};
		const sizeMod = Number(sizeMods.attack) || 0;
		const babTotal = Number(actorData.system.attributes.bab?.total) || 0;
		const babBase = Number(actorData.system.attributes.bab?.base ?? babTotal) || 0;
		const strMod = Number(actorData.system.abilities.str?.mod) || 0;
		const dexMod = Number(actorData.system.abilities.dex?.mod) || 0;
		const meleeExtra = parseInt(meleeBonusRaw) || 0;
		const rangedExtra = parseInt(rangedBonusRaw) || 0;
		const condAtk = Number(condMods.attack) || 0;
		context.combatSummary = {
			babBase,
			bab: babTotal,
			sizeMod,
			strMod,
			dexMod,
			condAtk,
			meleeTotal: babTotal + strMod + sizeMod + meleeExtra + condAtk + (Number(condMods.melee) || 0) - negLevels,
			rangedTotal: babTotal + dexMod + sizeMod + rangedExtra + condAtk + (Number(condMods.ranged) || 0) - negLevels,
			pda: Number(actorData.system.attributes.penalidadeArmadura) || 0,
		};

		// Condições ativas (ícones no cabeçalho) e lista completa para ligar/desligar
		const statuses = this.actor.statuses ?? new Set();
		context.conditionList = Object.entries(CONDITIONS).map(([id, c]) => {
			const fx = CONFIG.statusEffects.find((s) => s.id === id);
			return { id, label: c.label, notes: c.notes ?? "", img: fx?.img ?? "icons/svg/aura.svg", active: statuses.has(id) };
		});
		context.activeConditions = context.conditionList.filter((c) => c.active);
		// Duração em rodadas: quantas faltam (etiqueta "Atordoado · 2")
		const combat = game.combat;
		for (const c of context.activeConditions) {
			const fx = this.actor.effects?.find?.((e) => e.statuses?.has?.(c.id));
			const dur = durationOf(fx);
			const st = roundsStatus(dur, { round: combat?.round, turn: combat?.turn });
			if (st.left) {
				c.roundsLeft = st.left;
				c.roundsHint = dur.startRound === null ? `${st.left} rodada(s); começa a contar no combate` : `faltam ${st.left} rodada(s)`;
			}
		}

		// Manobras (aba Combate)
		const abbr = CONFIG.TRPG.abilityAbbreviations;
		context.maneuverGeneral = actorData.flags?.trpg?.maneuvers?.general ?? "";
		context.maneuvers = Object.entries(CONFIG.TRPG.maneuvers).map(([id, label]) => {
			const m = this.actor.getManeuver(id);
			const own = actorData.flags?.trpg?.maneuvers?.[id] ?? {};
			return { id, label, ability: m.ability, abilityAbbr: (abbr[m.ability] || m.ability).toLocaleUpperCase(), bonus: own.bonus ?? "", total: m.total, isFeint: m.isFeint };
		});
		context.abilityOptions = Object.fromEntries(Object.keys(CONFIG.TRPG.abilities).map((k) => [k, (abbr[k] || k).toLocaleUpperCase()]));

		// Condicionais (aba Combate): lista + alvos possíveis (gerais, cada perícia, cada manobra)
		// CD não tem janela de rolagem: condicional de CD vale sempre (a ficha mostra isso no lugar da caixa "Sempre")
		context.conditionals = flagList(actorData.flags?.trpg?.conditionals).map((c) => ({ ...c, isDC: String(c.target ?? "").startsWith("dc") }));
		context.conditionalTargets = {
			...CONFIG.TRPG.conditionalTargets,
			...Object.fromEntries(Object.entries(CONFIG.TRPG.spellSchools).map(([id, l]) => [`dc.school.${id}`, `CD: magias de ${game.i18n.localize(l)}`])),
			...Object.fromEntries(Object.entries(CONFIG.TRPG.maneuvers).map(([id, l]) => [`maneuver.${id}`, `Manobra: ${l}`])),
			...Object.fromEntries(Object.entries(CONFIG.TRPG.skills).sort((a, b) => String(a[1]).localeCompare(String(b[1]), "pt-BR")).map(([id, l]) => [`skill.${id}`, `Perícia: ${l}`])),
		};

		// Rolagens personalizadas (fim da aba Perícias): tipo perícia ou fórmula livre
		context.customRolls = flagList(actorData.flags?.trpg?.customRolls).map((r) => ({
			...r,
			isFormula: r.type === "formula",
			abilityAbbr: (abbr[r.ability || "str"] || r.ability || "").toLocaleUpperCase(),
			total: r.type === "formula" ? null : this.actor.getCustomRollTotal?.(r),
		}));

		context.customRollTypes = { skill: "Tipo perícia", formula: "Fórmula livre" };

		// Recursos extras (além dos dois do sistema), com botão +
		context.extraResources = flagList(actorData.flags?.trpg?.extraResources);

		// Skills + Categorized Skill Groups (15 Basic, 11 Knowledge, 14 Craft)
		const skillGroups = {
			basic: { skills: [], trainedCount: 0 },
			knowledge: { skills: [], trainedCount: 0 },
			craft: { skills: [], trainedCount: 0 },
		};
		if (actorData.system.skills) {
			for (let [s, skl] of Object.entries(actorData.system.skills)) {
				skl.key = s;
				skl.ability = CONFIG.TRPG.abilityAbbreviations[skl.ability];
				skl.icon = this._getProficiencyIcon(skl.value);
				skl.hover = CONFIG.TRPG.proficiencyLevels[skl.value];
				skl.label = CONFIG.TRPG.skills[s];
				skl.baseValue = source.system.skills[s].value;
				const bucket = s.startsWith("con") ? "knowledge" : (s.startsWith("ofi") ? "craft" : "basic");
				skillGroups[bucket].skills.push(skl);
				if (skl.value > 0) skillGroups[bucket].trainedCount++;
			}
			for (const grp of Object.values(skillGroups)) {
				grp.skills.sort((a, b) => String(a.label || "").localeCompare(String(b.label || ""), "pt-BR"));
				grp.hasTrained = grp.trainedCount > 0;
			}
		}
		context.skillGroups = skillGroups;
		context.deity = actorData.flags?.trpg?.deity || "";
		context.rd = actorData.flags?.trpg?.rd || "";
		context.re = actorData.flags?.trpg?.re || "";
		context.customNotes = Array.isArray(actorData.flags?.trpg?.customNotes) ? actorData.flags.trpg.customNotes : [];
		const cur = actorData.system.currency || {};
		// Moedas (p. 128): T$ (cobre) · TP = 10 T$ · TO = 100 T$ (padrão dos preços) · TL = 1.000 T$
		context.currencyList = [
			{ key: "gp", abbr: "TO", title: "Tibar de ouro — moeda padrão dos preços (1 TO = 10 TP = 100 T$)", value: cur.gp ?? 0, primary: true },
			{ key: "sp", abbr: "TP", title: "Tibar de prata (10 TP = 1 TO)", value: cur.sp ?? 0 },
			{ key: "cp", abbr: "T$", title: "Tibar de cobre (100 T$ = 1 TO)", value: cur.cp ?? 0 },
			{ key: "pp", abbr: "TL", title: "Tibar de platina, raro (1 TL = 10 TO)", value: cur.pp ?? 0 },
		];
		context.wealthInGold = Math.round(((Number(cur.pp) || 0) * 10 + (Number(cur.gp) || 0) + (Number(cur.sp) || 0) / 10 + (Number(cur.cp) || 0) / 100) * 100) / 100;

		// Movement speeds
		context.movement = this._getMovementSpeed(actorData);

		// Senses
		context.senses = this._getSenses(actorData);

		// Update traits
		this._prepareTraits(actorData.system.traits);

		// Prepare owned items
		this._prepareItems(context);

		// Prepare active effects
		context.effects = ActiveEffect5e.prepareActiveEffectCategories(this.actor.effects);

		// Biography HTML enrichment
		context.biographyHTML = await foundry.applications.ux.TextEditor.enrichHTML(context.system.details.biography.value, {
			secrets: this.actor.isOwner,
			rollData,
		});
		// Descrição pública: o que quem não é dono vê na ficha limitada (sem segredos)
		const pub = context.system.details.biography?.public ?? "";
		context.biographyPublicHTML = String(pub).trim() ? await foundry.applications.ux.TextEditor.enrichHTML(pub, { secrets: false, rollData }) : "";

		// Prepare warnings
		context.warnings = this.actor._preparationWarnings;

		// Return data to the sheet
		return context;
	}

	/* -------------------------------------------- */

	/**
	 * Prepare the display of movement speed data for the Actor*
	 * @param {object} actorData                The Actor data being prepared.
	 * @param {boolean} [largestPrimary=false]  Show the largest movement speed as "primary", otherwise show "walk"
	 * @returns {{primary: string, special: string}}
	 * @private
	 */
	_getMovementSpeed(actorData, largestPrimary = false) {
		const raw = actorData.system.attributes.movement || {};
		// Condições que deixam lento/caído/cego… movem à metade do deslocamento (p. 239)
		const half = Boolean(actorData.system.attributes.conditionMods?.halfSpeed);
		const halve = (v) => (half && Number(v) ? Math.round((Number(v) / 2) * 10) / 10 : v);
		const movement = { ...raw, walk: halve(raw.walk), burrow: halve(raw.burrow), climb: halve(raw.climb), fly: halve(raw.fly), swim: halve(raw.swim) };

		// Prepare an array of available movement speeds
		let speeds = [
			[movement.burrow, `${game.i18n.localize("TRPG.MovementBurrow")} ${movement.burrow}`],
			[movement.climb, `${game.i18n.localize("TRPG.MovementClimb")} ${movement.climb}`],
			[movement.fly, `${game.i18n.localize("TRPG.MovementFly")} ${movement.fly}` + (movement.hover ? ` (${game.i18n.localize("TRPG.MovementHover")})` : "")],
			[movement.swim, `${game.i18n.localize("TRPG.MovementSwim")} ${movement.swim}`],
		];
		if (largestPrimary) {
			speeds.push([movement.walk, `${game.i18n.localize("TRPG.MovementWalk")} ${movement.walk}`]);
		}

		// Filter and sort speeds on their values
		speeds = speeds.filter((s) => !!s[0]).sort((a, b) => b[0] - a[0]);

		// Case 1: Largest as primary
		if (largestPrimary) {
			let primary = speeds.shift();
			return {
				primary: `${primary ? primary[1] : "0"} ${movement.units}`,
				special: speeds.map((s) => s[1]).join(", "),
			};
		}

		// Case 2: Walk as primary
		else {
			return {
				primary: `${movement.walk || 0} ${movement.units}` + (half ? " (½)" : ""),
				special: [half ? `Normal ${raw.walk || 0} ${raw.units} (condição)` : "", ...speeds.map((s) => s[1])].filter(Boolean).join(", "),
			};
		}
	}

	/* -------------------------------------------- */

	_getSenses(actorData) {
		const senses = actorData.system.attributes.senses || {};
		const tags = {};
		for (let [k, label] of Object.entries(CONFIG.TRPG.senses)) {
			const v = senses[k] ?? 0;
			if (v === 0) continue;
			tags[k] = `${game.i18n.localize(label)} ${v} ${senses.units}`;
		}
		if (!!senses.special) tags["special"] = senses.special;
		return tags;
	}

	/* --------------------------------------------- */

	/**
	 * Break down all of the Active Effects affecting a given target property.
	 * @param {string} target  The data property being targeted.
	 * @return {AttributionDescription[]}
	 * @protected
	 */
	_prepareActiveEffectAttributions(target) {
		return this.actor.appliedEffects.reduce((arr, e) => {
			let source = e.sourceName;
			if (e.origin === this.actor.uuid) source = e.name;
			if (!source) return arr;
			const value = e.changes.reduce((n, change) => {
				if (change.key !== target || !Number.isNumeric(change.value)) return n;
				if (change.type !== "add") return n;
				return n + Number(change.value);
			}, 0);
			if (!value) return arr;
			arr.push({ value, label: source, mode: "add" });
			return arr;
		}, []);
	}

	/* -------------------------------------------- */

	/**
	 * Produce a list of armor class attribution objects.
	 * @param {object} data                Actor data to determine the attributions from.
	 * @return {AttributionDescription[]}  List of attribution descriptions.
	 */
	_prepareArmorClassAttribution(data) {
		const ac = data.attributes.ac;
		const cfg = CONFIG.TRPG.armorClasses[ac.calc];
		const attribution = [];

		// Base AC Attribution
		switch (ac.calc) {
			// Flat AC
			case "flat":
				return [
					{
						label: game.i18n.localize("TRPG.ArmorClassFlat"),
						mode: "override",
						value: ac.flat,
					},
				];

			// Natural armor
			case "natural":
				attribution.push({
					label: game.i18n.localize("TRPG.ArmorClassNatural"),
					mode: "override",
					value: ac.flat,
				});
				break;

			// Equipment-based AC
			case "default":
				const halfLevel = Math.floor(this.actor.system.details.level / 2);
				if (halfLevel) {
					attribution.push({
						label: game.i18n.localize("TRPG.ArmorClassHalfLevel"),
						mode: "add",
						value: halfLevel,
					});
				}
				const hasArmor = !!this.actor.armor;
				attribution.push({
					label: hasArmor ? this.actor.armor.name : game.i18n.localize("TRPG.ArmorClassUnarmored"),
					mode: "override",
					value: hasArmor ? this.actor.armor.system.armor.value : 10,
				});
				if (ac.dex !== 0) {
					attribution.push({
						label: game.i18n.localize("TRPG.AbilityDex"),
						mode: "add",
						value: ac.dex,
					});
				}
				break;

			// Other AC formula
			default:
				const formula = ac.calc === "custom" ? ac.formula : cfg.formula;
				let base = ac.base;
				const dataRgx = new RegExp(/@([a-z.0-9_\-]+)/gi);
				for (const [match, term] of formula.matchAll(dataRgx)) {
					const value = foundry.utils.getProperty(data, term);
					if (term === "attributes.ac.base" || value === 0) continue;
					if (Number.isNumeric(value)) base -= Number(value);
					attribution.push({
						label: match,
						mode: "add",
						value: foundry.utils.getProperty(data, term),
					});
				}
				attribution.unshift({
					label: game.i18n.localize("TRPG.PropertyBase"),
					mode: "override",
					value: base,
				});
				break;
		}

		// Shield
		if (ac.shield !== 0)
			attribution.push({
				label: this.actor.shield?.name ?? game.i18n.localize("TRPG.EquipmentShield"),
				mode: "add",
				value: ac.shield,
			});

		// Bonus
		if (ac.bonus !== 0) attribution.push(...this._prepareActiveEffectAttributions("system.attributes.ac.bonus"));

		// Cover
		if (ac.cover !== 0)
			attribution.push({
				label: game.i18n.localize("TRPG.Cover"),
				mode: "add",
				value: ac.cover,
			});
		return attribution;
	}

	/* -------------------------------------------- */

	/**
	 * Prepare the data structure for traits data like languages, resistances & vulnerabilities, and proficiencies
	 * @param {object} traits   The raw traits data object from the actor data
	 * @private
	 */
	_prepareTraits(traits) {
		const map = {
			dr: CONFIG.TRPG.damageResistanceTypes,
			di: CONFIG.TRPG.damageResistanceTypes,
			dv: CONFIG.TRPG.damageResistanceTypes,
			ci: CONFIG.TRPG.conditionTypes,
			languages: CONFIG.TRPG.languages, //,
			// "armorProf": CONFIG.TRPG.armorProficiencies,
			// "weaponProf": CONFIG.TRPG.weaponProficiencies,
			// "toolProf": CONFIG.TRPG.toolProficiencies
		};
		for (let [t, choices] of Object.entries(map)) {
			const trait = traits[t];
			if (!trait) continue;
			let values = [];
			if (trait.value) {
				values = trait.value instanceof Array ? trait.value : [trait.value];
			}
			trait.selected = values.reduce((obj, t) => {
				obj[t] = choices[t];
				return obj;
			}, {});

			// Add custom entry
			if (trait.custom) {
				trait.custom.split(";").forEach((c, i) => (trait.selected[`custom${i + 1}`] = c.trim()));
			}
			trait.cssClass = !foundry.utils.isEmpty(trait.selected) ? "" : "inactive";
		}

		// Populate and localize proficiencies
		for (const t of ["armor", "weapon", "tool"]) {
			const trait = traits[`${t}Prof`];
			if (!trait) continue;
			Actor5e.prepareProficiencies(trait, t);
			trait.cssClass = !foundry.utils.isEmpty(trait.selected) ? "" : "inactive";
		}
	}

	/* -------------------------------------------- */

	/**
	 * Insert a spell into the spellbook object when rendering the character sheet
	 * @param {Object} data     The Actor data being prepared
	 * @param {Array} spells    The spell data being prepared
	 * @private
	 */
	_prepareSpellbook(data, spells) {
		const owner = this.actor.isOwner;
		const levels = data.system.spells;
		const spellbook = {};

		// Define some mappings
		const sections = {
			atwill: -20,
			innate: -10,
		};

		// Label spell slot uses headers
		const useLabels = {
			"-20": "-",
			"-10": "-",
			0: "&infin;",
		};

		// Format a spellbook entry for a certain indexed level
		// Custo base do círculo (sem metamagia) e CD com o atributo padrão: 10 + círculo + mod (p. 149).
		// Cada magia mostra a própria CD (classe da magia pode usar outro atributo).
		const isIdj = game.settings.get("trpg", "idjMode");
		const defaultMod = Number(data.system.abilities?.[data.system.attributes.spellcasting]?.mod) || 0;
		const registerSection = (sl, i, label, { prepMode = "prepared", value, max, override } = {}) => {
			const lvlNum = i >= 0 ? i : 0;
			const mpCost = i >= 0 ? spellCost(lvlNum, 0, isIdj ? CONFIG.TRPG.idjSpellCost : null) : null;
			const circleDC = 10 + lvlNum + defaultMod + (Number(data.system.attributes.dcBonusSpell ?? data.system.attributes.dcBonusTotal) || 0);
			spellbook[i] = {
				order: i,
				label: label,
				usesSlots: i > 0,
				canCreate: owner,
				canPrepare: data.actor.type === "character" && i >= 1,
				spells: [],
				uses: useLabels[i] || value || 0,
				slots: useLabels[i] || max || 0,
				override: override || 0,
				mpCost,
				circleDC,
				dataset: { type: "spell", level: prepMode in sections ? 1 : i, "preparation.mode": prepMode },
				prop: sl,
			};
		};

		// Determine the maximum spell level which has a slot
		const maxLevel = Array.fromRange(10).reduce((max, i) => {
			if (i === 0) return max;
			const level = levels[`spell${i}`];
			if ((level.max || level.override) && i > max) max = i;
			return max;
		}, 0);

		// Level-based spellcasters have cantrips and leveled slots
		if (maxLevel > 0) {
			registerSection("spell0", 0, CONFIG.TRPG.spellLevels[0]);
			for (let lvl = 1; lvl <= maxLevel; lvl++) {
				const sl = `spell${lvl}`;
				registerSection(sl, lvl, CONFIG.TRPG.spellLevels[lvl], levels[sl]);
			}
		}

		// Iterate over every spell item, adding spells to the spellbook by section
		spells.forEach((spell) => {
			const mode = spell.system.preparation.mode || "prepared";
			let s = spell.system.level || 0;
			const sl = `spell${s}`;

			// Specialized spellcasting modes (if they exist)
			if (mode in sections) {
				s = sections[mode];
				if (!spellbook[s]) {
					const l = levels[mode] || {};
					const config = CONFIG.TRPG.spellPreparationModes[mode];
					registerSection(mode, s, config, {
						prepMode: mode,
						value: l.value,
						max: l.max,
						override: l.override,
					});
				}
			}

			// Sections for higher-level spells which the caster "should not" have, but spell items exist for
			else if (!spellbook[s]) {
				registerSection(sl, s, CONFIG.TRPG.spellLevels[s], { levels: levels[sl] });
			}

			// Add the spell to the relevant heading (enriched with Attack / Damage + 1/2 Level metadata)
			const realSpell = this.actor.items.get(spell._id);
			const isHeal = spell.system.actionType === "heal";
			const hasDmg = realSpell ? realSpell.hasDamage : Boolean(spell.system.damage?.parts?.length);
			const hasAtk = realSpell ? realSpell.hasAttack : ["mwak", "rwak", "msak", "rsak"].includes(spell.system.actionType);
			const addHalf = (realSpell?.getFlag("trpg", "addHalfLevel") ?? !isHeal) && !isHeal;
			const halfLvl = Math.floor((Number(data.system.details?.level) || 0) / 2);
			let dmgStr = (spell.system.damage?.parts || []).map((p) => p[0]).filter(Boolean).join(" + ");
			// ½ nível só em dano rolado (p. 148)
			if (hasDmg && addHalf && halfLvl > 0 && hasDice(dmgStr)) dmgStr += ` + ${halfLvl}`;
			spell.hasAttack = hasAtk;
			spell.hasDamage = hasDmg;
			spell.isHealing = isHeal;
			spell.toHitLabel = spell.labels?.toHit || "";
			spell.damageFormula = dmgStr || spell.labels?.damage || "";

			// Tormenta: classe, modo de conjuração, custo em PM, cópias preparadas, metamagia, CD (p. 145–149)
			const castingMode = realSpell?.castingMode ?? "prepared";
			spell.castingMode = castingMode;
			spell.isPreparedMode = castingMode === "prepared";
			spell.costPM = realSpell?.spellCostPM ?? (Number(spell.system.level) || 0);
			spell.atWill = spell.costPM === 0 && (Number(spell.system.level) || 0) === 0;
			spell.preparedCount = realSpell?.preparedCount ?? 0;
			spell.isReady = spell.atWill || !spell.isPreparedMode || spell.preparedCount > 0;
			spell.leftoverCopies = !spell.isPreparedMode && !spell.atWill && spell.preparedCount > 0;
			spell.leftoverLabel = `${spell.preparedCount} paga${spell.preparedCount > 1 ? "s" : ""}`;
			spell.className = realSpell?.spellClass?.name ?? "";
			// Metamagias (várias): "Ampliada +2, Maximizada +3"
			const metas = realSpell?.metamagics ?? [];
			spell.metamagic = metas.map((m) => `${m.name || "Metamagia"}${m.pm ? ` +${m.pm}` : ""}`).join(", ");
			spell.metamagicPM = metas.reduce((s, m) => s + (Number(m.pm) || 0), 0);
			spell.saveLabel = spell.system.save?.ability && spell.system.save?.dc ? `CD ${spell.system.save.dc} ${(CONFIG.TRPG.saves[spell.system.save.ability] || "").slice(0, 3).toLocaleUpperCase()}` : "";
			spell.filterState = spell.isPreparedMode && !spell.atWill ? (spell.preparedCount > 0 ? "prepared" : "unprepared") : "always";
			spellbook[s].spells.push(spell);
		});

		// Sort the spellbook by section level
		const sorted = Object.values(spellbook);
		sorted.sort((a, b) => a.order - b.order);
		return sorted;
	}

	/* -------------------------------------------- */

	/**
	 * Determine whether an Owned Item will be shown based on the current set of filters
	 * @return {boolean}
	 * @private
	 */
	_filterItems(items, filters) {
		return items.filter((item) => {
			const data = item.system;

			// Action usage
			for (let f of ["full", "action", "bonus", "reaction"]) {
				if (filters.has(f)) {
					if (data.activation && data.activation.type !== f) return false;
				}
			}

			// Spell-specific filters
			if (filters.has("ritual")) {
				if (data.components.ritual !== true) return false;
			}
			if (filters.has("concentration")) {
				if (data.components.concentration !== true) return false;
			}
			if (filters.has("prepared")) {
				if (data.level === 0 || ["innate", "always"].includes(data.preparation.mode)) return true;
				if (this.actor.type === "npc") return true;
				return data.preparation.prepared;
			}

			// Equipment-specific filters
			if (filters.has("equipped")) {
				if (data.equipped !== true) return false;
			}
			return true;
		});
	}

	/* -------------------------------------------- */

	/**
	 * Get the font-awesome icon used to display a certain level of skill proficiency
	 * @private
	 */
	_getProficiencyIcon(level) {
		const icons = {
			0: '<i class="far fa-circle"></i>',
			0.5: '<i class="fas fa-adjust"></i>',
			1: '<i class="fas fa-check"></i>',
			2: '<i class="fas fa-check-double"></i>',
		};
		return icons[level] || icons[0];
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers
  /* -------------------------------------------- */

	/** @inheritdoc */
	/** Texto maior (ajuste deste computador): a janela abre proporcionalmente mais larga. */
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		widenForScale(this);
	}

	async _onRender(context, options) {
		queueMicrotask(() => enhanceA11y(this.element)); // teclado e leitor de tela
		// "Abrir/recolher tudo": na aba atual, abre todas as seções se alguma estiver fechada; senão recolhe todas
		for (const btn of this.element.querySelectorAll("[data-trpg-toggle-all]")) {
			btn.addEventListener("click", (ev) => {
				ev.preventDefault();
				const scope = btn.closest(".tab") ?? this.element;
				const all = [...scope.querySelectorAll("details[data-trpg-remember]")];
				const open = all.some((d) => !d.open);
				for (const d of all) {
					d.open = open;
					try {
						localStorage.setItem(`trpg.open.${d.dataset.trpgRemember}`, open ? "1" : "0");
					} catch {
						/* ignora */
					}
				}
			});
		}
		// Acordeões que lembram aberto/fechado neste computador (ex.: Manobras); vale a cada redesenho da ficha
		for (const det of this.element.querySelectorAll("details[data-trpg-remember]")) {
			const key = `trpg.open.${det.dataset.trpgRemember}`;
			try {
				const saved = localStorage.getItem(key);
				det.open = saved === null ? det.dataset.trpgDefault === "open" : saved === "1";
			} catch {
				det.open = det.dataset.trpgDefault === "open";
			}
			// Botão dentro da barra (ex.: "Novo"): não abre/fecha o painel; deixa aberto para mostrar o item criado
			for (const b of det.querySelectorAll(":scope > summary a, :scope > summary button")) {
				b.addEventListener("click", (ev) => {
					ev.preventDefault();
					det.open = true;
					try {
						localStorage.setItem(key, "1");
					} catch {
						/* ignora */
					}
				});
			}
			// O próprio redesenho abre/fecha o painel (padrão): esse primeiro "toggle" não é escolha do jogador
			det.dataset.trpgInit = det.open ? "1" : "0";
			det.addEventListener("toggle", () => {
				if (det.dataset.trpgInit !== undefined) {
					const init = det.dataset.trpgInit;
					delete det.dataset.trpgInit;
					if ((det.open ? "1" : "0") === init) return;
				}
				try {
					localStorage.setItem(key, det.open ? "1" : "0");
				} catch {
					/* ignora */
				}
			});
		}
		await super._onRender(context, options);
		const html = this.element;
		const active = this.tabGroups.primary;
		for (const tab of html.querySelectorAll('[data-group="primary"][data-tab]')) {
			tab.classList.toggle("active", tab.dataset.tab === active);
		}
		// Cabeçalho compacto (automático em janela baixa + botão ▴/▾)
		bindHeaderMode(html);
		// Activate Item Filters
		for (const list of html.querySelectorAll(".filter-list")) {
			this._initializeFilterItemList(list);
			for (const filter of list.querySelectorAll(".filter-item")) {
				filter.addEventListener("click", this._onToggleFilter.bind(this));
			}
		}

		// Item summaries
		for (const element of html.querySelectorAll(".item .item-name.rollable h4")) element.addEventListener("click", (event) => this._onItemSummary(event));

		// View Item Sheets
		for (const element of html.querySelectorAll(".item-edit")) element.addEventListener("click", this._onItemEdit.bind(this));

		// Property attributions
		for (const element of html.querySelectorAll(".attributable")) element.addEventListener("mouseover", this._onPropertyAttribution.bind(this));

		// Editable Only Listeners
		if (this.isEditable) {
			// Input focus and update
			for (const input of html.querySelectorAll("input")) {
				input.addEventListener("focus", () => input.select());
				if (input.dataset.dtype === "Number") {
					input.addEventListener("change", this._onChangeInputDelta.bind(this));
				}
			}

			// Saving Throw Proficiency
			for (const element of html.querySelectorAll(".save-proficiency")) {
				for (const type of ["click", "contextmenu"]) element.addEventListener(type, this._onToggleSaveProficiency.bind(this));
			}

			// Toggle Skill Proficiency
			for (const element of html.querySelectorAll(".skill-proficiency")) {
				for (const type of ["click", "contextmenu"]) element.addEventListener(type, this._onCycleSkillProficiency.bind(this));
			}

			// Trait Selector
			for (const element of html.querySelectorAll(".proficiency-selector")) element.addEventListener("click", this._onProficiencySelector.bind(this));
			for (const element of html.querySelectorAll(".trait-selector")) element.addEventListener("click", this._onTraitSelector.bind(this));

			// Configure Special Flags
			for (const element of html.querySelectorAll(".config-button")) element.addEventListener("click", this._onConfigMenu.bind(this));

			// Owned Item management
			for (const element of html.querySelectorAll(".item-create")) element.addEventListener("click", this._onItemCreate.bind(this));
			for (const element of html.querySelectorAll(".item-delete")) element.addEventListener("click", this._onItemDelete.bind(this));
			for (const input of html.querySelectorAll(".item-uses input")) {
				input.addEventListener("click", () => input.select());
				input.addEventListener("change", this._onUsesChange.bind(this));
			}
			for (const element of html.querySelectorAll(".slot-max-override")) element.addEventListener("click", this._onSpellSlotOverride.bind(this));

			// Active Effect management
			for (const element of html.querySelectorAll(".effect-control")) element.addEventListener("click", (ev) => ActiveEffect5e.onManageActiveEffect(ev, this.actor));
		}

		// Owner Only Listeners
		if (this.actor.isOwner) {
			// Ability Checks
			for (const element of html.querySelectorAll(".ability-name")) element.addEventListener("click", this._onRollAbilityTest.bind(this));

			//Saving Throw
			for (const element of html.querySelectorAll(".save-name")) element.addEventListener("click", this._onRollSaveTest.bind(this));

			// Roll Skill Checks
			for (const element of html.querySelectorAll(".skill-name")) element.addEventListener("click", this._onRollSkillCheck.bind(this));

			// Item Rolling (Full card + direct 1-click Attack / Damage chips)
			for (const element of html.querySelectorAll(".item .item-image")) element.addEventListener("click", (event) => this._onItemRoll(event));
			for (const element of html.querySelectorAll(".item [data-item-roll]")) {
				element.addEventListener("click", (event) => {
					event.preventDefault();
					event.stopPropagation();
					const itemId = event.currentTarget.closest(".item")?.dataset.itemId;
					const item = this.actor.items.get(itemId);
					if (!item) return;
					const action = event.currentTarget.dataset.itemRoll;
					if (action === "attack") return item.rollAttack({ event });
					if (action === "damage") return item.rollDamage({ event });
					return item.roll({ event });
				});
			}
			for (const element of html.querySelectorAll(".item .item-recharge")) element.addEventListener("click", (event) => this._onItemRecharge(event));
		}

		// Otherwise remove rollable classes
		else {
			html.querySelectorAll(".rollable").forEach((element) => element.classList.remove("rollable"));
		}

		if (this.isEditable) injectActorSheet(this, html);

		// Instant Skill Search & Trained-Only Filter (auto-expands matching accordions)
		const skillSearch = html.querySelector("[data-skill-search]");
		const trainedBtn = html.querySelector("[data-skill-trained-only]");
		if (skillSearch || trainedBtn) {
			const applySkillFilter = () => {
				const query = (skillSearch?.value || "").trim().toLocaleLowerCase();
				const onlyTrained = trainedBtn?.classList.contains("active") ?? false;
				for (const li of html.querySelectorAll(".skills-list .skill")) {
					const name = (li.querySelector(".skill-name")?.textContent || "").toLocaleLowerCase();
					const isTrained = li.classList.contains("proficient");
					const matchQuery = !query || name.includes(query);
					const matchTrained = !onlyTrained || isTrained;
					li.hidden = !(matchQuery && matchTrained);
				}
				for (const details of html.querySelectorAll("details.trpg-skill-accordion")) {
					const visibleInside = details.querySelectorAll(".skill:not([hidden])").length;
					if ((query || onlyTrained) && visibleInside > 0) details.open = true;
				}
			};
			skillSearch?.addEventListener("input", applySkillFilter);
			trainedBtn?.addEventListener("click", (ev) => {
				ev.preventDefault();
				trainedBtn.classList.toggle("active");
				applySkillFilter();
			});
		}

		// Quick Spell Create by Selected Level in Spellbook Toolbar
		const quickSpellBtn = html.querySelector("[data-quick-spell-create]");
		const quickSpellSelect = html.querySelector("[data-quick-spell-level]");
		if (quickSpellBtn && this.isEditable) {
			quickSpellBtn.addEventListener("click", (ev) => {
				ev.preventDefault();
				const lvl = Number(quickSpellSelect?.value ?? 1);
				const itemData = {
					name: CONFIG.Item.documentClass.defaultName({ type: "spell", parent: this.actor }),
					type: "spell",
					system: { level: Number.isFinite(lvl) ? lvl : 1 },
				};
				return this.actor.createEmbeddedDocuments("Item", [itemData], { renderSheet: true });
			});
		}

		// Forja (janela aberta pelo Inventário)
		const forgeBtn = html.querySelector("[data-open-forge]");
		if (forgeBtn && this.isEditable) {
			forgeBtn.addEventListener("click", (ev) => {
				ev.preventDefault();
				const id = `trpg-forge-${this.actor.uuid.replace(/[^a-zA-Z0-9_-]/g, "-")}`; // uuid: tokens desvinculados têm janela própria
				const open = foundry.applications.instances?.get(id);
				if (open) { open.bringToFront?.(); return open; } // não re-renderiza: perderia o que está sendo montado
				new ForgeApp(this.actor, { id }).render({ force: true });
			});
		}

		// Acervo de Magias (janela aberta pelo Grimório)
		const acervoBtn = html.querySelector("[data-open-acervo]");
		if (acervoBtn && this.isEditable) {
			acervoBtn.addEventListener("click", (ev) => {
				ev.preventDefault();
				const id = `trpg-acervo-${this.actor.uuid.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
				const open = foundry.applications.instances?.get(id);
				if (open) { open.bringToFront?.(); return open; } // não re-renderiza: perderia o que está sendo montado
				new SpellCompendium(this.actor, { id }).render({ force: true });
			});
		}

		// Negative Levels +/- Stepper
		for (const btn of html.querySelectorAll("[data-neg-level-step]")) {
			btn.addEventListener("click", async (ev) => {
				ev.preventDefault();
				if (!this.isEditable) return;
				const step = Number(btn.dataset.negLevelStep) || 0;
				const current = Math.max(0, parseInt(this.actor.getFlag("trpg", "negativeLevels")) || 0);
				const next = Math.max(0, current + step);
				await this.actor.setFlag("trpg", "negativeLevels", next);
			});
		}

		// Talents / Features Search & Tag Filter
		const featSearch = html.querySelector("[data-feat-search]");
		const featTagBtns = html.querySelectorAll("[data-feat-tag]");
		if (featSearch || featTagBtns.length) {
			let activeTag = "";
			const applyFeatFilter = () => {
				const q = (featSearch?.value || "").trim().toLocaleLowerCase();
				for (const li of html.querySelectorAll(".tab.features .item-list .item")) {
					const name = (li.querySelector(".item-name h4")?.textContent || "").toLocaleLowerCase();
					const tags = (li.dataset.tags || "").toLocaleLowerCase();
					const matchQ = !q || name.includes(q) || tags.includes(q);
					const matchTag = !activeTag || tags.split("|").includes(activeTag);
					li.hidden = !(matchQ && matchTag);
				}
			};
			featSearch?.addEventListener("input", applyFeatFilter);
			for (const b of featTagBtns) {
				b.addEventListener("click", (ev) => {
					ev.preventDefault();
					const t = (b.dataset.featTag || "").toLocaleLowerCase();
					activeTag = activeTag === t ? "" : t;
					featTagBtns.forEach((x) => x.classList.toggle("active", (x.dataset.featTag || "").toLocaleLowerCase() === activeTag && activeTag !== ""));
					applyFeatFilter();
				});
			}
		}

		// Toggle "Recover on Rest" (↻) for Feature Items & Character Resources
		for (const btn of html.querySelectorAll("[data-toggle-item-lr]")) {
			btn.addEventListener("click", async (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				if (!this.isEditable) return;
				const itemId = btn.closest(".item")?.dataset.itemId;
				const item = this.actor.items.get(itemId);
				if (!item) return;
				const curPer = item.system.uses?.per;
				const nextPer = curPer === "lr" || curPer === "day" ? "" : "lr";
				const updates = { "system.uses.per": nextPer };
				if (nextPer === "lr" && !(Number(item.system.uses?.max) > 0)) {
					updates["system.uses.max"] = 1;
					updates["system.uses.value"] = 1;
				}
				await item.update(updates);
			});
		}
		for (const btn of html.querySelectorAll("[data-toggle-res-lr]")) {
			btn.addEventListener("click", async (ev) => {
				ev.preventDefault();
				if (!this.isEditable) return;
				const resName = btn.dataset.toggleResLr;
				const cur = Boolean(this.actor.system.resources?.[resName]?.lr);
				await this.actor.update({ [`system.resources.${resName}.lr`]: !cur });
			});
		}

		// Dynamic Custom Note Blocks in Biography / History Tab
		const addNoteBtn = html.querySelector("[data-add-custom-note]");
		if (addNoteBtn && this.isEditable) {
			addNoteBtn.addEventListener("click", async (ev) => {
				ev.preventDefault();
				const notes = foundry.utils.deepClone(this.actor.getFlag("trpg", "customNotes") || []);
				notes.push({ id: foundry.utils.randomID(), title: "Novo Bloco de Notas", content: "", open: true });
				await this.actor.setFlag("trpg", "customNotes", notes);
			});
		}
		for (const delBtn of html.querySelectorAll("[data-delete-custom-note]")) {
			delBtn.addEventListener("click", async (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				if (!this.isEditable) return;
				const noteId = delBtn.dataset.deleteCustomNote;
				const note = (this.actor.getFlag("trpg", "customNotes") || []).find((n) => n.id === noteId);
				if (!(await confirmDelete(note?.title || "Bloco de nota", ev, "nota"))) return;
				const notes = (this.actor.getFlag("trpg", "customNotes") || []).filter((n) => n.id !== noteId);
				await this.actor.setFlag("trpg", "customNotes", notes);
			});
		}
		for (const noteEl of html.querySelectorAll("[data-custom-note-id]")) {
			const noteId = noteEl.dataset.customNoteId;
			const saveNoteField = async () => {
				if (!this.isEditable) return;
				const notes = foundry.utils.deepClone(this.actor.getFlag("trpg", "customNotes") || []);
				const target = notes.find((n) => n.id === noteId);
				if (!target) return;
				target.title = noteEl.querySelector("[data-note-title]")?.value ?? target.title;
				target.content = noteEl.querySelector("[data-note-body]")?.value ?? target.content;
				target.open = noteEl.open;
				await this.actor.setFlag("trpg", "customNotes", notes);
			};
			noteEl.querySelector("[data-note-title]")?.addEventListener("change", saveNoteField);
			noteEl.querySelector("[data-note-body]")?.addEventListener("change", saveNoteField);
		}

		// Tab shortcut links (e.g. jump from Equipped Weapons to Inventory)
		for (const trigger of html.querySelectorAll("[data-open-tab]")) {
			trigger.addEventListener("click", (ev) => {
				ev.preventDefault();
				const targetTab = trigger.dataset.openTab;
				const navTab = html.querySelector(`nav.tabs [data-tab="${targetTab}"]`);
				navTab?.click();
			});
		}

		this._activateTormentaControls(html);

		// Keyboard accessibility (Enter / Space) for non-button rollable & toggle controls
		for (const el of html.querySelectorAll(".rollable, .proficiency-toggle, .config-button, .long-rest")) {
			if (!el.matches("button, input, select, textarea") && !el.hasAttribute("tabindex")) {
				el.setAttribute("tabindex", "0");
				el.setAttribute("role", "button");
				el.addEventListener("keydown", (ev) => {
					if (ev.key === "Enter" || ev.key === " ") {
						ev.preventDefault();
						el.click();
					}
				});
			}
		}
	}

	/* -------------------------------------------- */

	/**
	 * Controles de Tormenta: condições, manobras, condicionais, rolagens personalizadas e recursos extras.
	 * Listas ficam em flags.trpg.<lista>.<id> (objeto por id; ver rules.flagList).
	 * @param {HTMLElement} html
	 * @private
	 */
	_activateTormentaControls(html) {
		const on = (selector, handler) => {
			for (const el of html.querySelectorAll(selector)) {
				el.addEventListener("click", (ev) => {
					ev.preventDefault();
					ev.stopPropagation();
					handler(el, ev);
				});
			}
		};
		const editable = this.isEditable;
		const newId = () => foundry.utils.randomID();
		const nextSort = (key) => Math.max(0, ...flagList(this.actor.getFlag("trpg", key)).map((x) => Number(x.sort) || 0)) + 1;
		const removeEntry = async (key, id, label, kind, ev) => {
			if (!editable || !(await confirmDelete(label, ev, kind))) return;
			const current = this.actor.getFlag("trpg", key);
			if (Array.isArray(current)) return this.actor.setFlag("trpg", key, current.filter((x) => x.id !== id));
			return this.actor.update({ [`flags.trpg.${key}.-=${id}`]: null });
		};

		// Condições: liga/desliga o efeito de status (ícone no token + penalidades)
		for (const inp of this.element.querySelectorAll("[data-condition-duration]")) {
			for (const evName of ["change", "input"]) inp.addEventListener(evName, (ev) => ev.stopPropagation());
		}
		on("[data-condition-toggle]", async (el) => {
			if (!this.actor.isOwner) return;
			const id = el.dataset.conditionToggle;
			const wasOn = this.actor.statuses?.has(id);
			// Duração (menu): ao LIGAR com N rodadas, grava no efeito; no combate conta a partir de agora
			const rounds = parseInt(this.element.querySelector("[data-condition-duration]")?.value) || 0;
			// Com duração: cria a condição já com as rodadas (uma gravação só = um redesenho da ficha)
			const AEClass = CONFIG.ActiveEffect?.documentClass;
			if (!wasOn && rounds > 0 && typeof AEClass?.fromStatusEffect === "function") {
				try {
					const eff = await AEClass.fromStatusEffect(id);
					eff.updateSource(durationData(rounds, game.combat));
					return await AEClass.create(eff.toObject(), { parent: this.actor, keepId: true });
				} catch (err) {
					console.warn("TRPG | condição com duração: caindo para o modo de duas etapas", err);
				}
			}
			const result = await this.actor.toggleStatusEffect(id);
			if (wasOn || rounds <= 0) return result;
			const fx = result instanceof foundry.documents.ActiveEffect ? result : this.actor.effects.find((e) => e.statuses?.has(id));
			if (!fx) return result;
			return fx.update(durationData(rounds, game.combat));
		});

		// Manobras
		on("[data-maneuver-roll]", (el, ev) => this.actor.rollManeuver(el.dataset.maneuverRoll, { event: ev }));

		// Condicionais
		on("[data-conditional-add]", () => {
			if (!editable) return;
			const id = newId();
			return this.actor.update({ [`flags.trpg.conditionals.${id}`]: { name: "", value: "+2", target: "all", always: false, sort: nextSort("conditionals") } });
		});
		on("[data-conditional-delete]", (el, ev) => {
			const id = el.dataset.conditionalDelete;
			const c = flagList(this.actor.getFlag("trpg", "conditionals")).find((x) => x.id === id);
			return removeEntry("conditionals", id, c?.name || "condicional", "condicional", ev);
		});

		// Rolagens personalizadas
		on("[data-custom-roll]", (el, ev) => this.actor.rollCustom(el.dataset.customRoll, { event: ev }));
		on("[data-custom-roll-add]", () => {
			if (!editable) return;
			const id = newId();
			return this.actor.update({ [`flags.trpg.customRolls.${id}`]: { name: "", type: "skill", ability: "str", trained: false, bonus: "", formula: "", sort: nextSort("customRolls") } });
		});
		on("[data-custom-roll-delete]", (el, ev) => {
			const id = el.dataset.customRollDelete;
			const r = flagList(this.actor.getFlag("trpg", "customRolls")).find((x) => x.id === id);
			return removeEntry("customRolls", id, r?.name || "rolagem", "rolagem", ev);
		});

		// Recursos extras
		on("[data-extra-res-add]", () => {
			if (!editable) return;
			const id = newId();
			return this.actor.update({ [`flags.trpg.extraResources.${id}`]: { name: "", value: 0, max: 0, lr: true, sort: nextSort("extraResources") } });
		});
		on("[data-extra-res-delete]", (el, ev) => {
			const id = el.dataset.extraResDelete;
			const r = flagList(this.actor.getFlag("trpg", "extraResources")).find((x) => x.id === id);
			return removeEntry("extraResources", id, r?.name || "recurso", "recurso", ev);
		});
		on("[data-toggle-extra-res-lr]", (el) => {
			if (!editable) return;
			const id = el.dataset.toggleExtraResLr;
			const r = flagList(this.actor.getFlag("trpg", "extraResources")).find((x) => x.id === id);
			return this.actor.update({ [`flags.trpg.extraResources.${id}.lr`]: !r?.lr });
		});

		// Grimório: preparar/desfazer cópias (preparar cobra PM — p. 145)
		on("[data-spell-prepare]", (el) => {
			if (!editable) return;
			const item = this.actor.items.get(el.closest(".item")?.dataset.itemId);
			return item?.changePrepared(Number(el.dataset.spellPrepare) || 0);
		});

		// Grimório: filtro (todas / prontas / não preparadas) + busca por nome
		const spellSearch = html.querySelector("[data-spell-search]");
		const spellFilterBtns = html.querySelectorAll("[data-spell-filter]");
		if (spellSearch || spellFilterBtns.length) {
			this._spellFilter ??= "all";
			const applySpellFilter = () => {
				const q = (spellSearch?.value || "").trim().toLocaleLowerCase();
				for (const li of html.querySelectorAll(".trpg-spell-row")) {
					const state = li.dataset.spellState;
					const name = (li.querySelector(".item-name h4")?.textContent || "").toLocaleLowerCase();
					const okFilter = this._spellFilter === "all" || (this._spellFilter === "prepared" ? state !== "unprepared" : state === "unprepared");
					li.hidden = !(okFilter && (!q || name.includes(q)));
				}
				for (const sec of html.querySelectorAll(".trpg-spell-section")) {
					sec.hidden = !sec.querySelector(".trpg-spell-row:not([hidden])") && (q || this._spellFilter !== "all");
				}
				for (const b of spellFilterBtns) {
					const on = b.dataset.spellFilter === this._spellFilter;
					b.classList.toggle("active", on);
					b.setAttribute("aria-pressed", String(on));
				}
			};
			for (const b of spellFilterBtns) {
				b.addEventListener("click", (ev) => {
					ev.preventDefault();
					this._spellFilter = b.dataset.spellFilter;
					applySpellFilter();
				});
			}
			spellSearch?.addEventListener("input", applySpellFilter);
			applySpellFilter();
		}

		// Menu de condições: fecha ao clicar fora
		// Um listener só por ficha (a janela sobrevive aos renders; o menu é recriado): procura o menu atual no clique
		if (!this._condMenuOutsideBound) {
			this._condMenuOutsideBound = true;
			this.element.addEventListener("pointerdown", (ev) => {
				const menu = this.element.querySelector(".trpg-conditions-menu");
				if (menu?.open && !menu.contains(ev.target)) menu.open = false;
			});
		}
	}

	/* -------------------------------------------- */

	/**
	 * Initialize Item list filters by activating the set of filters which are currently applied
	 * @private
	 */
	_initializeFilterItemList(ul) {
		const set = this._filters[ul.dataset.filter];
		const filters = ul.querySelectorAll(".filter-item");
		for (let li of filters) {
			if (set.has(li.dataset.filter)) li.classList.add("active");
		}
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers                */
	/* -------------------------------------------- */

	/**
	 * Handle input changes to numeric form fields, allowing them to accept delta-typed inputs
	 * @param event
	 * @private
	 */
	_onChangeInputDelta(event) {
		const input = event.target;
		const value = input.value;
		if (["+", "-"].includes(value[0])) {
			let delta = parseFloat(value);
			input.value = foundry.utils.getProperty(this.actor, input.name) + delta;
		} else if (value[0] === "=") {
			input.value = value.slice(1);
		}
	}

	/* -------------------------------------------- */

	/**
	 * Handle spawning the TraitSelector application which allows a checkbox of multiple trait options
	 * @param {Event} event   The click event which originated the selection
	 * @private
	 */
	_onConfigMenu(event) {
		event.preventDefault();
		const button = event.currentTarget;
		let app;
		switch (button.dataset.action) {
			case "armor":
				app = new ActorArmorConfig({ document: this.actor });
				break;
			case "movement":
				app = new ActorMovementConfig({ document: this.actor });
				break;
			case "flags":
				app = new ActorSheetFlags({ document: this.actor });
				break;
			case "senses":
				app = new ActorSensesConfig({ document: this.actor });
				break;
			case "type":
				app = new ActorTypeConfig({ document: this.actor });
				break;
		}
		app?.render({ force: true });
	}

	/* -------------------------------------------- */

	/**
	 * Handle cycling proficiency in a Skill
	 * @param {Event} event   A click or contextmenu event which triggered the handler
	 * @private
	 */
	_onCycleSkillProficiency(event) {
		event.preventDefault();
		const field = event.currentTarget.previousElementSibling;
		const skillName = field.parentElement.dataset.skill;
		const source = this.actor._source.system.skills[skillName];
		if (!source) return;

		// Cycle to the next or previous skill level
		const levels = [0, 1];
		let idx = levels.indexOf(source.value);
		const next = idx ? 0 : 1;
		field.value = levels[next];

		// Update the field value and save the form
		return this.submit();
	}

	/* -------------------------------------------- */

	async _onDropItem(event, item) {
		if (!this.isEditable) return null;
		if (item.parent === this.actor) return super._onDropItem(event, item);
		const source = item.toObject();
		if (item.pack) source._stats = { ...source._stats, compendiumSource: item.uuid };
		const [created] = await this._onDropItemCreate(source, event);
		return created ?? null;
	}

	async _onDropFolder(event, folder) {
		if (!this.isEditable || folder.type !== "Item") return null;
		for (const entry of folder.contents) {
			const item = entry instanceof foundry.documents.Item ? entry : await folder.compendium?.getDocument(entry._id);
			if (item) await this._onDropItem(event, item);
		}
		return folder;
	}

	/** @override */
	async _onDropItemCreate(itemData, event) {
		if (Array.isArray(itemData)) {
			const items = [];
			for (const data of itemData) {
				items.push(...await this._onDropItemCreate(data, event));
			}
			return items;
		}
		// Check to make sure items of this type are allowed on this actor
		if (this.constructor.unsupportedItemTypes.has(itemData.type)) {
			ui.notifications.warn(
				game.i18n.format("TRPG.ActorWarningInvalidItem", {
					itemType: game.i18n.localize(CONFIG.Item.typeLabels[itemData.type]),
					actorType: game.i18n.localize(CONFIG.Actor.typeLabels[this.actor.type]),
				})
			);
			return [];
		}

		// Create a Consumable spell scroll on the Inventory tab
		if (itemData.type === "spell" && this.tabGroups.primary === "inventory") {
			const scroll = await Item5e.createScrollFromSpell(itemData);
			itemData = scroll;
		}

		// Magia vinda de outra ficha: as cópias preparadas foram pagas pelo outro personagem, e a classe
		// vinculada é dele. Aqui ela chega sem cópias e usa a classe padrão deste personagem.
		if (itemData.type === "spell" && itemData.flags?.trpg) {
			itemData = foundry.utils.deepClone(itemData);
			delete itemData.flags.trpg.preparedCount;
				delete itemData.flags.trpg.preparedCosts;
			delete itemData.flags.trpg.preparedPlanned;
			const classId = itemData.flags.trpg.classId;
			if (classId && this.actor.items.get(classId)?.type !== "class") delete itemData.flags.trpg.classId;
		}

		if (itemData.system) {
			// Ignore certain statuses
			["equipped", "proficient", "prepared"].forEach((k) => delete itemData.system[k]);

			// Downgrade ATTUNED to REQUIRED
			if (itemData.system.attunement === CONFIG.TRPG.attunementTypes.ATTUNED) {
				itemData.system.attunement = CONFIG.TRPG.attunementTypes.REQUIRED;
			}
		}

		// Stack identical consumables
		const droppedSource = itemData._stats?.compendiumSource ?? itemData.flags?.core?.sourceId;
		if (itemData.type === "consumable" && droppedSource) {
			const similarItem = this.actor.items.find((i) => {
				const sourceId = i._stats?.compendiumSource ?? i.getFlag("core", "sourceId");
				return sourceId && sourceId === droppedSource && i.type === "consumable" && i.name === itemData.name;
			});
			if (similarItem) {
				const updated = await similarItem.update({
					"system.quantity": similarItem.system.quantity + Math.max(itemData.system.quantity, 1),
				});
				return updated ? [updated] : [];
			}
		}

		// Create the owned item as normal
		return this.actor.createEmbeddedDocuments("Item", [itemData]);
	}

	/* -------------------------------------------- */

	/**
	 * Handle enabling editing for a spell slot override value
	 * @param {MouseEvent} event    The originating click event
	 * @private
	 */
	async _onSpellSlotOverride(event) {
		const span = event.currentTarget.parentElement;
		const level = span.dataset.level;
		const override = this.actor.system.spells[level].override || span.dataset.slots;
		const input = document.createElement("INPUT");
		input.type = "text";
		input.name = `data.spells.${level}.override`;
		input.value = override;
		input.placeholder = span.dataset.slots;
		input.dataset.dtype = "Number";

		// Replace the HTML
		const parent = span.parentElement;
		parent.removeChild(span);
		parent.appendChild(input);
	}

	/* -------------------------------------------- */

	/**
	 * Change the uses amount of an Owned Item within the Actor
	 * @param {Event} event   The triggering click event
	 * @private
	 */
	async _onUsesChange(event) {
		event.preventDefault();
		const itemId = event.currentTarget.closest(".item").dataset.itemId;
		const item = this.actor.items.get(itemId);
		const uses = Math.clamp(0, parseInt(event.target.value), item.system.uses.max);
		event.target.value = uses;
		return item.update({ "system.uses.value": uses });
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling of an item from the Actor sheet, obtaining the Item instance and dispatching to it's roll method
	 * @private
	 */
	_onItemRoll(event) {
		event.preventDefault();
		const itemId = event.currentTarget.closest(".item").dataset.itemId;
		const item = this.actor.items.get(itemId);
		return item.roll();
	}

	/* -------------------------------------------- */

	/**
	 * Handle attempting to recharge an item usage by rolling a recharge check
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onItemRecharge(event) {
		event.preventDefault();
		const itemId = event.currentTarget.closest(".item").dataset.itemId;
		const item = this.actor.items.get(itemId);
		return item.rollRecharge();
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling of an item from the Actor sheet, obtaining the Item instance and dispatching to it's roll method
	 * @private
	 */
	async _onItemSummary(event) {
		event.preventDefault();
		const row = event.currentTarget.closest(".item");
		const item = this.actor.items.get(row.dataset.itemId);
		if (row.classList.toggle("expanded")) {
			const data = await item.getChatData({ secrets: this.actor.isOwner });
			if (!row.classList.contains("expanded")) return;
			const summary = document.createElement("div");
			summary.className = "item-summary";
			summary.innerHTML = data.description.value;
			const properties = document.createElement("div");
			properties.className = "item-properties";
			for (const property of data.properties) {
				const tag = document.createElement("span");
				tag.className = "tag";
				tag.textContent = property;
				properties.append(tag);
			}
			summary.append(properties);
			row.append(summary);
		} else row.querySelector(".item-summary")?.remove();
	}

	/* -------------------------------------------- */

	/**
	 * Handle creating a new Owned Item for the actor using initial data defined in the HTML dataset
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onItemCreate(event) {
		event.preventDefault();
		const dataset = event.currentTarget.dataset;
		const type = dataset.type;
		const itemData = {
			name: CONFIG.Item.documentClass.defaultName({ type, parent: this.actor }),
			type,
			system: {},
			flags: { trpg: {} },
		};
		if (dataset.level !== undefined) itemData.system.level = Number(dataset.level) || 0;
		if (dataset.featCategory) itemData.flags.trpg.featCategory = dataset.featCategory;
		for (const [k, v] of Object.entries(dataset)) {
			if (["type", "level", "featCategory", "action", "tooltip"].includes(k)) continue;
			foundry.utils.setProperty(itemData.system, k, v); // "preparation.mode", "activation.type", weaponType…
		}
		if (itemData.system.activation?.type) itemData.system.activation = { cost: 1, condition: "", ...itemData.system.activation };
		return this.actor.createEmbeddedDocuments("Item", [itemData], { renderSheet: true });
	}

	/* -------------------------------------------- */

	/**
	 * Handle editing an existing Owned Item for the Actor
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onItemEdit(event) {
		event.preventDefault();
		const li = event.currentTarget.closest(".item");
		const item = this.actor.items.get(li.dataset.itemId);
		return item.sheet.render({ force: true });
	}

	/* -------------------------------------------- */

	/**
	 * Handle deleting an existing Owned Item for the Actor
	 * @param {Event} event   The originating click event
	 * @private
	 */
	async _onItemDelete(event) {
		event.preventDefault();
		const li = event.currentTarget.closest(".item");
		const item = this.actor.items.get(li.dataset.itemId);
		if (!item) return;
		if (await confirmDelete(item.name, event, "item")) return item.delete();
	}

	/* -------------------------------------------- */

	/**
	 * Handle displaying the property attribution tooltip when a property is hovered over.
	 * @param {Event} event   The originating mouse event.
	 * @private
	 */
	async _onPropertyAttribution(event) {
		const target = event.currentTarget;
		const existingTooltip = target.querySelector("div.tooltip");
		const property = target.dataset.property;
		if (existingTooltip || !property) return;
		const data = this.actor.system;
		let attributions;
		switch (property) {
			case "attributes.ac":
				attributions = this._prepareArmorClassAttribution(data);
				break;
		}
		if (!attributions) return;
		const html = await new PropertyAttribution(this.actor, attributions, property).renderTooltip();
		if (target.isConnected && !target.querySelector("div.tooltip")) target.append(html);
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling an Ability check, either a test or a saving throw
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onRollAbilityTest(event) {
		event.preventDefault();
		let ability = event.currentTarget.parentElement.dataset.ability;
		return this.actor.rollAbility(ability, { event: event });
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling an Ability check, either a test or a saving throw
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onRollSaveTest(event) {
		event.preventDefault();
		let save = event.currentTarget.parentElement.dataset.save;
		return this.actor.rollAbilitySave(save, { event: event });
	}

	/* -------------------------------------------- */

	/**
	 * Handle rolling a Skill check
	 * @param {Event} event   The originating click event
	 * @private
	 */
	_onRollSkillCheck(event) {
		event.preventDefault();
		const skill = event.currentTarget.parentElement.dataset.skill;
		return this.actor.rollSkill(skill, { event: event });
	}

	/* -------------------------------------------- */

	/**
	 * Handle toggling Saving Throw proficiency level
	 * @param {Event} event     The originating click event
	 * @private
	 */
	_onToggleSaveProficiency(event) {
		event.preventDefault();
		const field = event.currentTarget.previousElementSibling;
		return this.actor.update({ [field.name]: 1 - parseInt(field.value) });
	}

	/* -------------------------------------------- */

	/**
	 * Handle toggling of filters to display a different set of owned items
	 * @param {Event} event     The click event which triggered the toggle
	 * @private
	 */
	_onToggleFilter(event) {
		event.preventDefault();
		const li = event.currentTarget;
		const set = this._filters[li.parentElement.dataset.filter];
		const filter = li.dataset.filter;
		if (set.has(filter)) set.delete(filter);
		else set.add(filter);
		return this.render();
	}

	/* -------------------------------------------- */

	/**
	 * Handle spawning the ProficiencySelector application to configure armor, weapon, and tool proficiencies.
	 * @param {Event} event  The click event which originated the selection
	 * @private
	 */
	_onProficiencySelector(event) {
		event.preventDefault();
		const a = event.currentTarget;
		const label = a.parentElement.querySelector("label");
		const options = { name: a.dataset.target, title: label.innerText, type: a.dataset.type };
		if (options.type === "tool") options.sortCategories = true;
		return new ProficiencySelector({ ...options, document: this.actor }).render({ force: true });
	}

	/* -------------------------------------------- */

	/**
	 * Handle spawning the TraitSelector application which allows a checkbox of multiple trait options
	 * @param {Event} event   The click event which originated the selection
	 * @private
	 */
	_onTraitSelector(event) {
		event.preventDefault();
		const a = event.currentTarget;
		const label = a.parentElement.querySelector("label");
		const choices = CONFIG.TRPG[a.dataset.options];
		const options = { name: a.dataset.target, title: label.innerText, choices };
		return new TraitSelector({ ...options, document: this.actor }).render({ force: true });
	}
}

function injectActorSheet(app, html) {
	if (!game.settings.get("trpg", "customizeSkills")) return;
	const actor = app.actor;
	for (const list of html.querySelectorAll(".skills-list")) list.classList.add("skill-customize");
	for (const row of html.querySelectorAll(".skills-list .skill, .attribute .skill")) {
		const skill = row.dataset.skill;
		const key = skill ?? row.dataset.save;
		const anchor = row.querySelector(skill ? ".skill-ability" : ".save-name");
		if (!key || !anchor) continue;

		const input = document.createElement("input");
		input.type = "text";
		input.size = 2;
		input.className = "skill-cust-bonus";
		const flag = `${key}.skill-bonus`;
		const restore = () => { input.value = actor.getFlag("trpg", flag) || "-"; };
		restore();
		input.addEventListener("click", () => input.select());
		input.addEventListener("change", async () => {
			const bonus = input.value.trim();
			try {
				if (bonus === "-" || bonus === "0" || bonus === "") {
					await actor.unsetFlag("trpg", flag);
				} else {
					const roll = await new foundry.dice.Roll(`1d20 + ${bonus}`).evaluate({ allowInteractive: false });
					if (Number.isFinite(roll.total)) await actor.setFlag("trpg", flag, bonus);
				}
			} catch (error) {
				ui.notifications.warn(error.message);
			} finally {
				restore();
			}
		});
		anchor.after(input);
		if (!skill) continue;
		const select = document.createElement("select");
		select.className = "skill-ability-select";
		const skillLabel = row.querySelector(".skill-name")?.textContent?.trim();
		if (skillLabel) select.setAttribute("aria-label", `${game.i18n.localize("TRPG.Ability")}: ${skillLabel}`);
		for (const ability of Object.keys(actor.system.abilities)) {
			if (ability === "hon" && !game.settings.get("trpg", "idjMode")) continue;
			const label = CONFIG.TRPG.abilityAbbreviations[ability]?.toLocaleUpperCase() ?? ability;
			select.add(new Option(label, ability, false, ability === actor.system.skills[skill].ability));
		}
		select.addEventListener("change", () => actor.update({ [`system.skills.${skill}.ability`]: select.value }));
		anchor.replaceWith(select);
	}
}
