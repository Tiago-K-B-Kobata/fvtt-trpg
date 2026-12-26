import { magicRow } from "../../poderes.js";
import { openConverter, revertConversion } from "../../apps/converter.js";
import { objectState } from "../../objetos.js";
import Actor5e from "../entity.js";
import ActorSheet5e from "./base.js";
import { alliesHTML, bindAllies } from "../../aliados-ui.js";
import { allyLink, allyRows, callAlly, linkedAllies, releaseAlly, transformAlly } from "../../aliados-mesa.js";
import { readPlan } from "../../ficha-itens.js";
import { grantLevel, levelStatus, openWizard, peekLibrary, undoLevel } from "../../apps/wizard.js";
import { countTags } from "../../filtros.js";
import { confirmDelete } from "../../confirm-delete.js";
import { entries, erase, rewrite, textOf, writeNote } from "../../diario.js";
import { bindDiary, diaryHTML } from "../../diario-ui.js";
import { bindNotes, newNotes } from "../../notas-mestre-ui.js";
import { addNote, dropNote, editNote, playersOf, readNotes, revealNote } from "../../notas-mestre.js";

/**
 * An Actor sheet for player character type actors.
 * Extends the base ActorSheet5e class.
 * @type {ActorSheet5e}
 */
export default class ActorSheet5eCharacter extends ActorSheet5e {
	/**
	 * Define default rendering options for the NPC sheet
	 * @return {Object}
	 */
	static DEFAULT_OPTIONS = { classes: ["character"], position: { width: 780, height: 740 } };

	constructor(options) {
		super(options);
		if (game.settings.get("trpg", "idjMode")) {
			this.options.classes.push("idj");
			this.position.height = 770;
		}
	}

	/* -------------------------------------------- */

