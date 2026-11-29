import { getMessageMode } from "./message-mode.js";

/**
 * A type of Roll specific to a damage (or healing) roll in the 5e system.
 * @param {string} formula                       The string formula to parse
 * @param {object} data                          The data object against which to parse attributes within the formula
 * @param {object} [options={}]                  Extra optional arguments which describe or modify the DamageRoll
 * @param {number} [options.criticalBonusDice=0]      A number of bonus damage dice that are added for critical hits
 * @param {number} [options.criticalMultiplier=2]     A critical hit multiplier which is applied to critical hits
 * @param {boolean} [options.multiplyNumeric=false]   Multiply numeric terms by the critical multiplier
 * @param {boolean} [options.powerfulCritical=false]  Apply the "powerful criticals" house rule to critical hits
 * @param {boolean} [options.onlyFirstDie=false]      Tormenta (p. 223): no crítico só o dado da arma é multiplicado;
 *                                                    dados extras (ex.: +1d6 de fogo) não. Use com multiplyNumeric.
 *
 */
/** Monta um termo de fórmula digitada pelo jogador; fórmula inválida vira aviso em vez de quebrar a rolagem. */
function safeRoll(formula, data, label) {
	try {
		const r = new foundry.dice.Roll(formula, data);
		r.terms; // força a análise
		return r;
	} catch (err) {
		ui.notifications?.warn(`Fórmula inválida ignorada${label ? ` (${label})` : ""}: ${formula}`);
		return null;
	}
}

export default class DamageRoll extends foundry.dice.Roll {
	constructor(formula, data, options) {
		super(formula, data, options);
		// For backwards compatibility, skip rolls which do not have the "critical" option defined
		if (this.options.critical !== undefined) this.configureDamage();
	}

	/**
	 * The HTML template path used to configure evaluation of this Roll
	 * @type {string}
	 */
	static EVALUATION_TEMPLATE = "systems/trpg/templates/chat/roll-dialog.html";

	/* -------------------------------------------- */

	/**
	 * A convenience reference for whether this DamageRoll is a critical hit
	 * @type {boolean}
	 */
	get isCritical() {
		return this.options.critical;
	}

	/* -------------------------------------------- */
	/*  Damage Roll Methods                         */
	/* -------------------------------------------- */

