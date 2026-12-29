import { postManeuverTargets } from "../target-results.js";
import { syncVitals } from "../defesas.js";
import { conHpLoss, healAbilities, hpLevels } from "../dano-habilidade.js";
import { spendTurn } from "../acoes.js";
import { clearShortMagic, spendOnce } from "../magia-ativa.js";
import { stepSize } from "../rules.js";
import { checkExtras, helpOptions, postCheck } from "../testes.js";
import { clearToggleEffects } from "../habilidade-ativa.js";
import { getMessageMode } from "../dice/message-mode.js";
import LongRestDialog from "../apps/long-rest.js";
import SelectItemsPrompt from "../apps/select-items-prompt.js";
import { TRPG } from "../config.js";
import { d20Roll, damageRoll } from "../dice.js";
import { EffectSet, collectEffects, damageReductionText, energyResistanceText, markAgainst } from "../efeitos.js";
import Item5e, { withSpendLock } from "../item/entity.js";
import { allyDied } from "../aliados-mesa.js";
import { carryLimits, convertCurrencyToGold, abilityDC, conditionModifiers, dcBonusFor, flagList, hpState, payMagicPoints, planReprepare, sizeModifiers } from "../rules.js";

/** Fila das gravações de PV (separada da de PM). */
const HP_QUEUE = "_trpgHpQueue";

/**
 * Extend the base Actor class to implement additional system-specific logic.
 * @extends {Actor}
 */
export default class Actor5e extends foundry.documents.Actor {
	/**
	 * The data source for Actor5e.classes allowing it to be lazily computed.
	 * @type {Object<string, Item5e>}
	 * @private
	 */
	_classes = undefined;

	/* -------------------------------------------- */
	/*  Properties                                  */
	/* -------------------------------------------- */

	/**
	 * A mapping of classes belonging to this Actor.
	 * @type {Object<string, Item5e>}
	 */
	get classes() {
		if (this._classes !== undefined) return this._classes;
		if (!["character", "npc"].includes(this.type)) return (this._classes = {});
		return (this._classes = this.items
			.filter((item) => item.type === "class")
			.reduce((obj, cls) => {
				obj[cls.name.slugify({ strict: true })] = cls;
				return obj;
			}, {}));
	}

	/* -------------------------------------------- */
	/*  Methods                                     */
	/* -------------------------------------------- */

	/** @override */
	prepareData() {
		this._preparationWarnings = [];
		super.prepareData();

		const skills = this.system.skills;
		for (let key in skills) {
			let skill = skills[key];
			const bonus = String(this.getFlag("trpg", `${key}.skill-bonus`) ?? "").replace(/\s+/g, "");
			// "+ 2" vira +2; fórmula com dado ("1d4") não entra no total fixo da ficha, mas não apaga a penalidade
			const bonusAsInt = /^[+-]?\d+$/.test(bonus) ? parseInt(bonus) : 0;
			const pen = skill.pda ? Number(this.system.attributes.penalidadeArmadura) || 0 : 0;
			skill.total += bonusAsInt + pen;
		}

		const saves = this.system.saves;
		for (let key in saves) {
			let save = saves[key];
			const bonus = String(this.getFlag("trpg", `${key}.skill-bonus`) ?? "").replace(/\s+/g, "");
			if (/^[+-]?\d+$/.test(bonus)) save.save += parseInt(bonus);
		}

		// iterate over owned items and recompute attributes that depend on prepared actor data
		this.items.forEach((item) => item.prepareFinalAttributes());
	}

	/* -------------------------------------------- */

	/** @override */
	prepareBaseData() {
		this._prepareBaseArmorClass(this);
		switch (this.type) {
			case "character":
				return this._prepareCharacterData(this);
			case "npc":
				return this._prepareNPCData(this);
		}
	}

	/* --------------------------------------------- */

	/** @override */

	/* -------------------------------------------- */

	/** @override */
	prepareDerivedData() {
		const actorData = this;
		const data = actorData.system;
		const flags = actorData.flags.trpg || {};
		const bonuses = foundry.utils.getProperty(data, "bonuses.abilities") || {};
		const negLevels = Math.max(0, parseInt(flags.negativeLevels) || 0);
		data.attributes.negativeLevels = negLevels;

		// Tamanho (p. 230) e condições ativas (p. 239) — ver module/rules.js
		const cond = conditionModifiers([...(this.statuses ?? [])]);
		data.attributes.conditionMods = cond;

		// Efeitos dos livros (talentos, raça, classe, itens): bônus de habilidade primeiro, o resto depois dos modificadores
		this._bookEffects = collectEffects(this);
		data.attributes.sizeSteps = this._bookEffects.sum(["size"]).total; // Aumentar Pessoa
		data.attributes.sizeMods = sizeModifiers(stepSize(data.traits?.size, data.attributes.sizeSteps));

		// Ability modifiers (supports temporary ability modifier delta in flags.trpg.abilityTemp)
		// Bônus de CD = bônus fixo da ficha + condicionais de alvo "CD" marcados como "sempre" (a CD não é rolada,
		// então só os "sempre" valem). Vale para habilidades (abl.dc) e magias (Item5e.getSaveDC).
		// CD: bônus de efeitos + condicionais de CD cadastrados pelo jogador (todas / habilidades / magias / lista /
		// escola-elemento). As magias somam os de lista e escola em Item5e#getSaveDC.
		const dcEffect = Number.isNumeric(data.bonuses?.spell?.dc) ? parseInt(data.bonuses.spell.dc) : 0;
		const dcConds = flagList(this.flags?.trpg?.conditionals).filter((c) => String(c?.target ?? "").startsWith("dc")).map((c) => ({ target: c.target, value: c.value }));
		for (const e of this._bookEffects.list) if (!e.when && !e.with && e.target.startsWith("dc")) dcConds.push({ target: e.target, value: this._bookEffects.valueOf(e) ?? 0 });
		data.attributes.dcConditionals = dcConds;
		data.attributes.dcBonusEffect = dcEffect;
		data.attributes.dcBonusTotal = dcEffect + dcBonusFor(dcConds, {}); // vale para tudo
		data.attributes.dcBonusSpell = dcEffect + dcBonusFor(dcConds, { kind: "spell" }); // todas as magias
		const dcBonus = dcEffect + dcBonusFor(dcConds, { kind: "ability" }); // habilidades e talentos
		const saveBonus = Number.isNumeric(bonuses.save) ? parseInt(bonuses.save) : 0;
		const checkBonus = Number.isNumeric(bonuses.check) ? parseInt(bonuses.check) : 0;
		for (let [id, abl] of Object.entries(data.abilities)) {
			const tempDelta = parseInt(flags.abilityTemp?.[id]) || 0;
			const condDelta = id === "str" ? cond.str : id === "dex" ? cond.dex : 0; // fatigado/exausto/enredado
			abl.temp = tempDelta;
			abl.bookBonus = this._bookEffects.sum([id]).total;
			// Dano de habilidade (p. 239): veneno, doença, magia. O permanente fica à parte
			abl.damage = Math.max(0, parseInt(flags.abilityDamage?.[id]) || 0);
			abl.loss = Math.max(0, parseInt(flags.abilityLoss?.[id]) || 0);
			abl.effectiveValue = Math.max(0, (Number(abl.value) || 0) + tempDelta + condDelta + abl.bookBonus - abl.damage - abl.loss);
			abl.left = Math.max(0, abl.effectiveValue - condDelta); // sem as condições: é este que chega a 0
			// Paralisado (p. 239): Força e Destreza efetivas 0
			if (cond.zeroStrDex && (id === "str" || id === "dex")) abl.effectiveValue = 0;
			abl.mod = Math.floor((abl.effectiveValue - 10) / 2);
			abl.checkBonus = checkBonus;
			// CD de habilidade de classe/talento = 10 + ½ nível + mod (a CD de MAGIA é outra: Item5e.getSaveDC)
			abl.dc = abilityDC(data.details.level || 0, abl.mod, dcBonus);
		}

		const book = (this._bookEffects = collectEffects(this)); // refeito com os modificadores já calculados

		// Saves — Tormenta RPG: ½ nível + mod + outros − níveis negativos ± condições (sem treino)
		for (let [id, abl] of Object.entries(data.saves)) {
			abl.proficient = 0;
			abl.mod = data.abilities[abl.ability].mod;
			abl.prof = Math.floor((data.details.level || 0) / 2);
			abl.saveBonus = saveBonus;
			abl.condMod = cond.save + (id === "reflex" ? cond.reflex : 0);
			abl.bookBonus = book.sum(["all", "save", `save.${id}`]).total;
			abl.save = abl.mod + abl.prof + abl.saveBonus + abl.condMod + abl.bookBonus - negLevels;
		}

		// Deslocamento: só aumenta os que a criatura já tem; escalar, nadar, voar e cavar valem o maior
		const move = data.attributes.movement;
		if (move) {
			move.walk = Math.max(0, (Number(move.walk) || 0) + book.sum(["speed", "speed.walk"]).total);
			for (const k of ["climb", "swim", "fly", "burrow"]) move[k] = Math.max(Number(move[k]) || 0, ...book.active([`speed.${k}`]).map((e) => book.valueOf(e) ?? 0));
		}

		// Inventory encumbrance
		data.attributes.encumbrance = this._computeEncumbrance(actorData);
		// Carga acima de 3 × Força (p. 141): −3 m; anões ignoram no deslocamento (as perícias ficam em _prepareSkills)
		this._heavyLoad = this.type === "character" && data.attributes.encumbrance.heavy && Boolean(game.settings.get("trpg", "loadPenalty"));
		if (this._heavyLoad && move?.walk && !/^an[ãa]o|^an[ãa]\b/i.test(String(data.details.race ?? "").trim())) move.walk = Math.max(0, move.walk - 3);

		// Foco em Armadura: penalidade menor na armadura escolhida
		const penalty = this.items.reduce((sum, i) => sum + (i.type === "equipment" && i.system.equipped ? Number(i.system.stealth) || 0 : 0), 0);
		const relief = book.sum(["armorPenalty"]).total;
		if (relief && penalty < 0) data.attributes.penalidadeArmadura = Math.min(0, penalty + relief);

		// Prepare skills
		this._prepareSkills(actorData, bonuses, checkBonus);

		// Reset class store to ensure it is updated with any changes
		this._classes = undefined;

		// Cache labels
		this.labels = {};
		if (this.type === "npc") {
			this.labels["creatureType"] = this.constructor.formatCreatureType(data.details.type);
		}

		// Prepare spell-casting data
		this._computeSpellcastingProgression(this);

		// Prepare armor class data
		const ac = this._computeArmorClass(data);
		this.armor = ac.equippedArmor || null;
		this.shield = ac.equippedShield || null;
		if (ac.warnings) this._preparationWarnings.push(...ac.warnings);

		// PV e PM de talentos e itens postos à mão (os do assistente já estão no valor gravado). Quem não tem PM não ganha
		const levels = this.items.reduce((n, i) => n + (i.type === "class" && i.flags?.trpg?.plan !== "class:em-branco" ? parseInt(i.system.levels) || 0 : 0), 0);
		const hp = data.attributes.hp;
		const mp = data.attributes.mp;
		for (const [pool, extra] of [[hp, book.sum(["hp"]).total + book.sum(["hp.level"]).total * (this.type === "npc" ? data.details.level || 0 : levels)], [mp, Number(mp?.max) ? book.sum(["mp"]).total : 0]]) {
			if (!pool) continue;
			pool.base = Number(pool.max) || 0;
			pool.extra = extra;
			if (extra) pool.max = Math.max(0, pool.base + extra);
		}
		// Constituição perdida para sempre: menos PV por nível. O que é temporário (dano, magia, item) não muda PV nem PM: regra da mesa
		if (hp) {
			const con = data.abilities.con ?? {};
			hp.conLoss = con.loss ? conHpLoss({ value: Number(con.value) || 0, hurt: con.loss, levels: hpLevels(this), max: Number(hp.max) || 0 }) : 0;
			if (hp.conLoss) hp.max -= hp.conLoss;
		}

		// PV negativos (regra da mesa): estado e limite de morte (−metade dos PV máximos)
		if (hp) Object.assign(hp, hpState(hp.value, Number(hp.max) || 0, this.type === "npc" && ["construto", "mortoVivo"].includes(data.details.type?.value)));
	}

