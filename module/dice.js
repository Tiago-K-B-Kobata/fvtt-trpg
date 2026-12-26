import { damagePartTotals } from "./combat-rules.js";
import { getMessageMode } from "./dice/message-mode.js";

export { default as D20Roll } from "./dice/d20-roll.js";
export { default as DamageRoll } from "./dice/damage-roll.js";

/**
 * A standardized helper function for simplifying the constant parts of a multipart roll formula
 *
 * @param {string} formula                 The original Roll formula
 * @param {Object} data                    Actor or item data against which to parse the roll
 * @param {Object} options                 Formatting options
 * @param {boolean} options.constantFirst   Puts the constants before the dice terms in the resulting formula
 *
 * @return {string}                        The resulting simplified formula
 */
/* Cache dos rótulos de dano: a cada atualização do personagem, cada item refaz o rótulo (análise da fórmula pelo
   Foundry). Com a mesma fórmula já resolvida (variáveis trocadas pelos valores), reaproveita o resultado. */
const SIMPLIFY_CACHE = new Map();
const SIMPLIFY_MAX = 2000;

export function simplifyRollFormula(formula, data, { constantFirst = false } = {}) {
	let key = null;
	try {
		const resolved = foundry.dice.Roll.replaceFormulaData(String(formula ?? ""), data ?? {}, { warn: false });
		key = `${constantFirst ? 1 : 0}|${resolved}`;
		const hit = SIMPLIFY_CACHE.get(key);
		if (hit !== undefined) return hit;
	} catch {
		key = null; // sem cache: calcula direto
	}
	const out = _simplifyRollFormula(formula, data, { constantFirst });
	if (key) {
		if (SIMPLIFY_CACHE.size >= SIMPLIFY_MAX) SIMPLIFY_CACHE.clear();
		SIMPLIFY_CACHE.set(key, out);
	}
	return out;
}

function _simplifyRollFormula(formula, data, { constantFirst = false } = {}) {
	const roll = new foundry.dice.Roll(formula, data); // Parses the formula and replaces any @properties
	const terms = roll.terms;

	// Some terms are "too complicated" for this algorithm to simplify
	// In this case, the original formula is returned.
	if (terms.some(_isUnsupportedTerm)) return roll.formula;

	const rollableTerms = []; // Terms that are non-constant, and their associated operators
	const constantTerms = []; // Terms that are constant, and their associated operators
	let operators = []; // Temporary storage for operators before they are moved to one of the above

	for (let term of terms) {
		// For each term
		if (term instanceof foundry.dice.terms.OperatorTerm) operators.push(term); // If the term is an addition/subtraction operator, push the term into the operators array
		else {
			// Otherwise the term is not an operator
			if (term instanceof foundry.dice.terms.DiceTerm) {
				// If the term is something rollable
				rollableTerms.push(...operators); // Place all the operators into the rollableTerms array
				rollableTerms.push(term); // Then place this rollable term into it as well
			} //
			else {
				// Otherwise, this must be a constant
				constantTerms.push(...operators); // Place the operators into the constantTerms array
				constantTerms.push(term); // Then also add this constant term to that array.
			} //
			operators = []; // Finally, the operators have now all been assigend to one of the arrays, so empty this before the next iteration.
		}
	}

	const constantFormula = foundry.dice.Roll.getFormula(constantTerms); // Cleans up the constant terms and produces a new formula string
	const rollableFormula = foundry.dice.Roll.getFormula(rollableTerms); // Cleans up the non-constant terms and produces a new formula string

	// Mathematically evaluate the constant formula to produce a single constant term
	let constantPart = undefined;
	if (constantFormula) {
		try {
			constantPart = foundry.dice.Roll.safeEval(constantFormula);
		} catch (err) {
			console.warn(`Unable to evaluate constant term ${constantFormula} in simplifyRollFormula`);
		}
	}

	// Order the rollable and constant terms, either constant first or second depending on the optional argument
	const parts = constantFirst ? [constantPart, rollableFormula] : [rollableFormula, constantPart];

	// Join the parts with a + sign, pass them to `Roll` once again to clean up the formula
	const joined = parts.filterJoin(" + ");
	if (!joined) return constantPart === 0 ? "0" : ""; // +2 e −2 dão 0, não vazio
	return new foundry.dice.Roll(joined).formula;
}

/* -------------------------------------------- */

/**
 * Only some terms are supported by simplifyRollFormula, this method returns true when the term is not supported.
 * @param {*} term - A single Dice term to check support on
 * @return {Boolean} True when unsupported, false if supported
 */
function _isUnsupportedTerm(term) {
	const diceTerm = term instanceof foundry.dice.terms.DiceTerm;
	const operator = term instanceof foundry.dice.terms.OperatorTerm && ["+", "-"].includes(term.operator);
	const number = term instanceof foundry.dice.terms.NumericTerm;

	return !(diceTerm || operator || number);
}