	/**
	 * Apply optional modifiers which customize the behavior of the d20term
	 * @private
	 */
	configureDamage() {
		let flatBonus = 0;
		let diceSeen = 0;
		for (let [i, term] of this.terms.entries()) {
			// Multiply dice terms
			if (term instanceof foundry.dice.terms.DiceTerm) {
				term.options.baseNumber = term.options.baseNumber ?? term.number; // Reset back
				term.number = term.options.baseNumber;
				const isExtraDie = this.options.onlyFirstDie && diceSeen++ > 0;
				if (this.isCritical && !isExtraDie) {
					let cm = this.options.criticalMultiplier ?? 2;

					// Powerful critical - maximize damage and reduce the multiplier by 1
					if (this.options.powerfulCritical) {
						flatBonus += term.number * term.faces;
						cm = Math.max(1, cm - 1);
					}

					// Alter the damage term
					let cb = this.options.criticalBonusDice && i === 0 ? this.options.criticalBonusDice : 0;
					term.alter(cm, cb);
					term.options.critical = true;
				}
			}

			// Multiply numeric terms
			else if (this.options.multiplyNumeric && term instanceof foundry.dice.terms.NumericTerm) {
				term.options.baseNumber = term.options.baseNumber ?? term.number; // Reset back
				term.number = term.options.baseNumber;
				if (this.isCritical) {
					term.number *= this.options.criticalMultiplier ?? 2;
					term.options.critical = true;
				}
			}
		}

		// Add powerful critical bonus
		if (this.options.powerfulCritical && flatBonus > 0) {
			this.terms.push(new foundry.dice.terms.OperatorTerm({ operator: "+" }));
			this.terms.push(new foundry.dice.terms.NumericTerm({ number: flatBonus }, { flavor: game.i18n.localize("TRPG.PowerfulCritical") }));
		}

		// Re-compile the underlying formula
		this.resetFormula();
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	toMessage(messageData = {}, options = {}) {
		messageData.flavor = messageData.flavor || this.options.flavor;
		if (this.isCritical) {
			const label = game.i18n.localize("TRPG.CriticalHit");
			messageData.flavor = messageData.flavor ? `${messageData.flavor} (${label})` : label;
		}
		const { rollMode, messageMode, ...messageOptions } = options;
		return super.toMessage(messageData, { ...messageOptions, messageMode: getMessageMode(messageMode ?? rollMode ?? this.options.messageMode ?? this.options.rollMode) });
	}

	/* -------------------------------------------- */
	/*  Configuration Dialog                        */
	/* -------------------------------------------- */

	/**
	 * Create a Dialog prompt used to configure evaluation of an existing D20Roll instance.
	 * @param {object} data                     Dialog configuration data
	 * @param {string} [data.title]               The title of the shown dialog window
	 * @param {number} [data.defaultRollMode]     The roll mode that the roll mode select element should default to
	 * @param {string} [data.defaultCritical]     Should critical be selected as default
	 * @param {string} [data.template]            A custom path to an HTML template to use instead of the default
	 * @param {boolean} [data.allowCritical=true] Allow critical hit to be chosen as a possible damage mode
	 * @param {object} options                  Additional Dialog customization options
	 * @returns {Promise<D20Roll|null>}         A resulting D20Roll object constructed with the dialog, or null if the dialog was closed
	 */
	async configureDialog({ title, defaultRollMode, defaultCritical = false, template, allowCritical = true } = {}, options = {}) {
		// Render the Dialog inner HTML
		const content = await foundry.applications.handlebars.renderTemplate(template ?? this.constructor.EVALUATION_TEMPLATE, {
			formula: `${this.formula} + @bonus`,
			defaultRollMode,
			rollModes: Object.fromEntries(Object.entries(CONFIG.ChatMessage.modes).map(([mode, { label }]) => [mode, label])),
		});

		return foundry.applications.api.DialogV2.wait({
			...options,
			classes: [...(options.classes ?? []), "dnd5e", "trpg-config-app", "trpg-roll-dialog"], // cores do tema
			window: { ...options.window, title },
			content: content.replace(/<\/?form\b[^>]*>/gi, ""),
			rejectClose: false,
			buttons: [
				...(allowCritical ? [["critical", "TRPG.CriticalHit", true]] : []),
				["normal", allowCritical ? "TRPG.Normal" : "TRPG.Roll", false],
			].map(([action, label, value]) => ({
				action,
				label: game.i18n.localize(label),
				default: action === (allowCritical && defaultCritical ? "critical" : "normal"),
				callback: (_event, button) => this._onDialogSubmit(button.form, value),
			})),
		});
	}

	/* -------------------------------------------- */

	/**
	 * Handle submission of the Roll evaluation configuration Dialog
	 * @param {jQuery} html             The submitted dialog content
	 * @param {boolean} isCritical      Is the damage a critical hit?
	 * @private
	 */
	_onDialogSubmit(form, isCritical) {

		// Append a situational bonus term
		if (form.bonus.value) {
			const bonus = safeRoll(form.bonus.value, this.data, "bônus");
			if (bonus) {
				if (!(bonus.terms[0] instanceof foundry.dice.terms.OperatorTerm)) this.terms.push(new foundry.dice.terms.OperatorTerm({ operator: "+" }));
				this.terms = this.terms.concat(bonus.terms);
			}
		}

		// Apply advantage or disadvantage
		this.options.critical = isCritical;
		this.options.messageMode = form.rollMode.value;
		this.configureDamage();
		return this;
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	static fromData(data) {
		const roll = super.fromData(data);
		roll.resetFormula();
		return roll;
	}
}
