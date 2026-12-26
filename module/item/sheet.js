import { lastingContext } from "../dot.js";
import { METAMAGIAS } from "../metamagia.js";
import { pickFile } from "../midia.js";
import { flagList, formulaBonusesTyped } from "../rules.js";
import { classCastingMode } from "../rules.js";
import { enhanceA11y, widenForScale } from "../a11y.js";
import ActiveEffect5e from "../active-effect.js";
import { confirmDelete } from "../confirm-delete.js";
import { onEditImage } from "../apps/icon-picker.js";
import TraitSelector from "../apps/trait-selector.js";

/**
 * Override and extend the core ItemSheet implementation to handle specific item types
 * @extends {ItemSheet}
 */
export default class ItemSheet5e extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2) {
	constructor(...args) {
		super(...args);

		// Expand the default size of the class sheet
		if (this.item.type === "class") {
			this.position.width = 600;
			this.position.height = 680;
		}
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "sheet", "item"],
		position: { width: 560, height: 400 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: { editImage: onEditImage },
	};
	static PARTS = { sheet: { template: "systems/trpg/templates/sheet-body.html", scrollable: [".tab.details"] } };
	static TABS = { primary: { initial: "description", tabs: ["description", "details", "effects"].map((id) => ({ id })) } };

	/* -------------------------------------------- */

	/** @inheritdoc */
	get template() {
		const path = "systems/trpg/templates/items";
		return `${path}/${this.item.type}.html`;
	}

	/* -------------------------------------------- */

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		context.sheetTemplate = this.template;
		context.item = this.item.toObject(false);
		context.owner = this.item.isOwner;
		context.editable = this.isEditable;
		context.cssClass = this.isEditable ? "editable" : "locked";
		context.system = context.item.system;
		context.labels = this.item.labels;
		context.config = CONFIG.TRPG;
		context.idj = game.settings.get("trpg", "idjMode");
		context.featCategories = {
			class: game.i18n.localize("TRPG.FeatureClass"),
			talent: game.i18n.localize("TRPG.FeatureTalents"),
			racial: game.i18n.localize("TRPG.FeatureRacial"),
		};
		context.featCategory = context.item.flags?.trpg?.featCategory || "class";
		context.addHalfLevel = context.item.flags?.trpg?.addHalfLevel ?? (context.system.actionType !== "heal");

		// Tormenta: conjuração por classe (Cap. 8)
		const tflags = context.item.flags?.trpg ?? {};
		context.lasting = lastingContext(this.item, tflags);
		context.castingModes = { prepared: "Preparada", spontaneous: "Espontânea" };
		context.castingModesClass = { "": "— não conjura / não definido —", prepared: "Prepara magias", spontaneous: "Espontâneo", mixed: "Misto (cada magia escolhe)" };
		context.classCastingMode = this.item.type === "class" ? classCastingMode(this.item) : (tflags.castingMode ?? "");
		if (this.item.type === "spell") {
			const actorClasses = this.item.actor?.items?.filter((i) => i.type === "class") ?? [];
			context.spellClassOptions = Object.fromEntries(actorClasses.map((c) => [c.id, `${c.name} (${(CONFIG.TRPG.abilityAbbreviations[c.system.spellcasting?.ability] || "—").toLocaleUpperCase()})`]));
			context.spellClassId = tflags.classId ? this.item.spellClass?.id ?? tflags.classId : ""; // aceita o código do livro
			const clsMode = classCastingMode(this.item.spellClass);
			context.spellClassAutoName = this.item.getFlag("trpg", "classId") ? "" : (this.item.spellClassAuto?.name ?? "");
			context.spellModeFromClass = clsMode === "prepared" || clsMode === "spontaneous";
			context.spellCastingMode = this.item.castingMode;
			context.spellModeLabel = context.castingModes[this.item.castingMode];
			context.spellMetamagics = this.item.metamagics; // várias por magia; cada uma soma seus PM
			context.spellTotalCost = this.item.spellCostPM;
			context.metamagicChoices = METAMAGIAS;
		}
		// Arma: dano automático (½ nível + For, p. 223)
		if (this.item.type === "weapon") {
			context.weaponSizeChoices = { 0: "Do meu tamanho", 1: "Uma categoria maior", "-1": "Uma categoria menor" };
			context.weaponSize = String(this.item.sizeStep);
			context.weaponSizeHint = this.item.sizePenalty ? `${String(this.item.sizePenalty).replace("-", "−")} nos ataques, e o dado de dano ${this.item.sizeStep > 0 ? "aumenta" : "diminui"} uma categoria.` : "";
			context.weaponAutoDamage = tflags.autoDamage !== false;
			context.weaponDamageStrChoices = { "": "Automático (corpo a corpo/arremesso sim, disparo não)", true: "Sempre somar Força", false: "Nunca somar Força" };
			// Aceita booleano ou texto ("true"/"false", como o <select> grava): senão a ficha mostraria "Automático"
			// e o próximo salvamento apagaria a escolha
			const ds = tflags.damageStr;
			context.weaponDamageStr = ds === true || ds === "true" ? "true" : ds === false || ds === "false" ? "false" : "";
			context.weaponTypedBonuses = formulaBonusesTyped((context.system.damage?.parts ?? []).map((p) => p[0]));
			context.weaponWorldAuto = (() => {
				try {
					return game.settings.get("trpg", "autoWeaponDamage");
				} catch {
					return true;
				}
			})();
		}