/* -------------------------------------------- */
/* D20 Roll                                     */
/* -------------------------------------------- */

/**
 * A standardized helper function for managing core 5e d20 rolls.
 * Holding SHIFT, ALT, or CTRL when the attack is rolled will "fast-forward".
 * This chooses the default options of a normal attack with no bonus, Advantage, or Disadvantage respectively
 *
 * @param {string[]} parts          The dice roll component parts, excluding the initial d20
 * @param {object} data             Actor or item data against which to parse the roll
 *
 * @param {boolean} [advantage]       Apply advantage to the roll (unless otherwise specified)
 * @param {boolean} [disadvantage]    Apply disadvantage to the roll (unless otherwise specified)
 * @param {number} [critical]         The value of d20 result which represents a critical success
 * @param {number} [fumble]           The value of d20 result which represents a critical failure
 * @param {number} [targetValue]      Assign a target value against which the result of this roll should be compared
 * @param {boolean} [elvenAccuracy]   Allow Elven Accuracy to modify this roll?
 * @param {boolean} [halflingLucky]   Allow Halfling Luck to modify this roll?
 * @param {boolean} [reliableTalent]  Allow Reliable Talent to modify this roll?

 * @param {boolean} [chooseModifier=false] Choose the ability modifier that should be used when the roll is made
 * @param {boolean} [fastForward=false] Allow fast-forward advantage selection
 * @param {Event} [event]             The triggering event which initiated the roll
 * @param {string} [rollMode]         A specific roll mode to apply as the default for the resulting roll
 * @param {string} [template]         The HTML template used to render the roll dialog
 * @param {string} [title]            The dialog window title
 * @param {Object} [dialogOptions]    Modal dialog options
 *
 * @param {boolean} [chatMessage=true] Automatically create a Chat Message for the result of this roll
 * @param {object} [messageData={}] Additional data which is applied to the created Chat Message, if any
 * @param {string} [rollMode]       A specific roll mode to apply as the default for the resulting roll
 * @param {object} [speaker]        The ChatMessage speaker to pass when creating the chat
 * @param {string} [flavor]         Flavor text to use in the posted chat message
 *
 * @return {Promise<D20Roll|null>}  The evaluated D20Roll, or null if the workflow was cancelled
 */
function validParts(parts, data) {
	const R = foundry.dice.Roll;
	if (typeof R.validate !== "function") return parts;
	return parts.map((p) => {
		const text = R.replaceFormulaData(String(p), data, { missing: "0" });
		if (R.validate(text)) return p;
		ui.notifications?.warn(`Bônus ignorado, não é uma fórmula: ${text}`);
		return "0"; // mantém o lugar: o dano separa as partes por tipo
	});
}

export async function d20Roll({
	parts = [],
	data = {}, // Roll creation
	advantage,
	disadvantage,
	fumble = 1,
	critical = 20,
	targetValue,
	elvenAccuracy,
	halflingLucky,
	reliableTalent, // Roll customization
	chooseModifier = false,
	conditionals = [], // [{id, name, value, active}] — caixas na janela de rolagem
	check = null, // teste de perícia ou habilidade: oposto, ajuda, escolher 10/20 (module/testes.js)
	fastForward = false,
	event,
	template,
	title,
	dialogOptions, // Dialog configuration
	chatMessage = true,
	messageData = {},
	rollMode,
	speaker,
	flavor, // Chat Message customization
} = {}) {
	// Handle input arguments
	parts = validParts(parts, data);
	const formula = ["1d20"].concat(parts).join(" + ");
	const { advantageMode, isFF } = _determineAdvantageMode({ advantage, disadvantage, fastForward, event });
	const defaultRollMode = getMessageMode(rollMode);
	if (chooseModifier && !isFF) data["mod"] = "@mod";

	// Construct the D20Roll instance
	const roll = new CONFIG.Dice.D20Roll(formula, data, {
		flavor: flavor || title,
		advantageMode,
		messageMode: defaultRollMode,
		critical,
		fumble,
		targetValue,
		elvenAccuracy,
		halflingLucky,
		reliableTalent,
	});

	// Prompt a Dialog to further configure the D20Roll
	if (!isFF) {
		const configured = await roll.configureDialog(
			{
				title,
				chooseModifier,
				defaultRollMode: defaultRollMode,
				defaultAction: advantageMode,
				defaultAbility: data?.item?.ability,
				conditionals,
				check,
				template,
			},
			dialogOptions
		);
		if (!configured) return null; // janela fechada/cancelada (null ou undefined)
	} else {
		// Rolagem direta (Shift): só entram os condicionais marcados como "sempre ativos"
		roll.applyConditionals(conditionals.filter((c) => c.active));
	}

	// Evaluate the configured roll
	await roll.evaluate();

	// Create a Chat Message
	if (speaker) {
		console.warn(`You are passing the speaker argument to the d20Roll function directly which should instead be passed as an internal key of messageData`);
		messageData.speaker = speaker;
	}
	if (roll && chatMessage) await roll.toMessage(messageData);
	return roll;
}