	/**
	 * Add some extra data when rendering the sheet to reduce the amount of logic required within the template.
	 */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);

		// Temporary HP
		let hp = context.system.attributes.hp;
		let mp = context.system.attributes.mp;
		if (hp.temp === 0) delete hp.temp;
		if (hp.tempmax === 0) delete hp.tempmax;
		if (mp.temp === 0) delete mp.temp;
		if (mp.tempmax === 0) delete mp.tempmax;

		// Resources (including lr = recover on rest flag)
		context.resources = ["primary", "secondary"].reduce((arr, r) => {
			const res = context.system.resources[r] || {};
			res.name = r;
			res.lr = Boolean(res.lr);
			res.placeholder = game.i18n.localize("TRPG.Resource" + r.titleCase());
			if (res && res.value === 0) delete res.value;
			if (res && res.max === 0) delete res.max;
			return arr.concat([res]);
		}, []);

		context.idj = game.settings.get("trpg", "idjMode");

		// Experience Tracking
		context.disableExperience = game.settings.get("trpg", "disableExperienceTracking");
		context.classLabels = this.actor.itemTypes.class.map((c) => c.name).join(", ");
		context.multiclassLabels = this.actor.itemTypes.class
			.map((c) => {
				return [c.system.subclass, c.name, c.system.levels].filterJoin(" ");
			})
			.join(", ");

		// Assistente: criar, subir e desfazer nível
		context.levelStatus = levelStatus(this.actor);

		// Companheiro animal, montaria sagrada e familiar. Os livros carregam depois; a ficha se redesenha quando chegam
		if (!allyLink(this.actor)) {
			const lib = readPlan(this.actor) || linkedAllies(this.actor).length ? peekLibrary(() => this.rendered && this.render()) : null;
			context.allies = alliesHTML({ ...allyRows(this.actor, lib), editable: this.isEditable, editing: !context.isPlaying, isGM: game.user.isGM });
		}

		context.diary = this._diaryHTML();
		context.gmNotes = game.user.isGM && !this.actor.flags?.trpg?.npc && !this.actor.pack;

		// Return data for rendering
		return context;
	}

	/* -------------------------------------------- */

	/** Diário da aba História; o que está aberto ou digitado fica em this._diary e sobrevive ao redesenho. */
	_diaryHTML() {
		this._diary ??= {};
		return diaryHTML({ ...this._diary, entries: entries(this.actor.flags?.trpg?.diary), editable: this.isEditable, key: this.actor.id, auto: game.settings.get("trpg", "autoDiary") });
	}

	/**
	 * Organize and classify Owned Items for Character sheets
	 * @private
	 */
	_prepareItems(data) {
		// Categorize items as inventory, spellbook, features, and classes
		const inventory = {
			weapon: { label: "TRPG.ItemTypeWeaponPl", items: [], dataset: { type: "weapon" } },
			equipment: { label: "TRPG.ItemTypeEquipmentPl", items: [], dataset: { type: "equipment" } },
			consumable: { label: "TRPG.ItemTypeConsumablePl", items: [], dataset: { type: "consumable" } },
			backpack: { label: "TRPG.ItemTypeContainerPl", items: [], dataset: { type: "backpack" } },
			loot: { label: "TRPG.ItemTypeLootPl", items: [], dataset: { type: "loot" } },
		};

		// Partition items by category
		let [items, spells, feats, classes] = data.items.reduce(
			(arr, item) => {
				// Item details
				item.img = item.img || CONST.DEFAULT_TOKEN;
				item.wear = objectState(item);
				magicRow(item, this.actor.items.get(item._id), game.user.isGM);
				item.isStack = Number.isNumeric(item.system.quantity) && item.system.quantity !== 1;
				item.attunement = {
					[CONFIG.TRPG.attunementTypes.REQUIRED]: {
						icon: "fa-sun",
						cls: "not-attuned",
						title: "TRPG.AttunementRequired",
					},
					[CONFIG.TRPG.attunementTypes.ATTUNED]: {
						icon: "fa-sun",
						cls: "attuned",
						title: "TRPG.AttunementAttuned",
					},
				}[item.system.attunement];

				// Item usage
				item.hasUses = item.system.uses && item.system.uses.max > 0;
				item.isOnCooldown = item.system.recharge && !!item.system.recharge.value && item.system.recharge.charged === false;
				item.isDepleted = item.isOnCooldown && item.system.uses.per && item.system.uses.value > 0;
				item.hasTarget = !!item.system.target && !["none", ""].includes(item.system.target.type);

				// Item toggle state
				this._prepareItemToggleState(item);

				// Primary Class
				if (item.type === "class") item.isOriginalClass = item._id === this.actor.system.details.originalClass;

				// Classify items into types
				if (item.type === "spell") arr[1].push(item);
				else if (item.type === "feat") arr[2].push(item);
				else if (item.type === "class") arr[3].push(item);
				else if (Object.keys(inventory).includes(item.type)) arr[0].push(item);
				return arr;
			},
			[[], [], [], []]
		);

		// Apply active item filters
		items = this._filterItems(items, this._filters.inventory);
		spells = this._filterItems(spells, this._filters.spellbook);
		feats = this._filterItems(feats, this._filters.features);

		// Organize items
		for (let i of items) {
			i.system.quantity = i.system.quantity || 0;
			i.system.weight = i.system.weight || 0;
			const weight = (i.system.quantity * i.system.weight).toNearest(0.1);
			i.totalWeight = weight ? weight.toLocaleString("pt-BR") : "";
			inventory[i.type].items.push(i);
		}

		// Organize Spellbook and count the number of prepared spells (excluding always, at will, etc...)
		const spellbook = this._prepareSpellbook(data, spells);
		// Cópias preparadas (Tormenta: contador por magia, não "preparada sim/não")
		const nPrepared = spells.reduce((n, s) => n + (s.isPreparedMode ? Number(s.preparedCount) || 0 : 0), 0);

		// Organize Features by Tormenta Origin: Classes, Racial, Class Features, Talents
		const features = {
			classes: {
				label: "TRPG.ItemTypeClassPl",
				items: [],
				hasActions: false,
				dataset: { type: "class" },
				isClass: true,
			},
			racial: {
				label: "TRPG.FeatureRacial",
				items: [],
				hasActions: true,
				dataset: { type: "feat", "feat-category": "racial" },
			},
			classFeatures: {
				label: "TRPG.FeatureClass",
				items: [],
				hasActions: true,
				dataset: { type: "feat", "feat-category": "class" },
			},
			talents: {
				label: "TRPG.FeatureTalents",
				items: [],
				hasActions: true,
				dataset: { type: "feat", "feat-category": "talent" },
			},
		};
		for (let f of feats) {
			const explicitCat = f.flags?.trpg?.featCategory;
			const srcId = String(f._stats?.compendiumSource || f.flags?.core?.sourceId || "").toLowerCase();
			const rawType = String(f.system?.type || "").trim();
			const parsedTags = rawType
				.split(/[,;/]+/)
				.map((t) => t.trim())
				.filter(Boolean);
			f.tagList = parsedTags;
			f.tagData = parsedTags.map((t) => t.toLocaleLowerCase()).join("|");
			f.isFavorite = Boolean(f.flags?.trpg?.favorite);
			f.recoverOnRest = f.system?.uses?.per === "lr" || f.system?.uses?.per === "day";

			const lowerType = rawType.toLowerCase();
			let bucket = "classFeatures";
			if (explicitCat === "racial" || lowerType.includes("raça") || lowerType.includes("racial")) bucket = "racial";
			else if (explicitCat === "talent" || srcId.includes(".talentos") || lowerType.includes("talento") || Boolean(f.system?.requirements)) bucket = "talents";
			else if (explicitCat === "class" || srcId.includes(".habilidades-de-classe")) bucket = "classFeatures";
			features[bucket].items.push(f);
		}
		data.featTags = countTags(feats.map((f) => f.tagList));
		for (const sec of Object.values(features)) sec.items.sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite)); // favoritos no topo
		classes.sort((a, b) => b.system.levels - a.system.levels);
		features.classes.items = classes;

		const load = this.actor.system.attributes.encumbrance;
		data.loadLabel = load ? `${load.heavy ? "Carga pesada" : "Carga"}: ${load.value.toLocaleString("pt-BR")} de ${load.max.toLocaleString("pt-BR")} kg` : "";
		data.loadHint = load ? `Até ${load.light.toLocaleString("pt-BR")} kg sem penalidade. Acima: −2 em Acrobacia, Atletismo, Furtividade e Ladinagem e −3 m.` : "";

		// Assign and return
		data.inventory = Object.values(inventory);
		data.equippedWeapons = inventory.weapon.items
			.filter((w) => w.system.equipped)
			.map((w) => this._weaponRow(w));
		data.equippedDefenses = [this.actor.armor, this.actor.shield].filter(Boolean).map((eq) => ({
			_id: eq.id,
			name: eq.name,
			img: eq.img,
			ac: eq.system.armor?.value ?? 0,
			maxDex: eq.system.armor?.dex ?? "—",
			pda: eq.system.stealth ?? 0,
		}));
		data.spellbook = spellbook;
		data.preparedSpells = nPrepared;
		data.features = Object.values(features);
	}

	/* -------------------------------------------- */

	/**
	 * A helper method to establish the displayed preparation state for an item
	 * @param {Item} item
	 * @private
	 */
	_prepareItemToggleState(item) {
		if (item.type === "spell") {
			const isAlways = foundry.utils.getProperty(item.system, "preparation.mode") === "always";
			const isPrepared = foundry.utils.getProperty(item.system, "preparation.prepared");
			item.toggleClass = isPrepared ? "active" : "";
			if (isAlways) item.toggleClass = "fixed";
			if (isAlways) item.toggleTitle = CONFIG.TRPG.spellPreparationModes.always;
			else if (isPrepared) item.toggleTitle = CONFIG.TRPG.spellPreparationModes.prepared;
			else item.toggleTitle = game.i18n.localize("TRPG.SpellUnprepared");
		} else {
			const isActive = foundry.utils.getProperty(item.system, "equipped");
			item.toggleClass = isActive ? "active" : "";
			item.toggleTitle = game.i18n.localize(isActive ? "TRPG.Equipped" : "TRPG.Unequipped");
		}
	}

	/* -------------------------------------------- */
	/*  Event Listeners and Handlers
  /* -------------------------------------------- */

	/**
	 * Activate event listeners using the prepared sheet HTML
	 * @param html {jQuery}   The prepared HTML object ready to be rendered into the DOM
	 */
	async _onRender(context, options) {
		await super._onRender(context, options);
		const html = this.element;
		if (!this.isEditable) return;

		const secret = html.querySelector("[data-gmnotes-box]");
		if (secret) bindNotes(secret, (this._gmNotes ??= newNotes()), () => playersOf(this.actor).map((u) => u.name), {
			read: () => readNotes(this.actor), add: (t) => addNote(this.actor, t), edit: (id, t) => editNote(this.actor, id, t), reveal: (id) => revealNote(this.actor, id),
			drop: async (id, ev) => ((await confirmDelete((this._gmNotes.list.find((n) => n.id === id)?.text ?? "").slice(0, 80), ev, "nota do mestre")) ? dropNote(this.actor, id) : null),
			fail: (err) => { console.error("TRPG | notas do mestre", err); ui.notifications.error("Não consegui gravar a nota. O texto continua aqui: tente de novo."); },
		});
		const diary = html.querySelector("[data-diary-box]");
		bindDiary(diary, (this._diary ??= {}), {
			write: (text) => writeNote(this.actor, text),
			rewrite: (id, text) => rewrite(this.actor, id, text),
			erase: async (id, ev) => { const e = this.actor.flags.trpg.diary?.[id]; if (e && (await confirmDelete(textOf(e).slice(0, 80), ev, "linha do diário"))) await erase(this.actor, id); },
			redraw: () => { diary.innerHTML = this._diaryHTML(); },
		});

		// Item State Toggling
		for (const element of html.querySelectorAll(".item-toggle")) element.addEventListener("click", this._onToggleItem.bind(this));

		// Assistente (criar, subir, desfazer, liberar)
		const wizard = { create: () => openWizard(this.actor, "create"), levelup: () => openWizard(this.actor, "levelup"), undo: () => undoLevel(this.actor), grant: () => grantLevel(this.actor), convert: () => openConverter(this.actor), revert: () => revertConversion(this.actor) };
		for (const el of html.querySelectorAll("[data-wizard]")) el.addEventListener("click", (ev) => { ev.preventDefault(); void wizard[el.dataset.wizard]?.(); });

		bindAllies(html.querySelector("[data-allies]"), {
			call: (key) => callAlly(this.actor, key),
			act: async (name, uuid) => {
				const ally = await fromUuid(uuid);
				if (name === "release") {
					const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: `Soltar ${ally.name}?` }, classes: ["dnd5e", "trpg-config-app"], content: "<p>A ficha dele continua existindo, mas não sobe mais de nível com a sua.</p>", yes: { label: "Soltar" }, no: { label: "Cancelar", default: true }, rejectClose: false });
					return ok === true && releaseAlly(ally);
				}
				return { open: () => ally.sheet.render({ force: true }), levelup: () => openWizard(ally, "levelup"), complete: () => openWizard(ally, "complete"), undo: () => undoLevel(ally), transform: () => transformAlly(ally) }[name]?.();
			},
		});

		// Short and Long Rest
		for (const element of html.querySelectorAll(".long-rest")) element.addEventListener("click", this._onLongRest.bind(this));

		// Rollable sheet actions
		// (o botão Converter não é "rollable": não rola dado, só abre a confirmação de conversão)
		for (const element of html.querySelectorAll(".rollable[data-action], [data-action='convertCurrency']")) element.addEventListener("click", this._onSheetAction.bind(this));
	}

	/* -------------------------------------------- */

	/**
	 * Handle mouse click events for character sheet actions
	 * @param {MouseEvent} event    The originating click event
	 * @private
	 */
	_onSheetAction(event) {
		event.preventDefault();
		const button = event.currentTarget;
		switch (button.dataset.action) {
			case "convertCurrency":
				return foundry.applications.api.DialogV2.confirm({
					window: { title: game.i18n.localize("TRPG.CurrencyConvert") },
					content: `<p>${game.i18n.localize("TRPG.CurrencyConvertHint")}</p>`,
					rejectClose: false,
					yes: { callback: () => this.actor.convertCurrency() },
				});
			case "rollDeathSave":
				return this.actor.rollDeathSave({ event: event });
		}
	}

	/* -------------------------------------------- */

	/**
	 * Handle toggling the state of an Owned Item within the Actor
	 * @param {Event} event   The triggering click event
	 * @private
	 */
	_onToggleItem(event) {
		event.preventDefault();
		const itemId = event.currentTarget.closest(".item").dataset.itemId;
		const item = this.actor.items.get(itemId);
		const attr = item.type === "spell" ? "system.preparation.prepared" : "system.equipped";
		return item.update({ [attr]: !foundry.utils.getProperty(item, attr) });
	}

	/* -------------------------------------------- */

	/**
	 * Take a short rest, calling the relevant function on the Actor instance
	 * @param {Event} event   The triggering click event
	 * @private
	 */
	async _onShortRest(event) {
		event.preventDefault();
		await this.submit();
		return this.actor.shortRest();
	}

	/* -------------------------------------------- */

	/**
	 * Take a long rest, calling the relevant function on the Actor instance
	 * @param {Event} event   The triggering click event
	 * @private
	 */
	async _onLongRest(event) {
		event.preventDefault();
		await this.submit();
		return this.actor.longRest();
	}

	/* -------------------------------------------- */

	/** @override */
	async _onDropItemCreate(itemData, event) {
		if (itemData.type !== "class") return super._onDropItemCreate(itemData, event);

		const remaining = CONFIG.TRPG.maxLevel - this.actor.system.details.level;
		if (remaining <= 0) {
			ui.notifications.warn(game.i18n.format("TRPG.ClassLevelLimit", { max: CONFIG.TRPG.maxLevel }));
			return [];
		}

		const existing = this.actor.itemTypes.class.find((item) => item.name === itemData.name);
		if (existing) {
			const updated = await existing.update({ "system.levels": (Number(existing.system.levels) || 1) + 1 });
			return updated ? [updated] : [];
		}

		itemData.system.levels = Math.min(Math.max(1, Math.trunc(Number(itemData.system.levels)) || 1), remaining);
		return super._onDropItemCreate(itemData, event);
	}
}