		// Item Type, Status, and Details
		context.itemType = game.i18n.localize(`TYPES.Item.${context.item.type}`);
		context.itemStatus = this._getItemStatus(context.item);
		context.itemProperties = this._getItemProperties(context.item);
		context.isPhysical = context.system.hasOwnProperty("quantity");

		// Potential consumption targets
		context.abilityConsumptionTargets = this._getItemConsumptionTargets(context.item);
		// Alvo gravado que não está na lista (item fora de personagem, alvo apagado): continua escolhido em vez de sumir ao salvar
		const target = context.system.consume?.target;
		if (target && !(target in context.abilityConsumptionTargets)) context.abilityConsumptionTargets = { ...context.abilityConsumptionTargets, [target]: `${target} (fora desta ficha)` };

		// Action Details
		context.hasAttackRoll = this.item.hasAttack;
		context.touchAuto = ["msak", "rsak"].includes(this.item.system.actionType); // magia com ataque já é de toque
		context.isHealing = context.system.actionType === "heal";
		context.isFlatDC = foundry.utils.getProperty(context.item, "system.save.scaling") === "flat";
		context.isLine = ["line", "wall"].includes(context.system.target?.type);

		// Original maximum uses formula
		const sourceMax = foundry.utils.getProperty(this.item._source, "system.uses.max");
		if (sourceMax) context.system.uses.max = sourceMax;

		// Armor Class
		context.isArmor = context.system.armor?.type in context.config.armorTypes;
		context.hasAC = context.isArmor || context.isMountable;

		// Prepare Active Effects
		context.effects = ActiveEffect5e.prepareActiveEffectCategories(this.item.effects);