	/* -------------------------------------------- */

	/**
	 * Return the amount of experience required to gain a certain character level.
	 * @param level {Number}  The desired level
	 * @return {Number}       The XP required
	 */
	getLevelExp(level) {
		const levels = CONFIG.TRPG.CHARACTER_EXP_LEVELS;
		return levels[Math.min(level, levels.length - 1)];
	}

	/* -------------------------------------------- */

	/**
	 * Return the amount of experience granted by killing a creature of a certain CR.
	 * @param cr {Number}     The creature's challenge rating
	 * @return {Number}       The amount of experience granted per kill
	 */
	getCRExp(cr) {
		return Math.round((Number(cr) || 0) * 300);
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	getRollData() {
		const data = super.getRollData();
		data.prof = this.system.attributes.prof || 0;
		data.classes = Object.entries(this.classes).reduce((obj, e) => {
			const [slug, cls] = e;
			obj[slug] = cls.system;
			return obj;
		}, {});
		return data;
	}

	/* -------------------------------------------- */

	/**
	 * Given a list of items to add to the Actor, optionally prompt the
	 * user for which they would like to add.
	 * @param {Array.<Item5e>} items - The items being added to the Actor.
	 * @param {boolean} [prompt=true] - Whether or not to prompt the user.
	 * @returns {Promise<Item5e[]>}
	 */
	async addEmbeddedItems(items, prompt = true) {
		let itemsToAdd = items;
		if (!items.length) return [];

		// Obtain the array of item creation data
		let toCreate = [];
		if (prompt) {
			const itemIdsToAdd = await SelectItemsPrompt.create(items, {
				hint: game.i18n.localize("TRPG.AddEmbeddedItemPromptHint"),
			});
			for (let item of items) {
				if ((itemIdsToAdd ?? []).includes(item.id)) toCreate.push(item.toObject());
			}
		} else {
			toCreate = items.map((item) => item.toObject());
		}

		// Create the requested items
		if (itemsToAdd.length === 0) return [];
		return Item5e.createDocuments(toCreate, { parent: this });
	}

	/* -------------------------------------------- */

	/**
	 * Get a list of features to add to the Actor when a class item is updated.
	 * Optionally prompt the user for which they would like to add.
	 */
	async getClassFeatures({ className, subclassName, level } = {}) {
		const existing = new Set(this.items.map((i) => i.name));
		const features = await Actor5e.loadClassFeatures({ className, subclassName, level });
		return features.filter((f) => !existing.has(f.name)) || [];
	}

	/* -------------------------------------------- */

	/**
	 * Return the features which a character is awarded for each class level
	 * @param {string} className        The class name being added
	 * @param {string} subclassName     The subclass of the class being added, if any
	 * @param {number} level            The number of levels in the added class
	 * @param {number} priorLevel       The previous level of the added class
	 * @return {Promise<Item5e[]>}     Array of Item5e entities
	 */
	static async loadClassFeatures({ className = "", subclassName = "", level = 1, priorLevel = 0 } = {}) {
		className = className.toLowerCase();
		subclassName = subclassName.slugify();

		// Get the configuration of features which may be added
		const clsConfig = CONFIG.TRPG.classFeatures[className];
		if (!clsConfig) return [];

		// Acquire class features
		let ids = [];
		for (let [l, f] of Object.entries(clsConfig.features || {})) {
			l = parseInt(l);
			if (l <= level && l > priorLevel) ids = ids.concat(f);
		}

		// Acquire subclass features
		const subConfig = clsConfig.subclasses[subclassName] || {};
		for (let [l, f] of Object.entries(subConfig.features || {})) {
			l = parseInt(l);
			if (l <= level && l > priorLevel) ids = ids.concat(f);
		}

		// Load item data for all identified features
		const features = [];
		for (let id of ids) {
			const [, packageId, packName] = id.split(".");
			if (!game.packs.has(`${packageId}.${packName}`)) continue;
			const feature = await foundry.utils.fromUuid(id);
			if (feature) features.push(feature);
		}

		// Class spells should always be prepared
		for (const feature of features) {
			if (feature.type === "spell") {
				const preparation = feature.system.preparation;
				preparation.mode = "always";
				preparation.prepared = true;
			}
		}
		return features;
	}

	/* -------------------------------------------- */
	/*  Data Preparation Helpers                    */
	/* -------------------------------------------- */

	/**
	 * Prepare Character type specific data
	 */
	_prepareCharacterData(actorData) {
		const data = actorData.system;

		// Determine character level and available hit dice based on owned Class items
		const [level, hd, babTotal, pda] = this.items.reduce(
			(arr, item) => {
				if (item.type === "class") {
					const classLevels = parseInt(item.system.levels) || 1;
					arr[0] += classLevels;
					arr[1] += classLevels - (parseInt(item.system.hitDiceUsed) || 0);
					arr[2] += Math.floor(classLevels * (CONFIG.TRPG.classBABFormulas[item.system.bab] ?? 0));
				}
				if (item.type === "equipment" && item.system.equipped) {
					arr[3] += Number(item.system.stealth) || 0;
				}
				return arr;
			},
			[0, 0, 0, 0]
		);
		data.details.level = level;
		data.details.halfLevel = Math.floor(level / 2);
		data.attributes.hd = hd;
		const babBonus = parseInt(this.flags?.trpg?.babBonus) || 0;
		data.attributes.bab.base = babTotal;
		data.attributes.bab.value = babTotal;
		data.attributes.bab.total = babTotal + babBonus;
		data.attributes.penalidadeArmadura = pda;

		// Character proficiency bonus
		data.attributes.prof = Math.floor((level + 7) / 4);

		// Experience required for next level
		const xp = data.details.xp;
		xp.max = this.getLevelExp(level || 1);
		const prior = this.getLevelExp(Math.max(0, level - 1)) || 0;
		const required = xp.max - prior || 1; // nível máximo: evita divisão por zero (barra NaN)
		const pct = xp.max > prior ? Math.round(((xp.value - prior) * 100) / required) : xp.value >= xp.max ? 100 : 0;
		xp.pct = Math.clamp(pct, 0, 100);
	}

	/* -------------------------------------------- */

	/**
	 * Prepare NPC type specific data
	 */
	_prepareNPCData(actorData) {
		const data = actorData.system;

		// Penalidade de armadura (o personagem soma a dele em _prepareCharacterData)
		data.attributes.penalidadeArmadura = this.items.reduce((sum, i) => sum + (i.type === "equipment" && i.system.equipped ? Number(i.system.stealth) || 0 : 0), 0);

		// Kill Experience
		data.details.xp.value = this.getCRExp(data.details.cr);

		data.details.level = Math.max(0, Number(data.details.level) || 0);
		data.details.halfLevel = Math.floor(data.details.level / 2);

		// Proficiency
		data.attributes.prof = Math.floor((Math.max(data.details.cr, 1) + 7) / 4);

		// Spellcaster Level
		if (data.attributes.spellcasting && !Number.isNumeric(data.details.spellLevel)) {
			data.details.spellLevel = Math.max(data.details.cr, 1);
		}
	}

	/* -------------------------------------------- */

	/**
	 * Prepare skill checks.
	 * @param actorData
	 * @param bonuses Global bonus data.
	 * @param checkBonus Ability check specific bonus.
	 * @private
	 */
	_prepareSkills(actorData, bonuses, checkBonus) {
		const data = actorData.system;
		const flags = actorData.flags.trpg || {};

		// Skill modifiers
		const feats = TRPG.characterFlags;
		const athlete = flags.remarkableAthlete;
		const joat = flags.jackOfAllTrades;
		const observant = flags.observantFeat;
		const skillBonus = Number.isNumeric(bonuses.skill) ? parseInt(bonuses.skill) : 0;
		for (let [id, skl] of Object.entries(data.skills)) {
			skl.value = Math.clamp(Number(skl.value).toNearest(0.5), 0, 2) ?? 0;

			// Remarkable
			if (athlete && skl.value < 0.5 && feats.remarkableAthlete.abilities.includes(skl.ability)) {
				skl.value = 0.5;
			}

			// Jack of All Trades
			if (joat && skl.value < 0.5) {
				skl.value = 0.5;
			}

			// Compute modifier (treinada = nível + 3; sem treino = ½ nível — p. 78), −1 por nível negativo
			skl.bonus = checkBonus + skillBonus;
			// "Pode usar Destreza no lugar da Força" (Ágil…): troca só quando melhora
			const swap = this._bookSkillAbility(id);
			if (swap && data.abilities[swap].mod > data.abilities[skl.ability].mod) skl.ability = swap;
			skl.mod = data.abilities[skl.ability].mod;
			skl.prof = skl.value ? 3 + data.details.level : Math.floor(data.details.level / 2);
			skl.autoMod = this._skillAutoModifier(id, skl.ability) + (this._heavyLoad && ["acr", "ath", "fur", "lad"].includes(id) ? -2 : 0);
			skl.bookBonus = this.bookEffects.sum(["all", "skill", `skill.${id}`]).total;
			skl.total = skl.mod + skl.prof + skl.bonus + skl.autoMod + skl.bookBonus - (data.attributes.negativeLevels || 0);

			// Compute passive bonus
			// const passive = observant && (feats.observantFeat.skills.includes(id)) ? 5 : 0;
			// skl.passive = 10 + skl.total + passive;
		}
	}

	/* -------------------------------------------- */

	/** Efeitos dos livros já somáveis (module/efeitos.js). */
	get bookEffects() {
		return (this._bookEffects ??= new EffectSet([]));
	}

	/**
	 * Reserva de PM de uma classe (p. 45: PM de classes diferentes não se somam). A primeira classe que conjura usa a
	 * reserva principal da ficha; as outras ficam em flags.trpg.mp.<classe>.
	 * @param {string} [classId]  código da classe no livro
	 * @returns {{value:number, max:number, temp:number, tempmax:number, path:string, classId:string}}
	 */
	mpPool(classId = "") {
		const own = classId && classId !== this.flags?.trpg?.mpClass ? this.flags?.trpg?.mp?.[classId] : null;
		if (own?.max === undefined || own.max === null) return { ...this.system.attributes.mp, path: "system.attributes.mp", classId: "" };
		return { value: Number(own.value) || 0, max: Number(own.max) || 0, temp: 0, tempmax: 0, path: `flags.trpg.mp.${classId}`, classId };
	}

	/** Reservas além da principal que ainda existem: [mpPool]. */
	get extraMpPools() {
		return Object.keys(this.flags?.trpg?.mp ?? {}).map((id) => this.mpPool(id)).filter((p) => p.classId && p.max > 0);
	}

	/** Gravação depois de pagar PM de uma reserva (a principal também guarda os temporários). */
	static mpUpdates(pool, paid) {
		return { [`${pool.path}.value`]: paid.value, ...(pool.classId ? {} : { "system.attributes.mp.temp": paid.temp }) };
	}

	/** Habilidade que um talento deixa usar nesta perícia, se houver. */
	_bookSkillAbility(skillId) {
		for (const i of this.items) {
			const to = i.flags?.trpg?.sets?.[skillId];
			if (to) return to;
		}
		return null;
	}

	/** De onde vem um bônus: [{ source, value }] dos alvos pedidos. */
	explainBonus(targets) {
		return this.bookEffects.sum(targets).parts;
	}

	/** Redução de dano em texto ("5/adamante; 3"): a digitada na ficha e a das habilidades. */
	getDamageReduction() {
		return damageReductionText(this.flags?.trpg?.rd ?? "", this.bookEffects);
	}

	/** Cura acelerada em texto ("5/ácido ou fogo"): a digitada na ficha ou a maior das habilidades. */
	getFastHealing() {
		const own = Math.max(0, ...(this.bookEffects?.active(["fastHeal"]) ?? []).map((e) => this.bookEffects.valueOf(e) ?? 0));
		return String(this.flags?.trpg?.fastHeal ?? "").trim() || (own ? String(own) : "");
	}

	/** Itens mágicos em uso: { used, max, over } (limite de quatro, p. 251). */
	get magicUse() {
		return this.bookEffects?.magicUse ?? { used: 0, max: 4, over: new Set() };
	}

	/** Bônus em testes de resistência contra magia (Resistência a Magia, armaduras e criaturas): vale o maior. */
	get magicResistance() {
		const own = Math.max(0, ...(this.bookEffects?.active(["rm"]) ?? []).map((e) => this.bookEffects.valueOf(e) ?? 0));
		return Math.max(own, parseInt(this.flags?.trpg?.rm) || 0);
	}

	/** Resistência a energia em texto ("fogo 10; frio 5"). */
	getEnergyResistance() {
		return energyResistanceText(this.flags?.trpg?.re ?? "", this.bookEffects);
	}

	/**
	 * Condicionais cadastrados na aba Combate (flags.trpg.conditionals) que valem para um teste.
	 * Alvos: "all", "attack", "attack.melee", "attack.ranged", "save", "save.<fortitude|reflex|will>",
	 * "skill", "skill.<id>", "ability", "maneuver", "maneuver.<id>", "dc".
	 * @param {string[]} targets   alvos que este teste aceita (ex.: ["all","save","save.will"])
	 * @returns {{id:string,name:string,value:string,active:boolean}[]}
	 */
	getConditionals(targets = []) {
		const list = flagList(this.flags?.trpg?.conditionals);
		const wanted = new Set(targets);
		const own = list
			.filter((c) => c && String(c.value ?? "").trim() && wanted.has(c.target || "all"))
			.map((c) => ({ id: c.id, name: c.name || "Condicional", value: String(c.value).trim(), active: Boolean(c.always) }));
		// Curar a si mesmo: −5 (p. 85), menos para quem é Autossuficiente
		const self = wanted.has("skill.cur") && !this.items?.some?.((i) => i.type === "feat" && /^autossuficiente/i.test(i.name)) ? [{ id: "sit-autocura", name: "Cura em si mesmo", value: "-5", active: false }] : [];
		return [...own, ...self, ...this.bookEffects.situational([...wanted])];
	}

	/* -------------------------------------------- */

	/**
	 * Dados de uma manobra (flags.trpg.maneuvers.<id>) com o bônus total calculado.
	 * Manobra = jogada de ataque corpo a corpo (p. 226): BBA + atributo (padrão For) + tamanho de manobra
	 * + bônus geral de manobra + bônus da manobra + condições − níveis negativos.
	 * Fintar = teste de Enganação (p. 227) com atributo trocável (padrão Car).
	 * @param {string} id
	 */
	getManeuver(id) {
		const sys = this.system;
		const store = this.flags?.trpg?.maneuvers ?? {};
		const own = store[id] ?? {};
		const isFeint = id === "fintar";
		const ability = own.ability || (isFeint ? "cha" : "str");
		const abilityMod = Number(sys.abilities?.[ability]?.mod) || 0;
		const general = parseInt(store.general) || 0;
		const fx = this.bookEffects;
		const bonus = (parseInt(own.bonus) || 0) + fx.sum([`maneuver.${id}`]).total; // só para fazer
		const both = fx.sum(["maneuver"]).total; // fazer e resistir
		const neg = Number(sys.attributes?.negativeLevels) || 0;
		if (isFeint) {
			// Parte do total de Enganação mostrado na ficha (treino, bônus manual, condições, níveis negativos)
			// e troca só o atributo
			const skl = sys.skills?.eng ?? {};
			const total = (Number(skl.total) || 0) - (Number(skl.mod) || 0) + abilityMod + bonus + both;
			return { id, ability, abilityMod, bonus: bonus + both, general: 0, size: 0, total, isFeint };
		}
		const bab = Number(sys.attributes?.bab?.total) || 0;
		let size = (Number(sys.attributes?.sizeMods?.maneuver) || 0) + 4 * fx.sum(["maneuver.size"]).total;
		if (size < 0 && fx.active(["maneuver.noPenalty"]).length) size = 0;
		const cond = sys.attributes?.conditionMods ?? {};
		const condAtk = (Number(cond.attack) || 0) + (Number(cond.melee) || 0);
		const attack = fx.sum(["all", "attack", "attack.melee"]).total; // a manobra é uma jogada de ataque corpo a corpo (p. 226)
		const base = bab + abilityMod + size + general + both + attack + condAtk - neg;
		return {
			id, ability, abilityMod, bab, size, general, bonus: bonus + both + attack, condAtk, total: base + bonus, isFeint,
			resist: base + fx.sum(["maneuver.resist", `maneuver.resist.${id}`]).total,
			// O bônus de tamanho do outro lado some: sempre, ou só quando ele resiste
			negates: Boolean(fx.active(["maneuver.negate"]).length),
			negatesResisting: Boolean(fx.active(["maneuver.negate", "maneuver.negate.resist"]).length),
		};
	}

	/**
	 * Rola uma manobra (ou Fintar). Clique abre a janela com condicionais; Shift rola direto.
	 * @param {string} id   agarrar | atropelar | derrubar | desarmar | empurrar | separar | fintar
	 * @param {object} options
	 */
	async rollManeuver(id, options = {}) {
		const m = this.getManeuver(id);
		const label = CONFIG.TRPG.maneuvers?.[id] ?? id;
		const parts = ["@total"];
		const data = { total: m.total };
		// Fintar: bônus manual de Enganação com dado ("1d4") entra na rolagem, como em rolar a perícia
		const engBonus = m.isFeint ? String(this.getFlag("trpg", "eng.skill-bonus") ?? "").replace(/\s+/g, "") : "";
		if (engBonus && !/^[+-]?\d+$/.test(engBonus)) {
			parts.push("@extra");
			data.extra = engBonus;
		}
		const targets = m.isFeint ? ["all", "skill", "skill.eng", "maneuver", "maneuver.fintar"] : ["all", "attack", "attack.melee", "maneuver", `maneuver.${id}`];
		const roll = await d20Roll(
			foundry.utils.mergeObject(options, {
				parts,
				data,
				title: m.isFeint ? `Fintar (Enganação)` : `Manobra: ${label}`,
				flavor: m.isFeint ? `Fintar — Enganação (${CONFIG.TRPG.abilityAbbreviations?.[m.ability] ?? m.ability})` : `Manobra: ${label} — teste oposto`,
				conditionals: this.getConditionals(targets),
				messageData: {
					speaker: options.speaker || foundry.documents.ChatMessage.getSpeaker({ actor: this }),
					"flags.trpg.roll": { type: "maneuver", maneuverId: id },
				},
			}),
		);
		// Com alvos marcados, eles respondem o teste oposto na hora
		if (roll) await spendTurn(this, "std").catch((err) => console.error(err));
		if (roll) await postManeuverTargets(this, id, roll).catch((err) => console.error(err));
		return roll;
	}

	/* -------------------------------------------- */

	/**
	 * Variáveis em português para fórmulas livres: @for @des @con @int @sab @car (modificadores),
	 * @nivel, @meionivel, @bba (+ tudo do getRollData, ex.: @abilities.str.mod).
	 */
	getPortugueseRollData() {
		const s = this.system;
		const m = (k) => Number(s.abilities?.[k]?.mod) || 0;
		const level = Number(s.details?.level) || 0;
		return { ...this.getRollData(), for: m("str"), des: m("dex"), con: m("con"), int: m("int"), sab: m("wis"), car: m("cha"), hon: m("hon"), nivel: level, meionivel: Math.floor(level / 2), bba: Number(s.attributes?.bab?.total) || 0 };
	}

	/**
	 * Total de uma rolagem personalizada "tipo perícia": mod do atributo + (treinada ? nível + 3 : ½ nível)
	 * + bônus + condições − níveis negativos (mesma regra das perícias, p. 78).
	 * @param {{ability?:string, trained?:boolean, bonus?:string|number}} r
	 */
	getCustomRollTotal(r = {}) {
		const s = this.system;
		const level = Number(s.details?.level) || 0;
		const mod = Number(s.abilities?.[r.ability || "str"]?.mod) || 0;
		const prof = r.trained ? level + 3 : Math.floor(level / 2);
		const cond = Number(s.attributes?.conditionMods?.skill) || 0;
		return mod + prof + (parseInt(r.bonus) || 0) + cond - (Number(s.attributes?.negativeLevels) || 0);
	}

	/**
	 * Rola uma rolagem personalizada (flags.trpg.customRolls[index]).
	 * Tipo perícia: d20 + total, com janela de condicionais. Fórmula livre: rola a fórmula como está.
	 */
	async rollCustom(id, options = {}) {
		const r = flagList(this.flags?.trpg?.customRolls).find((x) => x.id === id);
		if (!r) return null;
		const name = r.name || "Rolagem";
		if (r.type === "formula") {
			const formula = String(r.formula || "").trim();
			if (!formula) return ui.notifications?.warn(`"${name}" não tem fórmula.`);
			const roll = new foundry.dice.Roll(formula, this.getPortugueseRollData());
			await roll.evaluate();
			return roll.toMessage({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this }), flavor: name });
		}
		return d20Roll(
			foundry.utils.mergeObject(options, {
				parts: ["@total"],
				data: { total: this.getCustomRollTotal(r) },
				title: name,
				flavor: `${name} (${CONFIG.TRPG.abilityAbbreviations?.[r.ability || "str"] ?? r.ability})`,
				conditionals: this.getConditionals(["all", "skill"]),
				messageData: { speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this }), "flags.trpg.roll": { type: "custom", id } },
			}),
		);
	}

	/* -------------------------------------------- */

	/**
	 * Modificador automático de uma perícia: tamanho em Furtividade (p. 230) e condições (p. 239).
	 * @param {string} skillId   chave da perícia (fur, prc, init…)
	 * @param {string} ability   habilidade usada (str, dex…)
	 * @returns {number}
	 */
	_skillAutoModifier(skillId, ability) {
		const attr = this.system.attributes ?? {};
		const size = attr.sizeMods ?? { stealth: 0 };
		const cond = attr.conditionMods ?? {};
		let mod = Number(cond.skill) || 0;
		if (skillId === "fur") mod += size.stealth || 0;
		if (skillId === "prc") mod += Number(cond.perception) || 0;
		if (skillId === "init") mod += Number(cond.initiative) || 0;
		if (["str", "dex"].includes(ability)) mod += Number(cond.strDexSkills) || 0;
		return mod;
	}

	/* -------------------------------------------- */

	/**
	 * Initialize derived AC fields for Active Effects to target.
	 * @param actorData
	 * @private
	 */
	_prepareBaseArmorClass(actorData) {
		const ac = actorData.system.attributes.ac;
		ac.base = 10;
		ac.shield = ac.bonus = ac.cover = 0;
		this.armor = null;
		this.shield = null;
	}

	/* -------------------------------------------- */

	/**
	 * Prepare data related to the spell-casting capabilities of the Actor
	 * @private
	 */
	_computeSpellcastingProgression(actorData) {
		const ad = actorData.system;
		const spells = ad.spells;
		const isNPC = actorData.type === "npc";

		// Spellcasting DC
		const spellcastingAbility = ad.abilities[ad.attributes.spellcasting];
		ad.attributes.spelldc = spellcastingAbility ? spellcastingAbility.dc : 10;
	}

	/* -------------------------------------------- */

	/**
	 * Determine a character's AC value from their equipped armor and shield.
	 * @param {object} data      Note that this object will be mutated.
	 * @return {{
	 *   calc: string,
	 *   value: number,
	 *   base: number,
	 *   shield: number,
	 *   bonus: number,
	 *   cover: number,
	 *   flat: number,
	 *   equippedArmor: Item5e,
	 *   equippedShield: Item5e,
	 *   warnings: string[]
	 * }}
	 * @private
	 */
	_computeArmorClass(data) {
		// Get AC configuration and apply automatic migrations for older data structures
		const ac = data.attributes.ac;
		ac.warnings = [];
		let cfg = CONFIG.TRPG.armorClasses[ac.calc];
		if (!cfg) {
			ac.calc = "flat";
			if (Number.isNumeric(ac.value)) ac.flat = Number(ac.value);
			cfg = CONFIG.TRPG.armorClasses.flat;
		}

		const armorTypes = new Set(Object.keys(CONFIG.TRPG.armorTypes));
		const { armors, shields } = this.itemTypes.equipment.reduce(
			(obj, equip) => {
				const armor = equip.system.armor;
				if (!equip.system.equipped || !armorTypes.has(armor?.type)) return obj;
				if (armor.type === "shield") obj.shields.push(equip);
				else obj.armors.push(equip);
				return obj;
			},
			{ armors: [], shields: [] }
		);

		// Determine base AC
		switch (ac.calc) {
			// Flat AC (no additional bonuses)
			case "flat": {
				// CA fixa (digitada): sem armadura/escudo/tamanho, mas as condições valem (p. 239)
				const fc = data.attributes.conditionMods ?? {};
				ac.conditions = fc.ac || 0;
				ac.value = (Number(ac.flat) || 0) + ac.conditions;
				if (fc.helpless) ac.value = 5 + (data.attributes.sizeMods?.ac || 0);
				ac.vsMelee = ac.value + (fc.acMelee || 0);
				ac.vsRanged = ac.value + (fc.acRanged || 0);
				return ac;
			}

			// Natural AC (includes bonuses)
			case "natural":
				ac.base = ac.flat;
				break;

			// Equipment-based AC
			case "default":
				ac.base = 10 + Math.floor(data.details.level / 2);
				if (armors.length) {
					if (armors.length > 1) ac.warnings.push("TRPG.WarnMultipleArmor");
					const armorData = armors[0].system.armor;
					ac.dex = Math.min(armorData.dex ?? Infinity, data.abilities.dex.mod);
					ac.base += (armorData.value ?? 0) + ac.dex;
					ac.equippedArmor = armors[0];
				} else {
					ac.dex = data.abilities.dex.mod;
					ac.base += ac.dex;
				}
				break;

			// Formula-based AC
			default:
				let formula = ac.calc === "custom" ? ac.formula : cfg.formula;
				const rollData = this.getRollData();
				try {
					const replaced = foundry.dice.Roll.replaceFormulaData(formula, rollData);
					ac.base = foundry.dice.Roll.safeEval(replaced);
				} catch (err) {
					ac.warnings.push("TRPG.WarnBadACFormula");
					const replaced = foundry.dice.Roll.replaceFormulaData(CONFIG.TRPG.armorClasses.default.formula, rollData);
					ac.base = foundry.dice.Roll.safeEval(replaced);
				}
				break;
		}

		// Equipped Shield
		if (shields.length) {
			if (shields.length > 1) ac.warnings.push("TRPG.WarnMultipleShields");
			ac.shield = shields[0].system.armor.value ?? 0;
			ac.equippedShield = shields[0];
		}

		// Compute total AC and return (+ tamanho, p. 230; ± condições, p. 239)
		const size = data.attributes.sizeMods ?? { ac: 0 };
		const cond = data.attributes.conditionMods ?? { ac: 0, helpless: false };
		ac.size = size.ac || 0;
		ac.conditions = cond.ac || 0;
		ac.book = this.bookEffects.sum(["ac"]).total;
		// Armadura Arcana: não soma com o bônus da armadura vestida (vale o maior)
		for (const e of this.bookEffects.active(["ac"]).filter((x) => x.armor)) ac.book -= Math.min(this.bookEffects.valueOf(e) ?? 0, Number(ac.equippedArmor?.system?.armor?.value) || 0);
		ac.value = ac.base + ac.shield + ac.bonus + ac.cover + ac.size + ac.conditions + ac.book;
		// Indefeso / paralisado / inconsciente: CA 5 + modificador de tamanho (p. 239)
		if (cond.helpless) ac.value = 5 + ac.size;
		// CA contra corpo a corpo / à distância quando caído (p. 230): mostrada como referência
		ac.vsMelee = ac.value + (cond.acMelee || 0);
		ac.vsRanged = ac.value + (cond.acRanged || 0);
		return ac;
	}

	/* -------------------------------------------- */

	/**
	 * Compute the level and percentage of encumbrance for an Actor.
	 *
	 * Optionally include the weight of carried currency across all denominations by applying the standard rule
	 * from the PHB pg. 143
	 * @param {Object} actorData      The data object for the Actor being rendered
	 * @returns {{max: number, value: number, pct: number}}  An object describing the character's encumbrance level
	 * @private
	 */
	_computeEncumbrance(actorData) {
		// Get the total weight from items
		const physicalItems = ["weapon", "equipment", "consumable", "tool", "backpack", "loot"];
		let weight = actorData.items.reduce((weight, i) => {
			if (!physicalItems.includes(i.type)) return weight;
			const q = i.system.quantity || 0;
			const w = i.system.weight || 0;
			return weight + q * w;
		}, 0);

		// [Optional] add Currency Weight (for non-transformed actors)
		if (game.settings.get("trpg", "currencyWeight") && actorData.system.currency) {
			const currency = actorData.system.currency;
			const numCoins = Object.values(currency).reduce((val, denom) => (val += Math.max(denom, 0)), 0);
			weight += (numCoins * CONFIG.TRPG.encumbrance.currencyPerWeight) / 100;
		}

		// Determine the encumbrance size class
		let mod =
			{
				infimo: 0.125,
				diminuto: 0.25,
				tiny: 0.5,
				sm: 1,
				med: 1,
				lg: 2,
				huge: 4,
				grg: 8,
				colossal: 10
			}[actorData.system.traits.size] || 1;
		if (this.getFlag("trpg", "powerfulBuild")) mod = Math.min(mod * 2, 8);

		// Compute Encumbrance percentage
		weight = weight.toNearest(0.1);
		const { light, max } = carryLimits(actorData.system.abilities.str.value, mod);
		const heavy = weight > light;
		const pct = max > 0 ? Math.clamp((weight * 100) / max, 0, 100) : weight > 0 ? 100 : 0;
		return { value: weight.toNearest(0.1), max, light, heavy, pct, encumbered: max > 0 && weight > max };
	}

	/* -------------------------------------------- */
	/*  Event Handlers                              */
	/* -------------------------------------------- */

	/** @inheritdoc */
	async _preCreate(data, options, user) {
		await super._preCreate(data, options, user);
		const sourceId = this._stats?.compendiumSource;
		if (sourceId?.startsWith("Compendium.")) return;

		// Some sensible defaults for convenience
		// Token size category
		const s = CONFIG.TRPG.tokenSizes[this.system.traits.size || "med"];
		const prototypeToken = { width: s, height: s };
		if (this.type === "character") Object.assign(prototypeToken, { sight: { enabled: true }, actorLink: true, disposition: data.prototypeToken?.disposition ?? 1 });
		this.updateSource({ prototypeToken });
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	async _preUpdate(changed, options, user) {
		await super._preUpdate(changed, options, user);

		// PV negativos: guarda o estado anterior; o aviso sai em _onUpdate, depois de gravar
		if (foundry.utils.hasProperty(changed, "system.attributes.hp.value") || foundry.utils.hasProperty(changed, "system.attributes.hp.max")) {
			options.trpgHpBefore = this.system.attributes.hp?.state ?? "ok";
			options.trpgHpValue = Number(this.system.attributes.hp?.value) || 0;
		}

		// Apply changes in Actor size to Token width/height
		const newSize = foundry.utils.getProperty(changed, "system.traits.size");
		if (newSize && newSize !== this.system.traits?.size) {
			let size = CONFIG.TRPG.tokenSizes[newSize];
			if (!foundry.utils.hasProperty(changed, "prototypeToken.width")) {
				changed.prototypeToken ||= {};
				changed.prototypeToken.height = size;
				changed.prototypeToken.width = size;
			}
		}

		// Reset death save counters
		// const isDead = this.system.attributes.hp.value <= 0;
		// if ( isDead && (foundry.utils.getProperty(changed, "system.attributes.hp.value") > 0) ) {
		//   foundry.utils.setProperty(changed, "system.attributes.death.success", 0);
		//   foundry.utils.setProperty(changed, "system.attributes.death.failure", 0);
		// }
	}

	/* -------------------------------------------- */

	/**
	 * Assign a class item as the original class for the Actor based on which class has the most levels
	 * @protected
	 */
	_assignPrimaryClass() {
		const classes = this.itemTypes.class.sort((a, b) => b.system.levels - a.system.levels);
		const newPC = classes[0]?.id || "";
		return this.update({ "system.details.originalClass": newPC });
	}

	/* -------------------------------------------- */
	/*  Gameplay Mechanics                          */
	/* -------------------------------------------- */

	/** @override */
	async modifyTokenAttribute(attribute, value, isDelta, isBar) {
		if (attribute === "attributes.hp") {
			if (isDelta) return this.applyDamage(-1 * value);
			// Valor absoluto: a diferença é calculada dentro da fila, com os PV atuais
			return withSpendLock(this, () => {
				const hp = this.system.attributes.hp;
				return this._applyDamage((Number(hp.value) || 0) + (Number(hp.temp) || 0) - value);
			}, HP_QUEUE);
		} else if (attribute === "attributes.mp") {
			// Valor absoluto: a diferença é calculada dentro da fila, com o saldo atual (não o de antes do gasto pendente)
			if (isDelta) return this.reduceMagicPoints(-1 * value);
			return withSpendLock(this, () => {
				const mp = this.system.attributes.mp;
				return this._reduceMagicPoints((Number(mp.value) || 0) + (Number(mp.temp) || 0) - value);
			});
		}
		return super.modifyTokenAttribute(attribute, value, isDelta, isBar);
	}

	/* -------------------------------------------- */

	/**
	 * Apply a certain amount of damage or healing to the health pool for Actor
	 * @param {number} amount       An amount of damage (positive) or healing (negative) to sustain
	 * @param {number} multiplier   A multiplier which allows for resistance, vulnerability, or healing
	 * @return {Promise<Actor>}     A Promise which resolves once the damage has been applied
	 */
	async applyDamage(amount = 0, multiplier = 1, options = {}) {
		// Fila: dois danos quase simultâneos não podem ler os mesmos PV
		return withSpendLock(this, () => this._applyDamage(amount, multiplier, options), HP_QUEUE);
	}

	/** @private */
	async _applyDamage(amount = 0, multiplier = 1, { nonlethal = false } = {}) {
		amount = Math.floor((parseInt(amount) || 0) * (Number(multiplier) || 0));
		const hp = this.system.attributes.hp;

		// Deduct damage from temp HP first
		const tmp = parseInt(hp.temp) || 0;
		const dt = amount > 0 ? Math.min(tmp, amount) : 0;

		// Remaining goes to health. PV podem ficar negativos (regra da mesa): morre ao chegar a −metade do máximo;
		// a cura sobe a partir do valor negativo, até o máximo.
		const tmpMax = parseInt(hp.tempmax) || 0;
		const dh = Math.min(hp.value - (amount - dt), hp.max + tmpMax);

		// Update the Actor
		const updates = {
			"system.attributes.hp.temp": tmp - dt,
			"system.attributes.hp.value": dh,
		};


		// Delegate damage application to a hook
		// TODO replace this in the future with a better modifyTokenAttribute function in the core
		const allowed = Hooks.call(
			"modifyTokenAttribute",
			{
				attribute: "attributes.hp",
				value: amount,
				isDelta: false,
				isBar: true,
			},
			updates
		);
		return allowed !== false ? this.update(updates, nonlethal ? { trpgNonlethal: true } : {}) : this;
	}

	/** PV temporários: não somam com os atuais, vale o maior. */
	async applyTempHP(amount = 0) {
		const n = Math.floor(Number(amount) || 0);
		return withSpendLock(this, () => (n > (Number(this.system.attributes.hp.temp) || 0) ? this.update({ "system.attributes.hp.temp": n }) : this), HP_QUEUE);
	}

	/**
	 * Avisa no chat quando o personagem fica com PV negativos ou morre (regra da mesa).
	 * @private
	 */
	_announceHpState({ state, deathAt }, value) {
		const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
		const content = state === "morto"
			? `<p><strong>${esc(this.name)}</strong> morreu: ${value} PV (morre com ${deathAt}, metade dos PV máximos).</p>`
			: `<p><strong>${esc(this.name)}</strong> está com <strong>${value} PV</strong>. Ainda pode ser curado; morre com ${deathAt}.</p>`;
		const ChatMessage = foundry.documents.ChatMessage;
		if (typeof ChatMessage?.create !== "function") return;
		const chatData = { speaker: ChatMessage.getSpeaker({ actor: this }), flavor: state === "morto" ? "Morte" : "PV negativos", content };
		try {
			// NPC: os PV são segredo do mestre
			if (!this.hasPlayerOwner) chatData.whisper = game.users.filter((u) => u.isGM).map((u) => u.id);
			else ChatMessage.applyMode?.(chatData, game.settings.get("core", "messageMode"));
		} catch {
			/* sem ajuste de modo: mensagem pública */
		}
		void ChatMessage.create(chatData);
	}

	/** @inheritdoc */
	_onUpdate(changed, options, userId) {
		super._onUpdate(changed, options, userId);
		// Aviso de PV negativos/morte: só quem fez a alteração manda, e só quando o estado muda
		if (options?.trpgHpBefore === undefined || userId !== game.user?.id) return;
		const hp = this.system.attributes?.hp;
		if (hp?.state && hp.state !== "ok" && hp.state !== options.trpgHpBefore) {
			this._announceHpState(hp, hp.value);
			if (hp.state === "morto" && this.flags?.trpg?.ally?.of) void allyDied(this).catch((err) => console.error("TRPG | aliados", err));
		}
		if (hp?.state && !options.trpgNoVitals && Number(hp.value) !== options.trpgHpValue) void syncVitals(this, options.trpgHpValue ?? 1, { nonlethal: options.trpgNonlethal === true }).catch((err) => console.error(err));
	}

	async reduceMagicPoints(amount = 0, multiplier = 1) {
		// Mesma fila dos gastos de PM (barra do token × lançar magia não leem o mesmo saldo)
		return withSpendLock(this, () => this._reduceMagicPoints(amount, multiplier));
	}

	/** @private */
	async _reduceMagicPoints(amount = 0, multiplier = 1) {
		amount = Math.floor((parseInt(amount) || 0) * (Number(multiplier) || 0));
		const hp = this.system.attributes.mp;

		// Deduct damage from temp HP first
		const tmp = parseInt(hp.temp) || 0;
		const dt = amount > 0 ? Math.min(tmp, amount) : 0;

		// Remaining goes to health
		const tmpMax = parseInt(hp.tempmax) || 0;
		const dh = Math.clamp((Number(hp.value) || 0) - (amount - dt), 0, Math.max(0, (Number(hp.max) || 0) + tmpMax));

		// Update the Actor
		const updates = {
			"system.attributes.mp.temp": tmp - dt,
			"system.attributes.mp.value": dh,
		};

		// Delegate damage application to a hook
		// TODO replace this in the future with a better modifyTokenAttribute function in the core
		const allowed = Hooks.call(
			"modifyTokenAttribute",
			{
				attribute: "attributes.mp",
				value: amount,
				isDelta: false,
				isBar: true,
			},
			updates
		);
		return allowed !== false ? this.update(updates) : this;
	}

	/* -------------------------------------------- */

	/**
	 * Roll a Skill Check
	 * Prompt the user for input regarding Advantage/Disadvantage and any Situational Bonus
	 * @param {string} skillId      The skill id (e.g. "ins")
	 * @param {Object} options      Options which configure how the skill check is rolled
	 * @return {Promise<Roll>}      A Promise which resolves to the created Roll instance
	 */
	rollSkill(skillId, options = {}) {
		const skl = this.system.skills[skillId];
		const bonuses = foundry.utils.getProperty(this.system, "bonuses.abilities") || {};

		// Compose roll parts and data
		const parts = ["@mod"];
		const data = { mod: skl.mod + skl.prof };
		if (this.system.attributes?.negativeLevels > 0) {
			parts.push("@negLevels");
			data.negLevels = -this.system.attributes.negativeLevels;
		}
		// Talentos, raça, classe e magias: o mesmo que entra no total da ficha
		if (skl.bookBonus) {
			parts.push("@book");
			data.book = skl.bookBonus;
		}
		// Tamanho (Furtividade) e condições — o mesmo que entra no total da ficha
		if (skl.autoMod) {
			parts.push("@autoMod");
			data.autoMod = skl.autoMod;
		}
		// Penalidade de armadura (perícias marcadas com "+"): a ficha já somava no total, a rolagem não
		if (skl.pda && this.system.attributes?.penalidadeArmadura) {
			parts.push("@pda");
			data.pda = this.system.attributes.penalidadeArmadura;
		}

		// Ability test bonus
		if (bonuses.check) {
			data["checkBonus"] = bonuses.check;
			parts.push("@checkBonus");
		}

		// Skill check bonus
		if (bonuses.skill) {
			data["skillBonus"] = bonuses.skill;
			parts.push("@skillBonus");
		}

		// Add provided extra roll parts now because they will get clobbered by mergeObject below
		if (options.parts?.length > 0) {
			parts.push(...options.parts);
		}

		// Bonus
		const skillBonus = this.getFlag("trpg", `${skillId}.skill-bonus`);
		if (skillBonus) {
			parts.push("@extra");
			data.extra = String(skillBonus).replace(/\s+/g, "").replace(/^\+/, ""); // "+ 2" → 2
		}

		// Reliable Talent applies to any skill check we have full or better proficiency in
		const reliableTalent = skl.value >= 1 && this.getFlag("trpg", "reliableTalent");

		// Roll and return
		const rollData = foundry.utils.mergeObject(options, {
			parts: parts,
			data: data,
			title: game.i18n.format("TRPG.SkillPromptTitle", { skill: CONFIG.TRPG.skills[skillId] }),
			conditionals: [...this.getConditionals(["all", "skill", `skill.${skillId}`]), ...helpOptions(game.messages?.contents ?? [], this.uuid, skillId)],
			check: checkExtras(this, { skill: skillId }),
			halflingLucky: this.getFlag("trpg", "halflingLucky"),
			reliableTalent: reliableTalent,
			messageData: {
				speaker: options.speaker || foundry.documents.ChatMessage.getSpeaker({ actor: this }),
				"flags.trpg.roll": { type: "skill", skillId },
			},
		});
		return this._rollCheck(rollData, { skill: skillId, label: game.i18n.localize(CONFIG.TRPG.skills[skillId]) });
	}

	/* -------------------------------------------- */

	/**
	 * Roll a generic ability test or saving throw.
	 * Prompt the user for input on which variety of roll they want to do.
	 * @param {String}abilityId     The ability id (e.g. "str")
	 * @param {Object} options      Options which configure how ability tests or saving throws are rolled
	 */
	rollAbility(abilityId, options = {}) {
		return this.rollAbilityTest(abilityId, options);
	}

	/* -------------------------------------------- */

	/**
	 * Roll an Ability Test
	 * Prompt the user for input regarding Advantage/Disadvantage and any Situational Bonus
	 * @param {String} abilityId    The ability ID (e.g. "str")
	 * @param {Object} options      Options which configure how ability tests are rolled
	 * @return {Promise<Roll>}      A Promise which resolves to the created Roll instance
	 */
	rollAbilityTest(abilityId, options = {}) {
		const label = CONFIG.TRPG.abilities[abilityId];
		const abl = this.system.abilities[abilityId];

		// Construct parts
		const parts = ["@mod"];
		const data = { mod: abl.mod };
		if (this.system.attributes?.negativeLevels > 0) {
			parts.push("@negLevels");
			data.negLevels = -this.system.attributes.negativeLevels;
		}
		const book = this.bookEffects?.sum?.(["all", "ability"]).total ?? 0;
		if (book) {
			parts.push("@book");
			data.book = book;
		}
		// Condições (abalado etc. −2 em testes de habilidade)
		const condAbility = Number(this.system.attributes?.conditionMods?.ability) || 0;
		if (condAbility) {
			parts.push("@conditions");
			data.conditions = condAbility;
		}

		// Add feat-related proficiency bonuses
		const feats = this.flags.trpg || {};
		if (feats.remarkableAthlete && TRPG.characterFlags.remarkableAthlete.abilities.includes(abilityId)) {
			parts.push("@proficiency");
			data.proficiency = Math.ceil(0.5 * this.system.attributes.prof);
		} else if (feats.jackOfAllTrades) {
			parts.push("@proficiency");
			data.proficiency = Math.floor(0.5 * this.system.attributes.prof);
		}

		// Add global actor bonus
		const bonuses = foundry.utils.getProperty(this.system, "bonuses.abilities") || {};
		if (bonuses.check) {
			parts.push("@checkBonus");
			data.checkBonus = bonuses.check;
		}

		// Add provided extra roll parts now because they will get clobbered by mergeObject below
		if (options.parts?.length > 0) {
			parts.push(...options.parts);
		}

		// Roll and return
		const rollData = foundry.utils.mergeObject(options, {
			parts: parts,
			data: data,
			title: game.i18n.format("TRPG.AbilityPromptTitle", { ability: label }),
			conditionals: [...this.getConditionals(["all", "ability"]), ...helpOptions(game.messages?.contents ?? [], this.uuid, `ability.${abilityId}`)],
			check: checkExtras(this, { ability: abilityId }),
			halflingLucky: feats.halflingLucky,
			messageData: {
				speaker: options.speaker || foundry.documents.ChatMessage.getSpeaker({ actor: this }),
				"flags.trpg.roll": { type: "ability", abilityId },
			},
		});
		return this._rollCheck(rollData, { ability: abilityId, label });
	}

	/** Rola a perícia ou habilidade e responde o que a janela pediu: teste oposto ou ajuda (module/testes.js). */
	async _rollCheck(rollData, info) {
		const roll = await d20Roll(rollData);
		if (roll) await spendOnce(this, roll.options?.situations);
		if (roll && rollData.chatMessage !== false) await postCheck(this, info, roll).catch((err) => console.error(err));
		return roll;
	}

	/* -------------------------------------------- */

	/**
	 * Roll an Ability Saving Throw
	 * Prompt the user for input regarding Advantage/Disadvantage and any Situational Bonus
	 * @param {String} abilityId    The ability ID (e.g. "str")
	 * @param {Object} options      Options which configure how ability tests are rolled
	 * @return {Promise<Roll>}      A Promise which resolves to the created Roll instance
	 */
	rollAbilitySave(abilityId, options = {}) {
		const label = CONFIG.TRPG.saves[abilityId];
		const abl = this.system.saves[abilityId];

		// Construct parts
		const parts = ["@mod"];
		const data = { mod: abl.mod };
		if (this.system.attributes?.negativeLevels > 0) {
			parts.push("@negLevels");
			data.negLevels = -this.system.attributes.negativeLevels;
		}
		if (abl.bookBonus) {
			parts.push("@book");
			data.book = abl.bookBonus;
		}
		// Condições (abalado −2, lento −1 em Reflexos…)
		if (abl.condMod) {
			parts.push("@conditions");
			data.conditions = abl.condMod;
		}

		// Include proficiency bonus
		if (abl.prof > 0) {
			parts.push("@prof");
			data.prof = abl.prof;
		}

		// Include a global actor ability save bonus
		const bonuses = foundry.utils.getProperty(this.system, "bonuses.abilities") || {};
		if (bonuses.save) {
			parts.push("@saveBonus");
			data.saveBonus = bonuses.save;
		}

		// Add provided extra roll parts now because they will get clobbered by mergeObject below
		if (options.parts?.length > 0) {
			parts.push(...options.parts);
		}

		// Bonus
		const skillBonus = this.getFlag("trpg", `${abilityId}.skill-bonus`);
		if (skillBonus) {
			parts.push("@extra");
			data.extra = String(skillBonus).replace(/\s+/g, "").replace(/^\+/, ""); // "+ 2" → 2
		}

		// Roll and return
		const rollData = foundry.utils.mergeObject(options, {
			parts: parts,
			data: data,
			title: game.i18n.format("TRPG.SavePromptTitle", { ability: label }),
			conditionals: markAgainst(this.getConditionals(["all", "save", `save.${abilityId}`]), options.against),
			halflingLucky: this.getFlag("trpg", "halflingLucky"),
			messageData: {
				speaker: options.speaker || foundry.documents.ChatMessage.getSpeaker({ actor: this }),
				"flags.trpg.roll": { type: "save", abilityId },
			},
		});
		return d20Roll(rollData);
	}

	/* -------------------------------------------- */

	/**
	 * Perform a death saving throw, rolling a d20 plus any global save bonuses
	 * @param {Object} options        Additional options which modify the roll
	 * @return {Promise<Roll|null>}   A Promise which resolves to the Roll instance
	 */
	async rollDeathSave(options = {}) {
		// Display a warning if we are not at zero HP or if we already have reached 3
		const death = this.system.attributes.death ?? { success: 0, failure: 0 };
		if (this.system.attributes.hp.value > 0 || death.failure >= 3 || death.success >= 3) {
			ui.notifications.warn(game.i18n.localize("TRPG.DeathSaveUnnecessary"));
			return null;
		}

		// Evaluate a global saving throw bonus
		const parts = [];
		const data = {};
		const speaker = options.speaker || foundry.documents.ChatMessage.getSpeaker({ actor: this });

		// Diamond Soul adds proficiency
		if (this.getFlag("trpg", "diamondSoul")) {
			parts.push("@prof");
			data.prof = this.system.attributes.prof;
		}

		// Include a global actor ability save bonus
		const bonuses = foundry.utils.getProperty(this.system, "bonuses.abilities") || {};
		if (bonuses.save) {
			parts.push("@saveBonus");
			data.saveBonus = bonuses.save;
		}

		// Evaluate the roll
		const rollData = foundry.utils.mergeObject(options, {
			parts: parts,
			data: data,
			title: game.i18n.localize("TRPG.DeathSavingThrow"),
			halflingLucky: this.getFlag("trpg", "halflingLucky"),
			targetValue: 10,
			messageData: {
				speaker: speaker,
				"flags.trpg.roll": { type: "death" },
			},
		});
		const roll = await d20Roll(rollData);
		if (!roll) return null;

		// Take action depending on the result
		const success = roll.total >= 10;
		const d20 = roll.dice[0].total;

		let chatString;

		// Save success
		if (success) {
			let successes = (death.success || 0) + 1;

			// Critical Success = revive with 1hp
			if (d20 === 20) {
				await this.update({
					"system.attributes.death.success": 0,
					"system.attributes.death.failure": 0,
					"system.attributes.hp.value": 1,
				});
				chatString = "TRPG.DeathSaveCriticalSuccess";
			}

			// 3 Successes = survive and reset checks
			else if (successes === 3) {
				await this.update({
					"system.attributes.death.success": 0,
					"system.attributes.death.failure": 0,
				});
				chatString = "TRPG.DeathSaveSuccess";
			}

			// Increment successes
			else await this.update({ "system.attributes.death.success": Math.clamp(successes, 0, 3) });
		}

		// Save failure
		else {
			let failures = (death.failure || 0) + (d20 === 1 ? 2 : 1);
			await this.update({ "system.attributes.death.failure": Math.clamp(failures, 0, 3) });
			if (failures >= 3) {
				// 3 Failures = death
				chatString = "TRPG.DeathSaveFailure";
			}
		}

		// Display success/failure chat message
		if (chatString) {
			let chatData = { content: game.i18n.format(chatString, { name: this.name }), speaker };
			foundry.documents.ChatMessage.applyMode(chatData, getMessageMode(roll.options.messageMode));
			await foundry.documents.ChatMessage.create(chatData);
		}

		// Return the rolled result
		return roll;
	}

	/* -------------------------------------------- */

	/**
	 * Roll a hit die of the appropriate type, gaining hit points equal to the die roll plus your CON modifier
	 * @param {string} [denomination]   The hit denomination of hit die to roll. Example "d8".
	 *                                  If no denomination is provided, the first available HD will be used
	 * @param {boolean} [dialog]        Show a dialog prompt for configuring the hit die roll?
	 * @return {Promise<Roll|null>}     The created Roll instance, or null if no hit die was rolled
	 */
	async rollHitDie(denomination, { dialog = true } = {}) {
		// If no denomination was provided, choose the first available
		let cls = null;
		if (!denomination) {
			cls = this.itemTypes.class.find((c) => c.system.hitDiceUsed < c.system.levels);
			if (!cls) return null;
			denomination = cls.system.hitDice;
		}

		// Otherwise locate a class (if any) which has an available hit die of the requested denomination
		else {
			cls = this.items.find((i) => {
				const d = i.system;
				return d.hitDice === denomination && (d.hitDiceUsed || 0) < (d.levels || 1);
			});
		}

		// If no class is available, display an error notification
		if (!cls) {
			ui.notifications.error(game.i18n.format("TRPG.HitDiceWarn", { name: this.name, formula: denomination }));
			return null;
		}

		// Prepare roll data
		const parts = [`1${denomination}`, "@abilities.con.mod"];
		const title = game.i18n.localize("TRPG.HitDiceRoll");
		const rollData = foundry.utils.deepClone(this.system);

		// Call the roll helper utility
		const roll = await damageRoll({
			event: new Event("hitDie"),
			parts: parts,
			data: rollData,
			title: title,
			allowCritical: false,
			fastForward: !dialog,
			dialogOptions: { width: 350 },
			messageData: {
				speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this }),
				"flags.trpg.roll": { type: "hitDie" },
			},
		});
		if (!roll) return null;

		// Adjust actor data
		await cls.update({ "system.hitDiceUsed": cls.system.hitDiceUsed + 1 });
		const hp = this.system.attributes.hp;
		const dhp = Math.max(0, Math.min(hp.max + (hp.tempmax ?? 0) - hp.value, roll.total));
		await this.update({ "system.attributes.hp.value": hp.value + dhp });
		return roll;
	}

	/* -------------------------------------------- */

	/**
	 * Results from a rest operation.
	 *
	 * @typedef {object} RestResult
	 * @property {number} dhp                  Hit points recovered during the rest.
	 * @property {number} dhd                  Hit dice recovered or spent during the rest.
	 * @property {object} updateData           Updates applied to the actor.
	 * @property {Array.<object>} updateItems  Updates applied to actor's items.
	 * @property {boolean} longRest            Whether the rest type was a long rest.
	 * @property {boolean} newDay              Whether a new day occurred during the rest.
	 */

	/* -------------------------------------------- */

	/**
	 * Take a long rest, recovering hit points, hit dice, resources, item uses, and spell slots.
	 *
	 * @param {object} [options]
	 * @param {boolean} [options.dialog=true]  Present a confirmation dialog window whether or not to take a long rest.
	 * @param {boolean} [options.chat=true]    Summarize the results of the rest workflow as a chat message.
	 * @param {boolean} [options.newDay=true]  Whether the long rest carries over to a new day.
	 * @return {Promise.<RestResult>}          A Promise which resolves once the long rest workflow has completed.
	 */
	async longRest({ dialog = true, chat = true, newDay = true, reprepare = true } = {}) {
		if (this._trpgResting) return;
		this._trpgResting = true;
		try {
			return await this._longRest({ dialog, chat, newDay, reprepare });
		} finally {
			this._trpgResting = false;
		}
	}

	/** @private corpo do descanso longo (uma vez por vez). */
	async _longRest({ dialog, chat, newDay, reprepare }) {
		const plan = this._preparedSpellPlan();
		// Maybe present a confirmation dialog (pergunta se repreparar as mesmas magias)
		if (dialog) {
			const answer = await LongRestDialog.longRestDialog({ preparedCopies: plan.copies, prepareCost: plan.cost });
			if (!answer) return;
			newDay = true;
			reprepare = answer.reprepare;
		}

		// Recuperação e repreparo na mesma fila dos gastos de PM: lançar durante o descanso não usa o mesmo saldo.
		// O plano é relido depois da confirmação (pode ter mudado com a janela aberta).
		return withSpendLock(this, async () => {
			const result = await this._rest(chat, newDay, true);
			const fresh = this._preparedSpellPlan();
			if (fresh.spells.length || fresh.free.length || fresh.stale.length) await this._restPrepareSpells(fresh, reprepare, chat);
			return result;
		});
	}

	/* -------------------------------------------- */

	/**
	 * Magias de conjuração preparada com cópias planejadas (flags.trpg.preparedPlanned), na ordem do grimório.
	 * @returns {{spells:{id:string,planned:number,cost:number,name:string}[], copies:number, cost:number}}
	 */
	_preparedSpellPlan() {
		const spells = this.items
			.filter((i) => i.type === "spell" && i.castingMode === "prepared")
			// Plano = cópias planejadas; magia antiga sem o plano gravado usa as cópias que ainda tem (não fica de fora do descanso)
			.map((i) => ({ id: i.id, name: i.name, planned: Math.max(0, parseInt(i.getFlag("trpg", "preparedPlanned")) || 0, Number(i.preparedCount) || 0), cost: i.spellCostPM, level: Number(i.system.level) || 0, pool: i.mpPool }))
			.filter((s) => s.planned > 0)
			.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, "pt-BR"));
		// Truque/prece sem metamagia é à vontade: não se reprepara (as cópias velhas são zeradas no descanso)
		const free = spells.filter((s) => s.cost === 0 && s.level === 0);
		const paid = spells.filter((s) => !(s.cost === 0 && s.level === 0));
		// Magia que deixou de ser preparada (classe virou espontânea) com cópias/plano antigos: zera no descanso
		const stale = this.items
			.filter((i) => i.type === "spell" && i.castingMode !== "prepared")
			.filter((i) => (Number(i.preparedCount) || 0) > 0 || (parseInt(i.getFlag("trpg", "preparedPlanned")) || 0) > 0 || (i.getFlag("trpg", "preparedCosts") ?? []).length)
			.map((i) => ({ id: i.id, name: i.name }));
		return { spells: paid, free, stale, copies: paid.reduce((n, s) => n + s.planned, 0), cost: paid.reduce((n, s) => n + s.planned * s.cost, 0) };
	}

	/**
	 * Depois do descanso: repreparar as mesmas cópias (cobrando PM, p. 145–146) ou zerar as preparadas.
	 * @private
	 */
	async _restPrepareSpells(plan, reprepare, chat = true) {
		// Cada classe reprepara com os PM dela
		const outcome = { counts: {}, spent: 0, short: [] };
		const paidUpdates = {};
		for (const path of reprepare ? new Set(plan.spells.map((s) => s.pool.path)) : []) {
			const spells = plan.spells.filter((s) => s.pool.path === path);
			const pool = this.mpPool(spells[0].pool.classId);
			const part = planReprepare(spells, (Number(pool.value) || 0) + (Number(pool.temp) || 0));
			Object.assign(outcome.counts, part.counts);
			outcome.spent += part.spent;
			outcome.short.push(...part.short);
			const paid = part.spent ? payMagicPoints(pool, part.spent) : null;
			if (paid) Object.assign(paidUpdates, Actor5e.mpUpdates(pool, paid));
		}
		const nextCycle = (id) => (Number(this.items.get(id)?.flags?.trpg?.prepCycle) || 0) + 1; // devolução de um preparo antigo não vale no novo
		const updates = plan.spells.map((s) => ({
			_id: s.id,
			"flags.trpg.preparedCount": outcome.counts[s.id] ?? 0,
			"flags.trpg.preparedPlanned": reprepare ? s.planned : 0,
			"flags.trpg.preparedCosts": Array(outcome.counts[s.id] ?? 0).fill(s.cost),
			"flags.trpg.prepCycle": nextCycle(s.id),
		}));
		for (const f of [...(plan.free ?? []), ...(plan.stale ?? [])]) updates.push({ _id: f.id, "flags.trpg.preparedCount": 0, "flags.trpg.preparedPlanned": 0, "flags.trpg.preparedCosts": [], "flags.trpg.prepCycle": nextCycle(f.id) });
		await this.updateEmbeddedDocuments("Item", updates);
		if (Object.keys(paidUpdates).length) await this.update(paidUpdates);
		if (!chat) return;
		const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
		const short = outcome.short.map((id) => esc(plan.spells.find((s) => s.id === id)?.name)).filter(Boolean);
		const content = reprepare
			? `<p><strong>${esc(this.name)}</strong> repreparou as magias gastando <strong>${outcome.spent} PM</strong>.</p>${short.length ? `<p>PM insuficientes para todas as cópias de: ${short.join(", ")}.</p>` : ""}`
			: `<p><strong>${esc(this.name)}</strong> zerou as magias preparadas. Prepare de novo no Grimório.</p>`;
		const chatData = { speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this }), flavor: "Preparação de magias", content };
		foundry.documents.ChatMessage.applyMode(chatData, game.settings.get("core", "messageMode"));
		await foundry.documents.ChatMessage.create(chatData);
	}

	/* -------------------------------------------- */

	/**
	 * Perform all of the changes needed for a short or long rest.
	 *
	 * @param {boolean} chat           Summarize the results of the rest workflow as a chat message.
	 * @param {boolean} newDay         Has a new day occurred during this rest?
	 * @param {boolean} longRest       Is this a long rest?
	 * @param {number} [dhd=0]         Number of hit dice spent during so far during the rest.
	 * @param {number} [dhp=0]         Number of hit points recovered so far during the rest.
	 * @return {Promise.<RestResult>}  Consolidated results of the rest workflow.
	 * @private
	 */
	async _rest(chat, newDay, longRest, dhd = 0, dhp = 0, dmp = 0) {
		let hitPointsRecovered = 0;
		let hitPointUpdates = {};
		let magicPointsRecovered = 0;
		let magicPointUpdates = {};
		let hitDiceRecovered = 0;
		let hitDiceUpdates = [];

		// Recover hit points & hit dice on long rest
		if (longRest) {
			// Morto (PV em −metade do máximo) não volta à vida descansando
			if (this.system.attributes.hp?.state !== "morto") ({ updates: hitPointUpdates, hitPointsRecovered } = this._getRestHitPointRecovery());
			({ updates: magicPointUpdates, magicPointsRecovered } = this._getRestMagicPointRecovery());
			({ updates: hitDiceUpdates, hitDiceRecovered } = this._getRestHitDiceRecovery());
		}

		// Figure out the rest of the changes
		const result = {
			dhd: dhd + hitDiceRecovered,
			dhp: dhp + hitPointsRecovered,
			dmp: dmp + magicPointsRecovered,
			updateData: {
				...hitPointUpdates,
				...magicPointUpdates,
				...this._getRestResourceRecovery({ recoverShortRestResources: true, recoverLongRestResources: longRest }),
				...this._getRestSpellRecovery({ recoverSpells: longRest }),
			},
			updateItems: [...hitDiceUpdates, ...this._getRestItemUsesRecovery({ recoverLongRestUses: longRest, recoverDailyUses: newDay })],
			longRest,
			newDay,
		};

		// Perform updates
		await this.update(result.updateData);
		await this.updateEmbeddedDocuments("Item", result.updateItems);
		if (longRest) {
			await clearToggleEffects(this);
			await clearShortMagic(this);
			// Dano de habilidade: volta 1 ponto por dia em cada uma (p. 27)
			await healAbilities(this, "dia");
			// Cura acelerada: o descanso zera o que ela não recuperava e o limite opcional
			for (const key of ["noFastHeal", "fastHealed"]) if (this.flags?.trpg?.[key]) await this.unsetFlag("trpg", key);
		}

		// Display a Chat Message summarizing the rest effects
		if (chat) await this._displayRestResultMessage(result, longRest);

		// Call restCompleted hook so that modules can easily perform actions when actors finish a rest
		Hooks.callAll("restCompleted", this, result);

		// Return data summarizing the rest effects
		return result;
	}

	/* -------------------------------------------- */

	/** Frase do descanso completo, com tudo o que foi recuperado (PV, PM e dados de vida). */
	static restSummary(name, { dhp = 0, dmp = 0, dhd = 0 } = {}) {
		const parts = [[dhp, "ponto de vida", "pontos de vida"], [dmp, "ponto de magia", "pontos de magia"], [dhd, "dado de vida", "dados de vida"]]
			.filter(([n]) => n > 0)
			.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
		if (!parts.length) return `${name} faz um descanso completo.`;
		const last = parts.pop();
		return `${name} faz um descanso completo e recupera ${parts.length ? `${parts.join(", ")} e ` : ""}${last}.`;
	}

	/**
	 * Display a chat message with the result of a rest.
	 *
	 * @param {RestResult} result         Result of the rest operation.
	 * @param {boolean} [longRest=false]  Is this a long rest?
	 * @return {Promise.<ChatMessage>}    Chat message that was created.
	 * @protected
	 */
	async _displayRestResultMessage(result, longRest = false) {
		const { dhd, dhp, dmp, newDay } = result;
		const diceRestored = dhd !== 0;
		const healthRestored = dhp !== 0;
		const length = longRest ? "Long" : "Short";

		let restFlavor, message;

		// Summarize the rest duration
		// switch (game.settings.get("trpg", "restVariant")) {
		//   case 'normal': restFlavor = (longRest && newDay) ? "TRPG.LongRestOvernight" : `TRPG.${length}RestNormal`; break;
		//   case 'gritty': restFlavor = (!longRest && newDay) ? "TRPG.ShortRestOvernight" : `TRPG.${length}RestGritty`; break;
		//   case 'epic':  restFlavor = `TRPG.${length}RestEpic`; break;
		// }
		restFlavor = longRest && newDay ? "TRPG.LongRestOvernight" : `TRPG.${length}RestNormal`;

		// Determine the chat message to display
		if (diceRestored && healthRestored) message = `TRPG.${length}RestResult`;
		else message = `TRPG.${length}RestResultShort`;

		// Create a chat message
		let chatData = {
			speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this }),
			flavor: game.i18n.localize(restFlavor),
			content: longRest ? this.constructor.restSummary(this.name, { dhp, dmp, dhd }) : game.i18n.format(message, {
				name: this.name,
				dice: -dhd,
				health: dhp,
				magic: dmp,
			}),
		};
		foundry.documents.ChatMessage.applyMode(chatData, game.settings.get("core", "messageMode"));
		return foundry.documents.ChatMessage.create(chatData);
	}

	/* -------------------------------------------- */

	/**
	 * Automatically spend hit dice to recover hit points up to a certain threshold.
	 *
	 * @param {object} [options]
	 * @param {number} [options.threshold=3]  A number of missing hit points which would trigger an automatic HD roll.
	 * @return {Promise.<number>}             Number of hit dice spent.
	 */
	async autoSpendHitDice({ threshold = 3 } = {}) {
		const max = this.system.attributes.hp.max + this.system.attributes.hp.tempmax;

		let diceRolled = 0;
		while (this.system.attributes.hp.value + threshold <= max) {
			const r = await this.rollHitDie(undefined, { dialog: false });
			if (r === null) break;
			diceRolled += 1;
		}

		return diceRolled;
	}

	/* -------------------------------------------- */

	/**
	 * Recovers actor hit points and eliminates any temp HP.
	 *
	 * @param {object} [options]
	 * @param {boolean} [options.recoverTemp=true]     Reset temp HP to zero.
	 * @param {boolean} [options.recoverTempMax=true]  Reset temp max HP to zero.
	 * @return {object)                                Updates to the actor and change in hit points.
	 * @protected
	 */
	_getRestHitPointRecovery({ recoverTemp = true, recoverTempMax = true } = {}) {
		const hp = this.system.attributes.hp;
		const current = Number(hp.value) || 0;
		const max = (Number(hp.max) || 0) + (recoverTempMax ? 0 : Number(hp.tempmax) || 0);
		const value = Math.min(current + this.system.details.level, max);
		const updates = { "system.attributes.hp.value": value };
		if (recoverTempMax) updates["system.attributes.hp.tempmax"] = 0;
		if (recoverTemp) updates["system.attributes.hp.temp"] = 0;
		return { updates, hitPointsRecovered: Math.max(0, value - current) };
	}

	/** Oito horas de descanso devolvem todos os PM (Básico, p. 145), em todas as reservas. */
	_getRestMagicPointRecovery({ recoverTemp = true, recoverTempMax = true } = {}) {
		const mp = this.system.attributes.mp;
		const current = Number(mp.value) || 0;
		const max = Math.max(0, (Number(mp.max) || 0) + (recoverTempMax ? 0 : Number(mp.tempmax) || 0));
		const updates = { "system.attributes.mp.value": max };
		if (recoverTempMax) updates["system.attributes.mp.tempmax"] = 0;
		if (recoverTemp) updates["system.attributes.mp.temp"] = 0;
		let recovered = Math.max(0, max - current);
		for (const p of this.extraMpPools) {
			const value = Math.max(p.value, p.max);
			updates[`${p.path}.value`] = value;
			recovered += value - p.value;
		}
		return { updates, magicPointsRecovered: recovered };
	}

	/* -------------------------------------------- */

	/**
	 * Recovers actor resources.
	 * @param {object} [options]
	 * @param {boolean} [options.recoverShortRestResources=true]  Recover resources that recharge on a short rest.
	 * @param {boolean} [options.recoverLongRestResources=true]   Recover resources that recharge on a long rest.
	 * @return {object}                                           Updates to the actor.
	 * @protected
	 */
	_getRestResourceRecovery({ recoverShortRestResources = true, recoverLongRestResources = true } = {}) {
		let updates = {};
		for (let [k, r] of Object.entries(this.system.resources)) {
			if (Number.isNumeric(r.max) && ((recoverShortRestResources && r.sr) || (recoverLongRestResources && r.lr))) {
				updates[`system.resources.${k}.value`] = Number(r.max);
			}
		}
		// Recursos extras (botão + da aba Combate) marcados com ↻
		if (recoverLongRestResources) {
			for (const r of flagList(this.flags?.trpg?.extraResources)) {
				if (r.lr && Number.isNumeric(r.max)) updates[`flags.trpg.extraResources.${r.id}.value`] = Number(r.max);
			}
		}
		return updates;
	}

	/* -------------------------------------------- */

	/**
	 * Recovers spell slots and pact slots.
	 *
	 * @param {object} [options]
	 * @param {boolean} [options.recoverPact=true]     Recover all expended pact slots.
	 * @param {boolean} [options.recoverSpells=true]   Recover all expended spell slots.
	 * @return {object}                                Updates to the actor.
	 * @protected
	 */
	_getRestSpellRecovery({ recoverSpells = true } = {}) {
		let updates = {};

		if (recoverSpells) {
			for (let [k, v] of Object.entries(this.system.spells)) {
				updates[`system.spells.${k}.value`] = Number.isNumeric(v.override) ? v.override : v.max ?? 0;
			}
		}

		return updates;
	}

	/* -------------------------------------------- */

	/**
	 * Recovers class hit dice during a long rest.
	 *
	 * @param {object} [options]
	 * @param {number} [options.maxHitDice]  Maximum number of hit dice to recover.
	 * @return {object}                      Array of item updates and number of hit dice recovered.
	 * @protected
	 */
	_getRestHitDiceRecovery({ maxHitDice = undefined } = {}) {
		// Determine the number of hit dice which may be recovered
		if (maxHitDice === undefined) {
			maxHitDice = Math.max(Math.floor(this.system.details.level / 2), 1);
		}

		// Sort classes which can recover HD, assuming players prefer recovering larger HD first.
		const sortedClasses = Object.values(this.classes).sort((a, b) => {
			return (parseInt(b.system.hitDice.slice(1)) || 0) - (parseInt(a.system.hitDice.slice(1)) || 0);
		});

		let updates = [];
		let hitDiceRecovered = 0;
		for (let item of sortedClasses) {
			const d = item.system;
			if (hitDiceRecovered < maxHitDice && d.hitDiceUsed > 0) {
				let delta = Math.min(d.hitDiceUsed || 0, maxHitDice - hitDiceRecovered);
				hitDiceRecovered += delta;
				updates.push({ _id: item.id, "system.hitDiceUsed": d.hitDiceUsed - delta });
			}
		}

		return { updates, hitDiceRecovered };
	}

	/* -------------------------------------------- */

	/**
	 * Recovers item uses during short or long rests.
	 *
	 * @param {object} [options]
	 * @param {boolean} [options.recoverShortRestUses=true]  Recover uses for items that recharge after a short rest.
	 * @param {boolean} [options.recoverLongRestUses=true]   Recover uses for items that recharge after a long rest.
	 * @param {boolean} [options.recoverDailyUses=true]      Recover uses for items that recharge on a new day.
	 * @return {Array.<object>}                              Array of item updates.
	 * @protected
	 */
	_getRestItemUsesRecovery({ recoverShortRestUses = true, recoverLongRestUses = true, recoverDailyUses = true } = {}) {
		let recovery = [];
		if (recoverShortRestUses) recovery.push("sr");
		if (recoverLongRestUses) recovery.push("lr");
		if (recoverDailyUses) recovery.push("day");

		let updates = [];
		for (let item of this.items) {
			const d = item.system;
			const update = {};
			if (d.uses && recovery.includes(d.uses.per)) update["system.uses.value"] = d.uses.max;
			if (recoverLongRestUses && d.recharge?.value) update["system.recharge.charged"] = true;
			if (recoverLongRestUses && item.flags?.trpg?.toggle && item.flags.trpg.active) update["flags.trpg.active"] = false; // fúria e afins não atravessam o descanso
			if (Object.keys(update).length) updates.push({ _id: item.id, ...update });
		}

		return updates;
	}

	/* -------------------------------------------- */

	/**
	 * Convert all carried currency to the highest possible denomination to reduce the number of raw coins being
	 * carried by an Actor.
	 * @return {Promise<Actor5e>}
	 */
	convertCurrency() {
		return this.update({ "system.currency": convertCurrencyToGold(this.system.currency) });
	}

	/* -------------------------------------------- */

	/**
	 * Format a type object into a string.
	 * @param {object} typeData          The type data to convert to a string.
	 * @returns {string}
	 */
	static formatCreatureType(typeData) {
		if (typeof typeData === "string") return typeData; // backwards compatibility
		let localizedType;
		if (typeData.value === "custom") {
			localizedType = typeData.custom;
		} else {
			const code = (typeData.swarm ? CONFIG.TRPG.creatureTypesPl : CONFIG.TRPG.creatureTypes)[typeData.value];
			localizedType = code ? game.i18n.localize(code) : "";
		}
		let type = localizedType;
		if (!!typeData.swarm) {
			type = game.i18n.format("TRPG.CreatureSwarmPhrase", {
				size: `${game.i18n.localize(CONFIG.TRPG.actorSizes[typeData.swarm])}s`.replace(/ls$/, "is"),
				type: localizedType || game.i18n.localize("TRPG.CreatureAnyPl"),
			});
		}
		if (typeData.subtype) type = `${type} (${typeData.subtype})`;
		return type;
	}

	/* -------------------------------------------- */

	/*
	 * Populate a proficiency object with a `selected` field containing a combination of
	 * localizable group & individual proficiencies from `value` and the contents of `custom`.
	 *
	 * @param {object} data                Object containing proficiency data
	 * @param {Array.<string>} data.value  Array of standard proficiency keys
	 * @param {string} data.custom         Semicolon-separated string of custom proficiencies
	 * @param {string} type                "armor", "weapon", or "tool"
	 */
	static prepareProficiencies(data, type) {
		const profs = CONFIG.TRPG[`${type}Proficiencies`];
		const itemTypes = CONFIG.TRPG[`${type}Ids`];

		let values = [];
		if (data.value) {
			values = data.value instanceof Array ? data.value : [data.value];
		}

		data.selected = {};
		const pack = game.packs.get(CONFIG.TRPG.sourcePacks.ITEMS);
		for (const key of values) {
			if (profs?.[key]) {
				data.selected[key] = profs[key];
			} else if (pack && itemTypes && itemTypes[key]) {
				const item = pack.index.get(itemTypes[key]);
				if (item) data.selected[key] = item.name;
			}
		}

		// Add custom entries
		if (data.custom) {
			data.custom.split(";").forEach((c, i) => (data.selected[`custom${i + 1}`] = c.trim()));
		}
	}
}