/* -------------------------------------------- */

/**
 * Determines whether this d20 roll should be fast-forwarded, and whether advantage or disadvantage should be applied
 * @returns {{isFF: boolean, advantageMode: number}}  Whether the roll is fast-forward, and its advantage mode
 */
function _determineAdvantageMode({ event, advantage = false, disadvantage = false, fastForward = false } = {}) {
	// Mesa: clique abre a janela (condicionais, bônus de situação); Shift+clique rola direto.
	// Tormenta RPG não tem vantagem/desvantagem: Alt/Ctrl não mudam mais o modo.
	const isFF = Boolean(fastForward || event?.shiftKey);
	let advantageMode = CONFIG.Dice.D20Roll.ADV_MODE.NORMAL;
	if (advantage) advantageMode = CONFIG.Dice.D20Roll.ADV_MODE.ADVANTAGE;
	else if (disadvantage) advantageMode = CONFIG.Dice.D20Roll.ADV_MODE.DISADVANTAGE;
	return { isFF, advantageMode };
}

/* -------------------------------------------- */
/* Damage Roll                                  */
/* -------------------------------------------- */

/**
 * A standardized helper function for managing core 5e damage rolls.
 * Holding SHIFT, ALT, or CTRL when the attack is rolled will "fast-forward".
 * This chooses the default options of a normal attack with no bonus, Critical, or no bonus respectively
 *
 * @param {string[]} parts          The dice roll component parts, excluding the initial d20
 * @param {object} [data]           Actor or item data against which to parse the roll
 *
 * @param {boolean} [critical=false] Flag this roll as a critical hit for the purposes of fast-forward or default dialog action
 * @param {number} [criticalBonusDice=0] A number of bonus damage dice that are added for critical hits
 * @param {number} [criticalMultiplier=2] A critical hit multiplier which is applied to critical hits
 * @param {boolean} [multiplyNumeric=false] Multiply numeric terms by the critical multiplier
 * @param {boolean} [powerfulCritical=false] Apply the "powerful criticals" house rule to critical hits

 * @param {boolean} [fastForward=false] Allow fast-forward advantage selection
 * @param {Event}[event]            The triggering event which initiated the roll
 * @param {boolean} [allowCritical=true] Allow the opportunity for a critical hit to be rolled
 * @param {string} [template]       The HTML template used to render the roll dialog
 * @param {string} [title]          The dice roll UI window title
 * @param {object} [dialogOptions]  Configuration dialog options
 *
 * @param {boolean} [chatMessage=true] Automatically create a Chat Message for the result of this roll
 * @param {object} [messageData={}] Additional data which is applied to the created Chat Message, if any
 * @param {string} [rollMode]       A specific roll mode to apply as the default for the resulting roll
 * @param {object} [speaker]        The ChatMessage speaker to pass when creating the chat
 * @param {string} [flavor]         Flavor text to use in the posted chat message
 *
 * @return {Promise<DamageRoll|null>} The evaluated DamageRoll, or null if the workflow was canceled
 */