		context.descriptionHTML = await foundry.applications.ux.TextEditor.enrichHTML(context.system.description.value, {
			secrets: this.item.isOwner,
		});
		return context;
	}

	/* -------------------------------------------- */

	/**
	 * Get the valid item consumption targets which exist on the actor
	 * @param {Object} item         Item data for the item being displayed
	 * @return {{string: string}}   An object of potential consumption targets
	 * @private
	 */
	_getItemConsumptionTargets(item) {
		const consume = item.system.consume || {};
		if (!consume.type) return {};
		const actor = this.item.actor;
		if (!actor) return {};

		// Ammunition
		if (consume.type === "ammo") {
			return actor.itemTypes.consumable.reduce(
				(ammo, i) => {
					if (i.system.consumableType === "ammo") {
						ammo[i.id] = `${i.name} (${i.system.quantity})`;
					}
					return ammo;
				},
				{ [item._id]: `${item.name} (${item.system.quantity})` }
			);
		}

		// Attributes
		else if (consume.type === "attribute") {
			const attributes = foundry.documents.TokenDocument.getTrackedAttributes(actor.system);
			attributes.bar.forEach((a) => a.push("value"));
			return attributes.bar.concat(attributes.value).reduce((obj, a) => {
				let k = a.join(".");
				obj[k] = k;
				return obj;
			}, {});
		}

		// Recursos da ficha (os dois do sistema + os extras criados com o botão + da aba Combate)
		else if (consume.type === "resource") {
			const out = {};
			for (const [k, r] of Object.entries(actor.system.resources ?? {})) {
				if (r?.label || Number(r?.max)) out[k] = `${r.label || k} (${r.value ?? 0}/${r.max ?? 0})`;
			}
			for (const r of flagList(actor.flags?.trpg?.extraResources)) out[`extra.${r.id}`] = `${r.name || "Recurso"} (${r.value ?? 0}/${r.max ?? 0})`;
			return out;
		}

		// Materials
		else if (consume.type === "material") {
			return actor.items.reduce((obj, i) => {
				if (["consumable", "loot"].includes(i.type) && !i.system.activation?.type) {
					obj[i.id] = `${i.name} (${i.system.quantity})`;
				}
				return obj;
			}, {});
		}

		// Charges
		else if (consume.type === "charges") {
			return actor.items.reduce((obj, i) => {
				// Limited-use items
				const uses = i.system.uses || {};
				if (uses.per && uses.max) {
					const label =
						uses.per === "charges"
							? ` (${game.i18n.format("TRPG.AbilityUseChargesLabel", { value: uses.value })})`
							: ` (${game.i18n.format("TRPG.AbilityUseConsumableLabel", { max: uses.max, per: uses.per })})`;
					obj[i.id] = i.name + label;
				}

				// Recharging items
				const recharge = i.system.recharge || {};
				if (recharge.value) obj[i.id] = `${i.name} (${game.i18n.format("TRPG.Recharge")})`;
				return obj;
			}, {});
		} else return {};
	}

	/* -------------------------------------------- */

	/**
	 * Get the text item status which is shown beneath the Item type in the top-right corner of the sheet
	 * @return {string}
	 * @private
	 */
	_getItemStatus(item) {
		if (item.type === "spell") {
			// Modo de conjuração do Tormenta (classe/magia), não o campo antigo do dnd5e
			if (!this.item.isOwned) return "";
			return this.item.castingMode === "spontaneous" ? "Espontânea" : "Preparada";
		} else if (["weapon", "equipment"].includes(item.type)) {
			return game.i18n.localize(item.system?.equipped ? "TRPG.Equipped" : "TRPG.Unequipped");
		} else if (item.type === "tool") {
			return game.i18n.localize(item.system?.proficient ? "TRPG.Proficient" : "TRPG.NotProficient");
		}
	}

	/* -------------------------------------------- */

	/**
	 * Get the Array of item properties which are used in the small sidebar of the description tab
	 * @return {Array}
	 * @private
	 */
	_getItemProperties(item) {
		const props = [];
		const labels = this.item.labels;

		if (item.type === "weapon") {
			props.push(
				...Object.entries(item.system.properties)
					.filter((e) => e[1] === true)
					.map((e) => CONFIG.TRPG.weaponProperties[e[0]])
			);
		} else if (item.type === "spell") {
			props.push(
				// labels.components é objeto {all, vsm, tags}: mostra as siglas (V, S, M) e as marcas
				labels.components?.vsm || null,
				...(labels.components?.tags ?? []),
				labels.materials,
				item.system.components.concentration ? game.i18n.localize("TRPG.Concentration") : null,
				item.system.components.ritual ? game.i18n.localize("TRPG.Ritual") : null
			);
		} else if (item.type === "equipment") {
			props.push(CONFIG.TRPG.equipmentTypes[item.system.armor.type]);
			props.push(labels.armor);
		} else if (item.type === "feat") {
			// props.push(labels.featType);
		}

		// Action type
		if (item.system.actionType) {
			props.push(CONFIG.TRPG.itemActionTypes[item.system.actionType]);
		}

		// Action usage
		if (item.type !== "weapon" && item.system.activation && !foundry.utils.isEmpty(item.system.activation)) {
			props.push(labels.activation, labels.range, labels.target, labels.duration);
		}
		return props.filter((p) => !!p);
	}

	/* -------------------------------------------- */

	/** @inheritdoc */


	/* -------------------------------------------- */
	/*  Form Submission                             */
	/* -------------------------------------------- */

	/** @inheritdoc */
	_processFormData(event, form, data) {
		const formData = super._processFormData(event, form, data);

		// Handle Damage array
		const damage = formData.system?.damage;
		if (damage) damage.parts = Object.values(damage?.parts || {}).map((d) => [d[0] || "", d[1] || ""]);

		// Check max uses formula
		const uses = formData.system?.uses;
		if (uses?.max) {
			const maxRoll = new foundry.dice.Roll(uses.max);
			if (!maxRoll.isDeterministic) {
				uses.max = this.item._source.system.uses.max;
				form.querySelector("input[name='system.uses.max']").value = uses.max;
				throw new Error(
					game.i18n.format("TRPG.FormulaCannotContainDiceError", {
						name: game.i18n.localize("TRPG.LimitedUses"),
					})
				);
			}
		}

		// Check class identifier
		// if (formData.system?.identifier) {
		// 	const dataRgx = new RegExp(/^([a-z0-9_-]+)$/i);
		// 	const match = formData.system.identifier.match(dataRgx);
		// 	if (!match) {
		// 		formData.system.identifier = this.item._source.system.identifier;
		// 		form.querySelector("input[name='system.identifier']").value = formData.system.identifier;
		// 		return ui.notifications.error(game.i18n.localize("TRPG.IdentifierError"));
		// 	}
		// }

		// Return the flattened submission data
		return formData;
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	/** Texto maior (ajuste deste computador): a janela abre proporcionalmente mais larga. */
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		widenForScale(this);
	}

	async _onRender(context, options) {
		queueMicrotask(() => enhanceA11y(this.element)); // teclado e leitor de tela
		await super._onRender(context, options);
		const html = this.element;
		const active = this.tabGroups.primary;
		for (const tab of html.querySelectorAll('[data-group="primary"][data-tab]')) {
			tab.classList.toggle("active", tab.dataset.tab === active);
		}
		if (this.isEditable) {
			for (const element of html.querySelectorAll(".damage-control")) element.addEventListener("click", this._onDamageControl.bind(this));
			for (const element of html.querySelectorAll(".trait-selector")) element.addEventListener("click", this._onConfigureTraits.bind(this));
			for (const control of html.querySelectorAll(".effect-control")) control.addEventListener("click", (ev) => {
				if (this.item.isOwned)
					return ui.notifications.warn("Managing Active Effects within an Owned Item is not currently supported and will be added in a subsequent update.");
				ActiveEffect5e.onManageActiveEffect(ev, this.item);
			});
			for (const b of html.querySelectorAll("[data-media-pick]")) b.addEventListener("click", async () => { const field = b.parentElement.querySelector("input"); const src = await pickFile(b.dataset.mediaPick, field.value); if (src) { field.value = src; field.dispatchEvent(new Event("change", { bubbles: true })); } });
			// Metamagias da magia (lista): + adiciona uma linha; lixeira apaga (confirma; Shift apaga direto)
			html.querySelector("[data-metamagic-add]")?.addEventListener("click", async (ev) => {
				ev.preventDefault();
				const updates = {};
				// Magia antiga com um campo só: grava a metamagia antiga na lista antes de acrescentar a nova
				for (const m of this.item.metamagics) if (m.id === "legado") {
					updates["flags.trpg.metamagics.legado"] = { name: m.name, pm: m.pm, sort: 0 };
					updates["flags.trpg.-=metamagic"] = null;
					updates["flags.trpg.-=metamagicPM"] = null;
				}
				updates[`flags.trpg.metamagics.${foundry.utils.randomID()}`] = { name: "", pm: 1, sort: Date.now() };
				await this.item.update(updates);
			});
			// Escolher uma metamagia do livro na lista já preenche o custo em PM
			for (const inp of html.querySelectorAll(".trpg-metamagic-row input[type=text]")) inp.addEventListener("change", () => {
				const known = METAMAGIAS.find((m) => m.name === inp.value);
				const pm = inp.closest(".trpg-metamagic-row")?.querySelector("input[type=number]");
				if (known && pm) pm.value = known.pm;
			});
			for (const btn of html.querySelectorAll("[data-metamagic-delete]")) btn.addEventListener("click", async (ev) => {
				ev.preventDefault();
				const id = btn.dataset.metamagicDelete;
				const m = this.item.metamagics.find((x) => x.id === id);
				if (!m || !(await confirmDelete(m.name || "esta metamagia", ev, "metamagia"))) return;
				const updates = id === "bastao" ? { "flags.trpg.-=rod": null } : { [`flags.trpg.metamagics.-=${id}`]: null };
				if (id === "legado") Object.assign(updates, { "flags.trpg.-=metamagic": null, "flags.trpg.-=metamagicPM": null });
				await this.item.update(updates);
			});
		}
	}

	/* -------------------------------------------- */

	/**
	 * Add or remove a damage part from the damage formula
	 * @param {Event} event     The original click event
	 * @return {Promise}
	 * @private
	 */
	async _onDamageControl(event) {
		event.preventDefault();
		const a = event.currentTarget;

		// Add new damage component
		if (a.classList.contains("add-damage")) {
			await this.submit(); // Submit any unsaved changes
			const damage = this.item.system.damage;
			return this.item.update({ "system.damage.parts": damage.parts.concat([["", ""]]) });
		}

		// Remove a damage component
		if (a.classList.contains("delete-damage")) {
			await this.submit(); // Submit any unsaved changes
			const li = a.closest(".damage-part");
			const damage = foundry.utils.deepClone(this.item.system.damage);
			damage.parts.splice(Number(li.dataset.damagePart), 1);
			return this.item.update({ "system.damage.parts": damage.parts });
		}
	}

	/* -------------------------------------------- */

	/**
	 * Handle spawning the TraitSelector application for selection various options.
	 * @param {Event} event   The click event which originated the selection
	 * @private
	 */
	_onConfigureTraits(event) {
		event.preventDefault();
		const a = event.currentTarget;
		const options = {
			name: a.dataset.target,
			title: a.parentElement.innerText,
			choices: [],
			allowCustom: false,
		};
		switch (a.dataset.options) {
			case "saves":
				options.choices = CONFIG.TRPG.abilities;
				options.valueKey = null;
				break;
			case "skills.choices":
				options.choices = CONFIG.TRPG.skills;
				options.valueKey = null;
				break;
			case "skills":
				const skills = this.item.system.skills;
				const choiceSet = skills.choices?.length ? skills.choices : Object.keys(CONFIG.TRPG.skills);
				options.choices = Object.fromEntries(Object.entries(CONFIG.TRPG.skills).filter(([skill]) => choiceSet.includes(skill)));
				options.maximum = skills.number;
				break;
		}
		new TraitSelector({ ...options, document: this.item }).render({ force: true });
	}

	/* -------------------------------------------- */

}
