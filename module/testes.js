/**
 * Testes de perícia e habilidade entre pessoas (Básico p. 74 e 79–80): oposto contra os alvos marcados, prestar ajuda
 * e escolher 10 ou 20. A janela de rolagem mostra as opções; aqui ficam as regras e os cartões.
 */
import { settleOpposed } from "./combat-rules.js";
import { combatantOf } from "./acoes.js";

/** O oposto que o livro pede para cada perícia (a pessoa pode trocar na janela). */
const OPPOSED = { fur: "prc", prc: "fur", eng: "intu", dip: "intu", inti: "will", acr: "init" };
/** Quem tenta não fica sabendo na hora se deu certo: só o mestre vê o cartão. */
const SECRET = ["fur", "eng"];
const CHOICES = ["prc", "intu", "init", "will", "dip", "fur", "acr"];
const HELP_DC = 10;
const HELP_MINUTES = 15;

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const loc = (k) => game.i18n.localize(k ?? "");
const targetsOf = (actor) => [...(game.user?.targets ?? [])].filter((t) => t?.actor && t.actor !== actor);

/** Nome do teste do outro lado. */
export function againstLabel(id) {
	if (id === "will") return "Vontade";
	if (id.startsWith("ability.")) return loc(CONFIG.TRPG.abilities?.[id.slice(8)]);
	return loc(CONFIG.TRPG.skills?.[id]);
}

/** Bônus do outro lado no teste oposto. */
function againstBonus(actor, id) {
	const s = actor.system ?? {};
	if (id === "will") return Number(s.saves?.will?.save) || 0;
	if (id.startsWith("ability.")) return (Number(s.abilities?.[id.slice(8)]?.mod) || 0) + (Number(s.attributes?.conditionMods?.ability) || 0) - (Number(s.attributes?.negativeLevels) || 0);
	return Number(s.skills?.[id]?.total) || 0;
}

/**
 * O que a janela oferece além das situações.
 * @param {{skill?:string, ability?:string}} check
 * @returns {{against: {id:string,label:string,selected:boolean}[]|null, canTake:boolean, canHelp:boolean}}
 */
export function checkExtras(actor, { skill, ability }) {
	const own = skill ?? `ability.${ability}`;
	const def = skill ? OPPOSED[skill] ?? "" : "";
	const ids = [...new Set([def, ...(ability ? [own] : []), ...CHOICES, own])].filter(Boolean);
	return {
		against: targetsOf(actor).length ? [{ id: "", label: "Ninguém (CD do mestre)", selected: !def }, ...ids.map((id) => ({ id, label: againstLabel(id), selected: id === def }))] : null,
		canTake: skill !== "init" && !(game.combat?.started && combatantOf(actor)),
		canHelp: skill !== "init",
	};
}

/** Escolher 10 ou 20: o dado já vem com o resultado. Não conta como 20 natural. */
export function takeResult(die, value) {
	die.number = 1;
	die.modifiers = [];
	die.results = [{ result: value, active: true }];
	die._evaluated = true;
	Object.assign(die.options, { critical: 21, fumble: 0 });
}

/** Ajuda: +1 com 10, e mais 1 a cada 5 acima disso. */
export const helpBonus = (total) => (total < HELP_DC ? 0 : 1 + Math.floor((total - HELP_DC) / 5));

/** Ajudas recentes que este personagem pode usar neste teste, como caixas da janela (uma por ajudante, cada uma vale uma vez). */
export function helpOptions(messages, actorUuid, key, now = Date.now()) {
	const used = new Set(messages.flatMap((m) => m.rolls?.[0]?.options?.situations ?? []));
	const byHelper = new Map();
	for (const m of messages) {
		const h = m.flags?.trpg?.help;
		if (!h || h.key !== key || h.by === actorUuid || m.visible === false || now - m.timestamp > HELP_MINUTES * 60e3 || used.has(`help-${m.id}`)) continue;
		byHelper.set(h.by, { id: `help-${m.id}`, name: `Ajuda de ${h.name}`, value: `+${h.bonus}`, active: false });
	}
	return [...byHelper.values()];
}

/** Depois de rolar: cartão da ajuda ou do teste oposto, se a pessoa escolheu um dos dois. */
export async function postCheck(actor, { skill, ability, label }, roll) {
	const key = skill ?? `ability.${ability}`;
	const { helping, against } = roll.options ?? {};
	if (helping) {
		const { createWithMode } = await import("./target-results.js");
		const bonus = helpBonus(roll.total);
		return createWithMode({
			speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
			content: `<p><i class="fas fa-handshake-angle" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> ${bonus ? `ajuda em ${esc(label)}: quem lidera marca <strong>+${bonus}</strong> na janela do teste.` : `não ajudou em ${esc(label)} (precisava de ${HELP_DC}).`}</p>`,
			...(bonus ? { flags: { trpg: { help: { key, bonus, name: actor.name, by: actor.uuid } } } } : {}),
		}, roll.options?.messageMode ?? roll.options?.rollMode);
	}
	const targets = against ? targetsOf(actor) : [];
	if (!targets.length) return null;
	const { naturalD20, postOpposedCards } = await import("./target-results.js");
	const mine = { total: roll.total, d20: naturalD20(roll) };
	const vsLabel = againstLabel(against);
	const rows = [];
	const results = [];
	for (const t of targets) {
		const bonus = againstBonus(t.actor, against);
		const { winner, theirs: { d20 }, again } = await settleOpposed(mine, bonus, async () => (await new foundry.dice.Roll("1d20").evaluate()).total);
		const won = winner === "a";
		results.push({ tokenUuid: t.document.uuid, actorUuid: t.actor.uuid, won });
		rows.push({
			name: t.name, img: t.document.texture?.src ?? t.actor.img, rollText: `${label} ${mine.total}`,
			gmVs: `contra ${vsLabel} ${d20 + bonus} (d20: ${d20})`,
			gmNote: again ? `Empate total: os dois rolaram de novo, ${again[0]} contra ${again[1]}.` : "",
			outcome: won ? "Venceu" : "Perdeu", outcomeIcon: won ? "fa-check" : "fa-xmark", cls: won ? "is-good" : "is-bad",
		});
	}
	return postOpposedCards({ actor, roll, rows, title: `${label} contra ${vsLabel}`, gmTitle: `${label} contra ${vsLabel} (só o mestre)`, icon: "fa-scale-balanced", flags: { targetResults: { type: "opposed", results } }, secret: SECRET.includes(skill) });
}
