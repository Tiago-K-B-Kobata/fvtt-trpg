/**
 * Resumo do grupo para o mestre: monta a linha de cada personagem a partir dos dados do ator (puro, testável).
 */
import { CONDITIONS, hpState } from "./rules.js";
import { durationOf, roundsStatus } from "./combat-rules.js";

/**
 * Efeitos ativos de uma criatura para o mestre mexer: condições, dano por turno, habilidades ligadas, magias.
 * Bônus fixos de item ficam de fora. `timed`: dá para somar e tirar rodadas.
 */
export function effectRows(effects, combat = {}) {
	return [...(effects ?? [])].filter((e) => !e.disabled && !e.transfer).map((e) => {
		const dot = e.flags?.trpg?.dot;
		const left = dot ? dot.left ?? null : roundsStatus(durationOf(e), combat).left;
		return { id: e.id, name: e.name, left: left || null, timed: Boolean(left) };
	});
}

/** Soma ou tira rodadas; sem rodadas sobrando, o efeito acaba. */
export function shiftRounds(fx, delta) {
	const dot = fx.flags?.trpg?.dot;
	if (dot) return dot.left + delta > 0 ? fx.update({ "flags.trpg.dot.left": dot.left + delta }) : fx.delete();
	const rounds = durationOf(fx).rounds + delta;
	return rounds > 0 ? fx.update({ "duration.value": rounds, "duration.units": "rounds" }) : fx.delete();
}

const pct = (v, max) => Math.min(100, Math.max(0, Math.round(((Number(v) || 0) / Math.max(1, Number(max) || 0)) * 100)));

/**
 * @param {{name:string, img:string, uuid:string, system:object, flags?:object, statuses?:Set<string>, effects?:Iterable}} a
 * @param {{round?:number, turn?:number}} [combat]
 */
export function partyRow(a, combat = {}) {
	const at = a.system?.attributes ?? {};
	const hp = at.hp ?? {};
	const mp = at.mp ?? {};
	const hpMax = (Number(hp.max) || 0) + (Number(hp.tempmax) || 0);
	const mpMax = (Number(mp.max) || 0) + (Number(mp.tempmax) || 0);
	const st = hp.state ? hp : hpState(hp.value, Number(hp.max) || 0);
	const saves = a.system?.saves ?? {};
	const sv = (k) => {
		const n = Number(saves[k]?.save);
		return Number.isFinite(n) ? (n >= 0 ? `+${n}` : `${n}`) : "—";
	};
	const effects = [...(a.effects ?? [])];
	const conds = [...(a.statuses ?? [])].filter((id) => CONDITIONS[id]).map((id) => {
		const fx = effects.find((e) => e.statuses?.has?.(id));
		const left = roundsStatus(durationOf(fx), combat).left;
		return { id, label: CONDITIONS[id].label, left: left || null };
	});
	return {
		name: a.name,
		ally: Boolean(a.flags?.trpg?.ally?.of),
		img: a.img,
		uuid: a.uuid,
		hp: { value: Number(hp.value) || 0, max: hpMax, temp: Number(hp.temp) || 0, pct: pct(hp.value, hpMax), state: st.state === "ok" ? "" : st.state, deathAt: st.deathAt },
		mp: { value: Number(mp.value) || 0, max: mpMax, temp: Number(mp.temp) || 0, pct: pct(mp.value, mpMax) },
		ac: Number(at.ac?.value) || 0,
		points: a.points ?? null,
		saves: { fort: sv("fortitude"), ref: sv("reflex"), von: sv("will") },
		rd: String(a.flags?.trpg?.rd ?? "").trim(),
		re: String(a.flags?.trpg?.re ?? "").trim(),
		conds,
		fx: effectRows(effects, combat),
	};
}
