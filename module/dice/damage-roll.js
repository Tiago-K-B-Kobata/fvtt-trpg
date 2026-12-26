import { getMessageMode } from "./message-mode.js";
import { damageTimes } from "../combat-rules.js";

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

/** O termo vem depois de × ou ÷? Então ele já faz parte da parcela anterior. */
const timesBefore = (terms, i) => ["*", "/", "%"].includes(terms[i - 1]?.operator);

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
		// Reconfigurar (janela normal/crítico): tira o bônus de crítico poderoso da configuração anterior
		const old = this.terms.findIndex((t) => t.options?.powerfulBonus);
		if (old > 0) this.terms.splice(old - 1, 2);
		const times = this.options.times ?? 1; // investida montada: dano ×2 ou ×3, mesmo sem crítico
		const boosted = this.isCritical || times > 1;
		let flatBonus = 0;
		let diceSeen = 0;
		for (let [i, term] of this.terms.entries()) {
			// Multiply dice terms
			if (term instanceof foundry.dice.terms.DiceTerm) {
				term.options.baseNumber = term.options.baseNumber ?? term.number; // Reset back
				term.number = term.options.baseNumber;
				const isExtraDie = this.options.onlyFirstDie && diceSeen++ > 0;
				if (boosted && !isExtraDie) {
					let cm = damageTimes(this.isCritical ? this.options.criticalMultiplier ?? 2 : 1, times);

					// Powerful critical - maximize damage and reduce the multiplier by 1
					if (this.isCritical && this.options.powerfulCritical) {
						flatBonus += term.number * term.faces;
						cm = Math.max(1, cm - 1);
					}

					// Alter the damage term
					let cb = this.isCritical && this.options.criticalBonusDice && i === 0 ? this.options.criticalBonusDice : 0;
					term.alter(cm, cb);
					term.options.critical = true;
				}
			}

			// Parênteses e funções: "(2 + 3)", "floor(@nivel / 2)", "(1d8 + 2)"
			else if ((this.options.multiplyNumeric || times > 1) && (term.constructor?.name === "ParentheticalTerm" || term.constructor?.name === "FunctionTerm") && !timesBefore(this.terms, i)) {
				const base = term.options.baseExpr ?? term.expression;
				const cm = damageTimes(this.isCritical && this.options.multiplyNumeric ? this.options.criticalMultiplier ?? 2 : 1, times);
				if (cm > 1 || term.options.baseExpr) {
					const next = new foundry.dice.Roll(cm > 1 ? `(${cm} * ${base})` : base, this.data).terms[0];
					next.options = { ...term.options, baseExpr: base };
					this.terms[i] = next;
				}
			}

			// Multiply numeric terms (em "2 * 3" só o primeiro fator)
			else if ((this.options.multiplyNumeric || times > 1) && term instanceof foundry.dice.terms.NumericTerm && !timesBefore(this.terms, i)) {
				term.options.baseNumber = term.options.baseNumber ?? term.number; // Reset back
				term.number = term.options.baseNumber;
				if (boosted) {
					term.number *= damageTimes(this.isCritical && this.options.multiplyNumeric ? this.options.criticalMultiplier ?? 2 : 1, times);
					term.options.critical = true;
				}
			}
		}

		// Add powerful critical bonus
		if (this.options.powerfulCritical && flatBonus > 0) {
			this.terms.push(new foundry.dice.terms.OperatorTerm({ operator: "+" }));
			this.terms.push(new foundry.dice.terms.NumericTerm({ number: flatBonus, options: { flavor: game.i18n.localize("TRPG.PowerfulCritical"), powerfulBonus: true } }));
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
	async configureDialog({ title, defaultRollMode, defaultCritical = false, template, allowCritical = true, conditionals = [] } = {}, options = {}) {
		this._conditionals = conditionals;
		// Render the Dialog inner HTML
		const content = await foundry.applications.handlebars.renderTemplate(template ?? this.constructor.EVALUATION_TEMPLATE, {
			formula: this.formula,
			conditionals,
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

		const append = (formula, label) => {
			const bonus = safeRoll(formula, this.data, label);
			if (!bonus) return;
			if (!(bonus.terms[0] instanceof foundry.dice.terms.OperatorTerm)) this.terms.push(new foundry.dice.terms.OperatorTerm({ operator: "+" }));
			this.terms = this.terms.concat(bonus.terms);
		};
		// Bônus digitado e situações marcadas na janela
		if (form.bonus.value.trim()) append(form.bonus.value.trim(), "bônus");
		for (const el of form.querySelectorAll('input[name^="conditional."]:checked')) {
			const c = this._conditionals?.[Number(el.dataset.index)];
			if (c?.times) {
				this.options.times = Math.max(this.options.times ?? 1, c.times);
				this.options.flavor = `${this.options.flavor ?? ""} [${c.name} ${c.value}]`;
			} else if (c) append(c.value, c.name);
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