export async function damageRoll({
	parts = [],
	data, // Roll creation
	critical = false,
	criticalBonusDice,
	criticalMultiplier,
	multiplyNumeric,
	onlyFirstDie,
	powerfulCritical, // Damage customization
	fastForward = false,
	event,
	allowCritical = true,
	template,
	title,
	dialogOptions, // Dialog configuration
	chatMessage = true,
	messageData = {},
	rollMode,
	speaker,
	flavor, // Chat Message customization
	partTypes = null, // tipos de cada parte do dano (alvo: RD/RE)
	partCounts = null, // quantos termos cada parte ocupa
	empower = null, // Potencializar Magia: { formula } da rolagem normal, se a magia também foi maximizada
	critDice = [], // [["1d10", "fire"]]: dados que só saem no crítico e não multiplicam (Explosão flamejante, Trovejante)
	conditionals = [], // [{name, value, active}] — caixas de situação na janela (ataque furtivo, inimigo predileto…)
} = {}) {
	// Handle input arguments
	const defaultRollMode = getMessageMode(rollMode);

	// Construct the DamageRoll instance
	parts = validParts(parts, data);
	const formula = parts.join(" + ");
	const crit = _determineCriticalMode({ critical, fastForward, event });
	const isFF = crit.isFF;
	const isCritical = allowCritical !== false && crit.isCritical; // cura: nem o Alt+clique dá crítico
	const roll = new CONFIG.Dice.DamageRoll(formula, data, {
		flavor: flavor || title,
		messageMode: defaultRollMode,
		critical: isCritical,
		criticalBonusDice,
		criticalMultiplier,
		multiplyNumeric,
		onlyFirstDie,
		powerfulCritical,
	});

	// Prompt a Dialog to further configure the DamageRoll
	if (!isFF) {
		const configured = await roll.configureDialog(
			{
				title,
				defaultRollMode: defaultRollMode,
				defaultCritical: isCritical,
				template,
				allowCritical,
				conditionals,
			},
			dialogOptions
		);
		if (!configured) return null; // janela fechada/cancelada (null ou undefined)
	}

	// Evaluate the configured roll
	await roll.evaluate();

	// Potencializar Magia (p. 108): +50% do resultado; maximizada, metade do que sairia rolando normalmente
	let bonus = 0;
	if (empower) {
		let base = roll.total;
		if (empower.formula) {
			// O que sobra das partes é o bônus digitado na janela: também é potencializado
			const own = partCounts?.every((n) => n > 0) ? damagePartTotals(roll.terms, partCounts) : null;
			const typed = own ? roll.total - own.reduce((s, v) => s + v, 0) : 0;
			base = (await new foundry.dice.Roll(empower.formula, data).evaluate()).total * (roll.options.critical ? criticalMultiplier ?? 2 : 1) + typed;
		}
		bonus = Math.max(0, Math.floor(base / 2));
	}

	const burst = [];
	for (const [f, type] of roll.options?.critical ? critDice : []) burst.push({ type, roll: await new foundry.dice.Roll(f).evaluate() });

	// Total de cada parte (com tipo) para "Aplicar dano" descontar RD/RE; o que sobrar (bônus da janela,
	// dados extras de crítico) vai para a primeira parte
	if (partTypes?.length) {
		const totals = partCounts?.every((n) => n > 0) ? damagePartTotals(roll.terms, partCounts) : null;
		let dmgParts = [{ type: partTypes[0] ?? "", total: roll.total }];
		if (totals) {
			dmgParts = partTypes.map((type, i) => ({ type: type ?? "", total: totals[i] }));
			const rest = roll.total - totals.reduce((s, v) => s + v, 0);
			if (rest) dmgParts[0].total += rest;
		}
		// +50%: cada parte leva a sua fração, a primeira fica com o arredondamento
		if (bonus) {
			const sum = dmgParts.reduce((s, p) => s + p.total, 0) || 1;
			let left = bonus;
			for (const p of dmgParts.slice(1)) {
				const share = Math.min(left, Math.round((bonus * p.total) / sum));
				p.total += share;
				left -= share;
			}
			dmgParts[0].total += left;
		}
		dmgParts.push(...burst.map((b) => ({ type: b.type, total: b.roll.total })));
		messageData = { ...messageData, "flags.trpg.damageParts": dmgParts };
		// Não conseguiu separar o dano por tipo: o cartão avisa o mestre em vez de falhar em silêncio
		if (!totals && new Set(partTypes.map((t) => t ?? "")).size > 1) messageData["flags.trpg.partsUnaligned"] = true;
	}

	if (bonus) {
		const terms = foundry.dice.terms;
		const extra = [new terms.OperatorTerm({ operator: "+" }), new terms.NumericTerm({ number: bonus, options: { flavor: "Potencializada" } })];
		for (const t of extra) await t.evaluate();
		roll.terms.push(...extra);
		roll._total = roll.total + bonus;
		roll.resetFormula();
	}

	for (const b of burst) {
		const plus = new foundry.dice.terms.OperatorTerm({ operator: "+" });
		await plus.evaluate();
		roll.terms.push(plus, ...b.roll.terms);
		roll._total = roll.total + b.roll.total;
		roll.resetFormula();
	}

	// Create a Chat Message
	if (speaker && !messageData.speaker) messageData = { ...messageData, speaker }; // sem isto o dano saía em nome do token selecionado
	if (roll && chatMessage) await roll.toMessage(messageData);
	return roll;
}

/* -------------------------------------------- */

/**
 * Determines whether this d20 roll should be fast-forwarded, and whether advantage or disadvantage should be applied
 * @returns {{isFF: boolean, isCritical: boolean}}  Whether the roll is fast-forward, and whether it is a critical hit
 */
function _determineCriticalMode({ event, critical = false, fastForward = false } = {}) {
	// Clique abre a janela (normal/crítico); Shift+clique rola direto; Alt+clique rola crítico direto.
	const isFF = Boolean(fastForward || event?.shiftKey || event?.altKey);
	if (event?.altKey) critical = true;
	return { isFF, isCritical: critical };
}
