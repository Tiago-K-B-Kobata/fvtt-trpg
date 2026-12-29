/**
 * Variações de uma criatura: mais fraca, mais forte e com níveis de classe. Puro, sem Foundry.
 * Sugestão do sistema, não regra dos livros. A régua veio das 226 criaturas deles: por ponto de ND, CA e resistências sobem 1,
 * ataque e dano 2, e os PV seguem hpAt; os chefes dos livros ganham perto de 2 ND a cada 3 níveis.
 */
import { previewSheet } from "./assistente.js";
import { ALIGNMENTS, planItems } from "./ficha-itens.js";
import { withModel } from "./modelos.js";
import { generateNpc } from "./gerador.js";

const LADDER = [["1/4", 0.25], ["1/3", 1 / 3], ["1/2", 0.5], ["1", 1]];
const AB = { for: "str", des: "dex", con: "con", int: "int", sab: "wis", car: "cha" };
const mod = (v) => Math.floor(((v ?? 10) - 10) / 2);
const hpAt = (nd) => 8 + 7 * nd + 1.3 * nd * nd;
/** Um degrau de ND: abaixo de 1, a fração vizinha; acima, um quarto do ND (no mínimo 1). null = não dá para descer mais. */
export function stepCr(c, power) {
	if (!power || !(c.cr > 0)) return power ? null : { cr: c.cr, label: c.crLabel };
	if (c.cr < 1 || (c.cr === 1 && power < 0)) { const at = LADDER.findIndex(([l]) => l === c.crLabel) + power; return LADDER[at] ? { cr: LADDER[at][1], label: LADDER[at][0] } : null; }
	const cr = Math.max(1, Math.min(30, c.cr + power * Math.max(1, Math.round(c.cr / 4)))); return cr === c.cr ? null : { cr, label: String(cr) };
}
const shiftDice = (text, n) => String(text).replace(/^(\d+d\d+)\s*([+-]\s*\d+)?$/, (_all, dice, flat) => { const v = (parseInt(String(flat ?? 0).replace(/\s/g, "")) || 0) + n; return v ? `${dice}${v > 0 ? "+" : "-"}${Math.abs(v)}` : dice; });
/** O texto da habilidade cita o dano e a CD: mudam junto, para ficha e texto não discordarem. */
function shiftSpecial(s, dmg, dc) {
	const damage = (s.damage ?? []).map(([f, t]) => [shiftDice(f, dmg), t]); let text = s.text;
	(s.damage ?? []).forEach(([f], i) => { text = text.replace(f, damage[i][0]); }); const to = s.save?.dc ? Math.max(5, s.save.dc + dc) : 0; if (to) text = text.replace(new RegExp(`CD ${s.save.dc}\\b`, "g"), `CD ${to}`);
	return { ...s, text, ...(s.damage ? { damage } : {}), ...(to ? { save: { ...s.save, dc: to } } : {}) };
}
/** power: −1 mais fraca, +1 mais forte. Devolve a mesma criatura quando não há para onde ir. */
export function scaled(c, power) {
	const to = stepCr(c, power); if (!power || !to) return c;
	const d = Math.max(1, Math.round(Math.abs(to.cr - c.cr))) * power, plus = (v, n) => v + d * n;
	return { ...structuredClone(c), id: `${c.id}~${power > 0 ? "forte" : "fraca"}`, name: `${c.name} ${power > 0 ? "forte" : "frágil"}`, cr: to.cr, crLabel: to.label, level: Math.max(1, plus(c.level, 1)), varied: true,
		hp: Math.max(1, Math[power > 0 ? "max" : "min"](c.hp + power, Math.round((c.hp * hpAt(to.cr)) / hpAt(c.cr)))), ac: plus(c.ac, 1), saves: Object.fromEntries(Object.entries(c.saves).map(([k, v]) => [k, plus(v, 1)])), skills: Object.fromEntries(Object.entries(c.skills).map(([k, v]) => [k, plus(v, 1)])), init: plus(c.init, 1), perception: plus(c.perception, 1),
		attacks: c.attacks.map((a) => ({ ...a, bonus: plus(a.bonus, 2), ...(a.dice ? { flat: (a.flat ?? 0) + d * 2 } : {}) })), specials: c.specials.map((s) => shiftSpecial(s, d * 2, d)), ...(c.spells?.dc ? { spells: { ...c.spells, dc: c.spells.dc + d } } : {}) };
}
/** Classes que cabem numa criatura: as de base. seed muda o sorteio de talentos e magias. */
export function withClass(c, lib, classId, levels, rnd = Math.random) {
	const cls = lib.classes.find((x) => x.id === classId), n = Math.max(1, Math.min(20, Math.trunc(levels) || 1)); if (!cls) return c;
	const race = { id: "criatura", name: c.name, abilities: {}, size: c.size, speed: c.speed.walk ?? 9, senses: {}, traits: [] }, own = { ...lib, races: [race], off: lib.off };
	const abilities = Object.fromEntries(Object.entries(AB).map(([k, id]) => [id, c.abilities[k] ?? 10])), al = Object.entries(ALIGNMENTS).find(([, t]) => t === c.align)?.[0];
	const npc = generateNpc(own, { race: race.id, class: classId, level: n, abilities, ...(al ? { alignment: al } : {}) }, rnd), p = previewSheet(npc.plan, own), s = p.state;
	const half = Math.floor((c.level + n) / 2) - Math.floor(c.level / 2), up = Object.fromEntries(Object.entries(AB).map(([k, id]) => [k, c.abilities[k] == null ? 0 : mod(s.abilities[id]) - mod(c.abilities[k])]));
	const extraSave = (name, id) => p.saves[name] - s.mods[id] - Math.floor(n / 2), extraAc = Math.max(0, p.ac - 10 - Math.floor(n / 2) - s.mods.dex), rise = Math.max(1, Math.round((n * 2) / 3)), cr = Math.min(30, (c.cr < 1 ? 0 : c.cr) + rise);
	const skills = { ...Object.fromEntries(Object.entries(c.skills).map(([k, v]) => [k, v + half])) }, known = Object.keys(skills), KEY = { ath: "str", acr: "dex", fur: "dex", lad: "dex", cav: "dex", init: "dex", prc: "wis", intu: "wis", sur: "wis", cur: "wis", dip: "cha", eng: "cha", inti: "cha", atu: "cha", ani: "cha", obinf: "cha" };
	for (const k of s.skills) if (!known.includes(k) && !["init", "prc"].includes(k)) skills[k] = Math.floor((c.level + n) / 2) + 3 + s.mods[KEY[k] ?? "int"];
	const learned = (k) => (s.skills.includes(k) ? 3 : 0), pm = p.mp.reduce((t, m) => t + m.value, 0);
	return { ...structuredClone(c), id: `${c.id}~${classId}${n}`, name: `${c.name} ${cls.name}`, cr, crLabel: String(cr), level: c.level + n, varied: true, hp: c.hp + n * Math.max(1, cls.hp[1] + (c.abilities.con == null ? 0 : s.mods.con)), ac: c.ac + half + up.des + extraAc,
		abilities: Object.fromEntries(Object.entries(c.abilities).map(([k, v]) => [k, v == null ? v : s.abilities[AB[k]]])), skills, init: c.init + half + up.des + learned("init"), perception: c.perception + half + up.sab + learned("prc"),
		saves: { fortitude: c.saves.fortitude + half + up.con + extraSave("Fortitude", "con"), reflex: c.saves.reflex + half + up.des + extraSave("Reflexos", "dex"), will: c.saves.will + half + up.sab + extraSave("Vontade", "wis") },
		attacks: c.attacks.map((a) => ({ ...a, bonus: a.bonus + p.bab + (a.ranged ? up.des : up.for), ...(a.dice ? { flat: (a.flat ?? 0) + half + (a.ranged ? 0 : up.for) } : {}) })), specials: c.specials.map((x) => shiftSpecial(x, 0, half)),
		...(pm || c.spells ? { spells: { list: [], ...(c.spells ?? {}), pm: (c.spells?.pm ?? 0) + pm, ...(c.spells?.dc ? { dc: c.spells.dc + half } : {}) } } : {}), ...(cls.magic?.key ? { castKey: cls.magic.key } : {}),
		classed: { name: cls.name, levels: n, feats: s.feats.filter((f) => !/^usar-/.test(f.id)).map((f) => lib.feats.find((x) => x.id === f.id)?.name).filter(Boolean), features: s.features.map((f) => f.name).filter(Boolean), spells: [...new Set(s.spells ?? [])], checks: npc.checks },
		extra: planItems(npc.plan, own).filter((i) => i.type !== "race" && !/^Usar (Arm|Escudo)/.test(i.name)) };
}
/** tune: { power, model, energy, class, levels, seed } */
export function tuned(c, lib, tune) {
	let out = scaled(tune.model ? withModel(c, tune.model, tune.energy) : c, tune.power); if (tune.model === "meio-dragao") out.id += `-${tune.energy}`;
	if (tune.class && lib) { let s = (tune.seed * 7919 + 13) & 0x7fffffff; out = withClass(out, lib, tune.class, tune.levels, () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)); out.id += `-${tune.seed}`; }
	return out;
}
