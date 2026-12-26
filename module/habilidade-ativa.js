/**
 * Habilidades de ligar e desligar com prazo (Fúria) e o que elas deixam para trás; e a guarda aberta da investida.
 * Ligada, a habilidade prende um efeito no personagem: aparece no token, conta as rodadas como as condições
 * (condition-effects.js) e, quando acaba ou é retirado, desliga a habilidade.
 */
import { durationData } from "./combat-rules.js";
import { applyCondition } from "./condition-effects.js";
import { formulaValue } from "./livros.js";

const MINUTE = 10; // rodadas
const UNITS = { round: 1, rounds: 1, minute: MINUTE, minutes: MINUTE };
const isRage = (item) => /^f[úu]ria( b[áa]rbara)?$/i.test(String(item.name).trim());

/** Rodadas que a habilidade dura (0 = não tem prazo). */
export function toggleRounds(item) {
	const d = item.system?.duration ?? {};
	const mult = UNITS[d.units];
	if (!mult || d.value === null || d.value === undefined || d.value === "") return 0;
	const abl = item.actor?.system?.abilities ?? {};
	const vars = Object.fromEntries(Object.entries({ for: "str", des: "dex", con: "con", int: "int", sab: "wis", car: "cha" }).map(([k, a]) => [k, Number(abl[a]?.mod) || 0]));
	vars.nivel = Number(item.actor?.system?.details?.level) || 0;
	try { return Math.max(1, Math.floor(formulaValue(d.value, vars) * mult)); } catch { return 0; }
}

/** Condição que fica quando a habilidade acaba: fatigado de novo vira exausto, e exausto de novo cai inconsciente (p. 239). */
export function endCondition(item) {
	const after = item.flags?.trpg?.after ?? (isRage(item) ? "fatigued" : "");
	if (after !== "fatigued") return "";
	const st = item.actor?.statuses;
	return st?.has("exausto") ? "inconsciente" : st?.has("fatigado") ? "exausto" : "fatigado";
}

/** A habilidade vale uma vez por encontro e já foi usada neste combate? */
export const usedThisFight = (item) => Boolean(game.combat?.started && (item.flags?.trpg?.encounter || isRage(item)) && item.flags?.trpg?.usedIn === game.combat.id);

const effectsOf = (item) => [...(item.actor?.effects ?? [])].filter((e) => e.flags?.trpg?.toggleItem === item.id);

/** Depois de ligar ou desligar: prende ou tira o efeito e aplica o cansaço. */
export async function afterToggle(item, on, { late = 0 } = {}) {
	if (!item.actor) return;
	for (const fx of effectsOf(item)) await fx.delete();
	// Inspirar Grandeza: PV temporários enquanto durar (não somam com outros, vale o maior)
	const extra = Number(item.flags?.trpg?.tempHp) || 0;
	if (extra) {
		const temp = Number(item.actor.system.attributes.hp.temp) || 0;
		const mine = on ? extra > temp : item.flags.trpg.tempGiven !== false && temp <= extra; // sem a marca = ligada antes desta versão // PV temporários de outra fonte ficam
		if (mine) await item.actor.update({ "system.attributes.hp.temp": on ? extra : 0 });
		await item.update({ "flags.trpg.tempGiven": on && mine });
	}
	if (on) {
		const rounds = toggleRounds(item);
		if (!rounds) return;
		const always = globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS;
		await item.actor.createEmbeddedDocuments("ActiveEffect", [{
			name: item.name, img: item.img || "icons/svg/aura.svg", description: "<p>Retire este efeito para encerrar antes.</p>",
			...(always === undefined ? {} : { showIcon: always }),
			...durationData(rounds, game.combat),
			flags: { trpg: { toggleItem: item.id } },
		}]);
		return;
	}
	const status = endCondition(item);
	// O relógio pulou: desconta do minuto de cansaço o que já passou
	const left = MINUTE - Math.floor(late / 6);
	if (!status || (status !== "inconsciente" && left <= 0)) return;
	const before = { exausto: "fatigado", inconsciente: "" }[status];
	for (const fx of [...(item.actor.effects ?? [])].filter((e) => before && e.statuses?.has?.(before))) await fx.delete();
	await applyCondition(item.actor, status, status === "inconsciente" ? 0 : left);
}

/** Hook deleteActiveEffect: acabaram as rodadas, ou alguém tirou o efeito → desliga. Só no computador de quem apagou. */
export async function effectGone(fx, options, userId) {
	const id = fx.flags?.trpg?.toggleItem;
	if (!id || userId !== game.user.id) return;
	const item = fx.parent?.items?.get(id);
	if (!item?.flags?.trpg?.active) return;
	await item.update({ "flags.trpg.active": false });
	await afterToggle(item, false, { late: Number(options?.trpgLate) || 0 });
}

/** Descanso desliga sem cansar: tira só os avisos. */
export async function clearToggleEffects(actor) {
	for (const fx of [...(actor.effects ?? [])].filter((e) => e.flags?.trpg?.toggleItem)) await fx.delete();
}

/** Atacou em investida: −2 na CA até o começo do próximo turno. Fora de combate não há turno para contar. */
export async function chargePenalty(actor, situations = []) {
	if (!situations.includes("sit-investida") || actor?.statuses?.has("investida")) return;
	if (!game.combat?.started || ![...game.combat.combatants].some((c) => c.actor === actor || (c.actor?.uuid && c.actor.uuid === actor.uuid))) return;
	await applyCondition(actor, "investida", 1);
}
