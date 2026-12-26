/**
 * Aliados com ficha própria: companheiro animal, montaria sagrada e familiar (Básico p. 54, 63 e 68).
 * A ficha do aliado é um personagem comum, com raça e classe de animal (data/livros/basico-aliados.json), presa ao dono por
 * flags.trpg.ally = { of, key, kind, species, models }. O nível dela acompanha o do dono e usa o mesmo assistente.
 * Regras puras: a parte do Foundry fica em module/aliados-mesa.js. Testado em trpg-preview/test/aliados.test.mjs.
 */
import { MAX_LEVEL, newPlan, planState } from "./plano-ficha.js";

export const KINDS = {
	animal: { name: "Companheiro animal", icon: "fa-paw", base: 1, lost: "Pode chamar outro depois de um dia inteiro em região selvagem." },
	montaria: { name: "Montaria sagrada", icon: "fa-horse", base: 5, lost: "Pode chamar outra depois de um dia inteiro de prece e meditação." },
	familiar: { name: "Familiar", icon: "fa-crow", base: 1, lost: "Pode chamar outro com um ritual de um dia e 100 TO em ingredientes." },
};
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Animais que servem para um tipo de aliado. */
export const speciesOf = (lib, kind, only = null, effective = Infinity) => lib.races.filter((r) => r.ally && r.kind === kind && (only ? only.includes(r.id) : !r.special && !lib.off?.has(r.book) && effective >= (r.minOwner ?? 0)));

/** Nível da ficha do aliado: o do quadro do livro, mais o que o dono subiu desde que o recebeu. */
export function levelFor(lib, species, rise = 0) {
	const race = lib.races.find((r) => r.id === species);
	if (race?.fixed) return 1;
	// Rinoceronte: só a partir do 13º nível do druida, já crescido. Grifo: um nível a cada dois do dono, do 6º em diante
	const up = race?.slow ? Math.floor((Math.max(0, rise) + 1 - race.slow.from) / race.slow.every) + 1 : rise - Math.max(0, (race?.minOwner ?? 1) - 1);
	return Math.min(MAX_LEVEL, (race?.born ?? 1) + Math.max(0, up));
}

/** Plano de um aliado novo. Os níveis do quadro do livro já vêm prontos; os outros abrem no assistente. */
export function allyPlan(lib, species, level = 1, { choices = {}, models = [], alignment = "tn" } = {}) {
	const race = lib.races.find((r) => r.id === species);
	if (!race?.ally) throw new Error(`Aliado não encontrado nos livros ligados: ${species}`);
	const born = race.born ?? 1;
	const n = Math.max(born, Math.min(MAX_LEVEL, level));
	const open = !race.born && !race.fixed; // companheiro animal: o poder e o talento do 1º nível são do jogador
	const levels = Array.from({ length: n }, () => ({ class: species }));
	levels[0] = { class: species, skills: ["prc"], ...(open ? { feats: [{ id: "vitalidade" }] } : {}) };
	return { ...newPlan({ race: { id: species, choices }, abilities: { ...race.base }, alignment }), ally: true, levels, ...(open ? {} : { adopted: born }), ...(models.length ? { models } : {}) };
}

/**
 * Aliados a que o personagem tem direito.
 * @returns {{key:string, kind:string, source:string, rise:number, species:string|null, only:string[]|null, models:string[]}[]}
 *   rise = níveis que o aliado já subiu desde que chegou; species = bicho já escolhido (familiar)
 */
export function alliesOf(plan, lib) {
	const s = planState(plan, lib);
	const out = [];
	const add = (key, kind, effective, o) => out.push({ key, kind, rise: Math.max(0, effective - KINDS[kind].base), effective, species: null, only: null, models: [], ...o });
	const boosts = [];
	const animal = (f) => f?.chosen?.[0]?.id ?? null;
	for (const f of s.features) {
		for (const x of [f, ...(f.chosen ?? [])]) if (x.ally) boosts.push(x.ally);
		if (!f.companion) continue;
		const cls = s.classes[f.classId];
		const by = typeof f.companionLevel === "string" ? s.level + (Number(f.companionLevel.match(/-?\d+$/)?.[0]) || 0) : cls + (f.companionLevel ?? 0);
		const with_ = f.companionWith ? s.classes[f.companionWith] ?? 0 : 0; // níveis de paladino contam mesmo sem a montaria dele
		// "Os níveis se acumulam": a classe nova melhora o aliado que já existe
		const same = f.companionAdds && out.find((x) => x.kind === f.companion);
		if (f.companionAlone && (out.length || s.feats.some((x) => lib.feats.find((y) => y.id === x.id)?.companion))) continue; // quem já tem aliado ganha um talento no lugar
		if (same) { same.effective += typeof f.companionLevel === "string" ? cls : by; same.rise = Math.max(0, same.effective - KINDS[same.kind].base); continue; }
		const times = list(f.at).filter((n) => n <= cls).length;
		for (let i = 1; i <= Math.max(1, times); i++) add(`${f.classId}${i > 1 ? `#${i}` : ""}`, f.companion, by + with_, { source: lib.classes.find((c) => c.id === f.classId)?.name ?? "", only: f.species ?? null, species: f.companion === "familiar" ? animal(s.features.find((x) => x.classId === f.classId && x.id === "familiar-animal")) : null });
	}
	const seen = {};
	for (const f of s.feats) {
		const def = lib.feats.find((x) => x.id === f.id);
		if (def?.ally) boosts.push(def.ally);
		if (!def?.companion) continue;
		const n = (seen[f.id] = (seen[f.id] ?? 0) + 1);
		add(`${f.id}${n > 1 ? `#${n}` : ""}`, def.companion, s.level, { source: def.name, only: def.species ?? null, species: f.choice ?? def.pet ?? null });
	}
	for (const b of boosts) {
		const fits = out.filter((x) => !b.kinds || b.kinds.includes(x.kind));
		for (const x of b.rise ? fits : []) { x.effective += b.rise; x.rise = Math.max(0, x.effective - KINDS[x.kind].base); }
		if (b.models) fits.find((x) => !b.models.every((m) => x.models.includes(m)))?.models.push(...b.models); // o talento muda um animal só
		if (b.species && fits[0]) fits[0].only = list(b.species);
	}
	return out;
}
