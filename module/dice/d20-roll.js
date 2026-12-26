import { getMessageMode } from "./message-mode.js";
import { takeResult } from "../testes.js";

/**
 * A type of Roll specific to a d20-based check, save, or attack roll in the 5e system.
 * @param {string} formula                       The string formula to parse
 * @param {object} data                          The data object against which to parse attributes within the formula
 * @param {object} [options={}]                  Extra optional arguments which describe or modify the D20Roll
 * @param {number} [options.advantageMode]             What advantage modifier to apply to the roll (none, advantage, disadvantage)
 * @param {number} [options.critical]                  The value of d20 result which represents a critical success
 * @param {number} [options.fumble]                    The value of d20 result which represents a critical failure
 * @param {(number)} [options.targetValue]             Assign a target value against which the result of this roll should be compared
 * @param {boolean} [options.elvenAccuracy=false]      Allow Elven Accuracy to modify this roll?
 * @param {boolean} [options.halflingLucky=false]      Allow Halfling Luck to modify this roll?
 * @param {boolean} [options.reliableTalent=false]     Allow Reliable Talent to modify this roll?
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

export default class D20Roll extends foundry.dice.Roll {
	constructor(formula, data, options) {
		super(formula, data, options);
		if (!(this.terms[0] instanceof foundry.dice.terms.Die && this.terms[0].faces === 20)) {
			throw new Error(`Invalid D20Roll formula provided ${this.formula}`);
		}
		this.configureModifiers();
	}

	/* -------------------------------------------- */

	/**
	 * Advantage mode of a 5e d20 roll
	 * @enum {number}
	 */
	static ADV_MODE = {
		NORMAL: 0,
		ADVANTAGE: 1,
		DISADVANTAGE: -1,
	};

	/**
	 * The HTML template path used to configure evaluation of this Roll
	 * @type {string}
	 */
	static EVALUATION_TEMPLATE = "systems/trpg/templates/chat/roll-dialog.html";

	/* -------------------------------------------- */

	/**
	 * A convenience reference for whether this D20Roll has advantage
	 * @type {boolean}
	 */
	get hasAdvantage() {
		return this.options.advantageMode === D20Roll.ADV_MODE.ADVANTAGE;
	}

	/**
	 * A convenience reference for whether this D20Roll has disadvantage
	 * @type {boolean}
	 */
	get hasDisadvantage() {
		return this.options.advantageMode === D20Roll.ADV_MODE.DISADVANTAGE;
	}

	/* -------------------------------------------- */
	/*  D20 Roll Methods                            */
	/* -------------------------------------------- */

	/**
	 * Apply optional modifiers which customize the behavior of the d20term
	 * @private
	 */
	configureModifiers() {
		const d20 = this.terms[0];
		d20.modifiers = [];

		// Halfling Lucky
		if (this.options.halflingLucky) d20.modifiers.push("r1=1");

		// Reliable Talent
		if (this.options.reliableTalent) d20.modifiers.push("min10");

		// Handle Advantage or Disadvantage
		if (this.hasAdvantage) {
			d20.number = this.options.elvenAccuracy ? 3 : 2;
			d20.modifiers.push("kh");
			d20.options.advantage = true;
		} else if (this.hasDisadvantage) {
			d20.number = 2;
			d20.modifiers.push("kl");
			d20.options.disadvantage = true;
		} else d20.number = 1;

		// Assign critical and fumble thresholds
		if (this.options.critical) d20.options.critical = this.options.critical;
		if (this.options.fumble) d20.options.fumble = this.options.fumble;
		if (this.options.targetValue) d20.options.target = this.options.targetValue;

		// Re-compile the underlying formula
		this.resetFormula();
	}

	/* -------------------------------------------- */

	/** @inheritdoc */
	async toMessage(messageData = {}, options = {}) {
		// Evaluate the roll now so we have the results available to determine whether reliable talent came into play
		if (this.total == null) await this.evaluate();

		// Add appropriate advantage mode message flavor and dnd5e roll flags
		messageData.flavor = messageData.flavor || this.options.flavor;
		if (this.hasAdvantage) messageData.flavor += ` (${game.i18n.localize("TRPG.Advantage")})`;
		else if (this.hasDisadvantage) messageData.flavor += ` (${game.i18n.localize("TRPG.Disadvantage")})`;

		// Add reliable talent to the d20-term flavor text if it applied
		if (this.options.reliableTalent) {
			const d20 = this.dice[0];
			const isRT = d20.results.every((r) => !r.active || r.result < 10);
			const label = `(${game.i18n.localize("TRPG.FlagsReliableTalent")})`;
			if (isRT) d20.options.flavor = d20.options.flavor ? `${d20.options.flavor} (${label})` : label;
		}

		// Record the preferred rollMode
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
	 * @param {number} [data.defaultAction]       The button marked as default
	 * @param {boolean} [data.chooseModifier]     Choose which ability modifier should be applied to the roll?
	 * @param {string} [data.defaultAbility]      For tool rolls, the default ability modifier applied to the roll
	 * @param {string} [data.template]            A custom path to an HTML template to use instead of the default
	 * @param {object} options                  Additional Dialog customization options
	 * @returns {Promise<D20Roll|null>}         A resulting D20Roll object constructed with the dialog, or null if the dialog was closed
	 */
	async configureDialog({ title, defaultRollMode, defaultAction = D20Roll.ADV_MODE.NORMAL, chooseModifier = false, defaultAbility, conditionals = [], check = null, template } = {}, options = {}) {
		this._conditionals = conditionals;
		// Render the Dialog inner HTML
		const content = await foundry.applications.handlebars.renderTemplate(template ?? this.constructor.EVALUATION_TEMPLATE, {
			formula: this.formula,
			defaultRollMode,
			rollModes: Object.fromEntries(Object.entries(CONFIG.ChatMessage.modes).map(([mode, { label }]) => [mode, label])),
			chooseModifier,
			defaultAbility,
			abilities: CONFIG.TRPG.abilities,
			conditionals,
			check,
		});

		// Tormenta RPG não tem vantagem/desvantagem (só existiam por herança do D&D 5e): um botão "Rolar".
		return foundry.applications.api.DialogV2.wait({
			...options,
			window: { ...options.window, title },
			classes: ["dnd5e", "trpg-config-app", "trpg-roll-dialog"], // dnd5e: variáveis de cor do tema
			content: content.replace(/<\/?form\b[^>]*>/gi, ""),
			rejectClose: false,
			buttons: [
				{
					action: "roll",
					label: "Rolar",
					icon: "fas fa-dice-d20",
					default: true,
					callback: (_event, button) => this._onDialogSubmit(button.form, defaultAction),
				},
				// Sem pressão (p. 79): resultado certo em vez do dado
				...(check?.canTake ? [10, 20] : []).map((n) => ({
					action: `take${n}`, label: `Escolher ${n}`, icon: "fas fa-hourglass",
					callback: (_event, button) => this._onDialogSubmit(button.form, defaultAction, n),
				})),
			],
		});
	}

	/* -------------------------------------------- */

	/**
	 * Soma condicionais à rolagem e acrescenta seus nomes ao texto do chat.
	 * @param {{name: string, value: string|number}[]} list
	 */
	applyConditionals(list = []) {
		const used = [];
		this.options.situations = [...(this.options.situations ?? []), ...list.map((c) => c.id).filter(Boolean)];
		for (const c of list) {
			// Camuflagem: não muda o ataque; a chance de falha é rolada depois de acertar (vale a maior)
			if (c.miss) {
				this.options.missChance = Math.max(this.options.missChance ?? 0, c.miss);
				used.push(`${c.name}: ${c.value}`);
				continue;
			}
			// Golpe de misericórdia: não soma nada, o acerto crítico é automático (target-results.js)
			if (c.auto) {
				used.push(c.name);
				continue;
			}
			const value = String(c.value ?? "").trim();
			if (!value || value === "0") continue;
			const extra = safeRoll(value, this.data, c.name);
			if (!extra) continue;
			if (!(extra.terms[0] instanceof foundry.dice.terms.OperatorTerm)) this.terms.push(new foundry.dice.terms.OperatorTerm({ operator: "+" }));
			this.terms = this.terms.concat(extra.terms);
			used.push(`${c.name} ${/^[+-]/.test(value) ? value : `+${value}`}`);
		}
		if (used.length) {
			this.options.flavor = `${this.options.flavor ?? ""} [${used.join("; ")}]`;
			this._formula = this.constructor.getFormula(this.terms);
		}
	}

	/* -------------------------------------------- */

	/**
	 * Handle submission of the Roll evaluation configuration Dialog
	 * @param {jQuery} html             The submitted dialog content
	 * @param {number} advantageMode    The chosen advantage mode
	 * @private
	 */
	_onDialogSubmit(form, advantageMode, take = 0) {

		// Append a situational bonus term
		if (form.bonus.value.trim()) {
			const bonus = safeRoll(form.bonus.value.trim(), this.data, "bônus");
			if (bonus && !(bonus.terms[0] instanceof foundry.dice.terms.OperatorTerm)) this.terms.push(new foundry.dice.terms.OperatorTerm({ operator: "+" }));
			if (bonus) this.terms = this.terms.concat(bonus.terms);
		}

		// Condicionais marcados na janela
		const checked = [...form.querySelectorAll('input[name^="conditional."]:checked')].map((el) => this._conditionals?.[Number(el.dataset.index)]).filter(Boolean);
		this.applyConditionals(checked);

		// Customize the modifier
		if (form.ability?.value) {
			const abl = this.data.abilities[form.ability.value];
			this.terms.findSplice((t) => t.term === "@mod", new foundry.dice.terms.NumericTerm({ number: abl.mod }));
			this.options.flavor += ` (${CONFIG.TRPG.abilities[form.ability.value]})`;
		}

		// Apply advantage or disadvantage
		this.options.advantageMode = advantageMode;
		this.options.messageMode = form.rollMode.value;
		if (form.against?.value) this.options.against = form.against.value;
		if (form.helping?.checked) Object.assign(this.options, { helping: true, against: "" });
		this.configureModifiers();
		if (take) {
			takeResult(this.terms[0], take);
			this.options.flavor = `${this.options.flavor ?? ""} (escolheu ${take})`;
		}
		return this;
	}
}
