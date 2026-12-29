// Variações de criatura: mais fraca, mais forte e com níveis de classe. A ficha calculada bate com os números anunciados.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Actor5e, deepMerge, systemFor, template } from "./helpers/fake-foundry.mjs";
import { lib as base, live } from "./helpers/ficha.mjs";
import { prepareLibrary } from "../module/assistente.js";
import { MODELS, modelsFor, npcModels, withModel } from "../module/modelos.js";
import { pools } from "../module/gerador.js";
import { scaled, stepCr, tuned, withClass } from "../module/variacoes.js";
const C = await import("../module/criaturas.js");
const R = await import("../module/roll20.js");
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const read = (f) => json(`livros/${f}.json`), lib = prepareLibrary({ ...base, treasure: read("basico-tesouro"), gear: read("basico-itens"), hazards: read("basico-perigos"), forge: json("forja.json"), more: ["compilado-talentos", "classes-prestigio", "classes-novas", "racas-outros"].map(read) });
const creatures = [...read("basico-criaturas").creatures, ...read("bestiario-2").creatures].filter((c) => !c.hidden), by = (id) => creatures.find((c) => c.id === id);
Object.getPrototypeOf(Actor5e.prototype).prepareData = () => {};
const draft = (d) => { const a = live({ type: "npc", effects: d.effects, system: deepMerge(systemFor("npc", template.Actor), structuredClone(d.system)), flags: structuredClone(d.flags), items: d.items.map((i, n) => ({ ...structuredClone(i), flags: { trpg: structuredClone(i.flags?.trpg ?? {}) }, system: deepMerge(systemFor(i.type, template.Item), structuredClone(i.system)), _id: `r${n}` })) }); a.type = "npc"; a.statuses = new Set((d.effects ?? []).flatMap((e) => e.statuses)); a.prepareData(); return a; };
function differs(list) {
	const wrong = [];
	for (const c of list) {
		const a = draft(C.creatureData(c, lib, { draft }));
		const y = a.system;
		const eq = (what, got, want) => { if (got !== want) wrong.push(`${c.name}: ${what} ${got}, livro ${want}`); };
		eq("CA", y.attributes.ac.value, c.ac); eq("PV", y.attributes.hp.max, c.hp); eq("Iniciativa", y.skills.init.total, c.init); eq("Percepção", y.skills.prc.total, c.perception);
		for (const [k, v] of Object.entries(c.saves)) eq(k, y.saves[k].save, v);
		for (const [k, v] of Object.entries(c.skills)) eq(k, y.skills[k].total, v);
		c.attacks.forEach((x, i) => { eq(`${x.name} ataque`, R.attackOf(a.items[i]), x.bonus); if (x.dice) { eq(`${x.name} dano`, R.damageOf(a.items[i]), x.flat); eq(`${x.name} dado`, a.items[i].system.damage.parts[0][0].startsWith(x.dice), true); } });
	}
	return wrong;
}
const dice = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
test("forte e frágil: as fichas das 226 criaturas batem com os números anunciados", () => {
	assert.deepEqual(differs(creatures.flatMap((c) => [scaled(c, 1), scaled(c, -1)]).filter((c) => c.varied)).slice(0, 12), []);
});
test("forte é mesmo mais forte, frágil mais fraca, e o ND anda junto", () => {
	const bad = []; for (const c of creatures) for (const p of [1, -1]) { const v = scaled(c, p); if (!v.varied) { if (stepCr(c, p)) bad.push(`${c.name}: não mudou`); continue; } const more = (a, b) => (p > 0 ? a > b : a < b || (a === b && b <= 1)); if (!more(v.cr, c.cr) || !more(v.hp, c.hp) || !more(v.ac, c.ac) || c.attacks.some((a, i) => !more(v.attacks[i].bonus, a.bonus)) || v.level < 1 || v.hp < 1) bad.push(`${c.name} ${p}`); }
	assert.deepEqual(bad, []); assert.deepEqual([scaled(by("ogro"), 1).crLabel, scaled(by("goblin"), 1).crLabel, scaled(by("goblin"), -1).crLabel, scaled(by("ogro"), 0)], ["3", "1/2", "1/4", by("ogro")]);
});
test("o texto da habilidade acompanha o dano e a CD", () => {
	const bad = []; for (const c of creatures) { const v = scaled(c, 1); if (!v.varied) continue; v.specials.forEach((s, i) => { const o = c.specials[i]; if (o.save?.dc && o.text.includes(`CD ${o.save.dc}`) && !s.text.includes(`CD ${s.save.dc}`)) bad.push(`${c.name}: CD`); (o.damage ?? []).forEach(([f], n) => { if (o.text.includes(f) && !s.text.includes(s.damage[n][0])) bad.push(`${c.name}: ${f}`); if (/--|\+-|NaN/.test(s.damage[n][0])) bad.push(`${c.name}: ${s.damage[n][0]}`); }); }); }
	assert.deepEqual(bad, []); assert.equal(JSON.stringify(creatures).includes("~forte"), false, "o livro não é alterado");
});
test("níveis de classe: cada classe em um ogro e classes comuns em criaturas variadas; ficha igual ao anunciado", () => {
	const list = pools(lib).classes.map((k, i) => withClass(by("ogro"), lib, k.id, 1 + (i % 6), dice(i + 3)));
	for (const [i, c] of creatures.filter((_c, n) => n % 9 === 0).entries()) list.push(withClass(c, lib, ["guerreiro", "mago", "clerigo", "barbaro", "ladino"][i % 5], 3, dice(i + 90)));
	assert.deepEqual(differs(list).slice(0, 14), []); const o = withClass(by("ogro"), lib, "barbaro", 3, dice(4)); assert.deepEqual([o.level, o.cr, o.name], [7, 4, "Ogro Bárbaro"]); assert.ok(o.hp > by("ogro").hp + 15 && o.attacks[0].bonus >= 12);
	const fury = draft(C.creatureData(o, lib, { draft })).items.find((i) => /^Fúria/.test(i.name)); assert.ok(fury?.flags.trpg.toggle, "a Fúria vem com o botão de ligar");
});
test("mago monstro: magias e PM na ficha; mesmo sorteio repete, outro sorteio muda", () => {
	const m = tuned(by("ogro"), lib, { power: 1, class: "mago", levels: 5, seed: 1 }), data = C.creatureData(m, lib, { draft }); assert.ok(data.items.filter((i) => i.type === "spell").length >= 5 && m.spells.pm > 0 && data.flags.trpg.npc); assert.equal(data.system.attributes.spellcasting, "int");
	assert.deepEqual(m, tuned(by("ogro"), lib, { power: 1, class: "mago", levels: 5, seed: 1 })); assert.notDeepEqual(m.classed.spells, tuned(by("ogro"), lib, { power: 1, class: "mago", levels: 5, seed: 2 }).classed.spells);
});
const named = (n) => creatures.find((c) => c.name === n), line = (c) => [c.level, c.ac, c.hp, c.saves.fortitude, c.saves.reflex, c.saves.will, c.abilities.for, c.abilities.con];
test("modelos: iguais aos exemplos impressos em Reinos de Moreania", () => {
	const troll = withModel(named("Troll"), "aberrante"), ghoul = withModel(named("Carniçal"), "abissal"), bug = withModel(named("Bugbear"), "meio-golem");
	assert.deepEqual(line(troll), [6, 19, 72, 11, 7, 2, 23, 23]); const arm = troll.attacks.find((a) => a.name === "Tentáculo"); assert.deepEqual([arm.dice, arm.bonus, arm.flat], ["1d8", 12, 9]); assert.equal(troll.rd, "5");
	assert.deepEqual([...line(ghoul), ghoul.crLabel, ghoul.rd], [2, 14, 12, 1, 3, 5, 13, null, "2", "5/mágica"]); assert.deepEqual([bug.hp, bug.saves, bug.abilities.for, bug.abilities.con, bug.crLabel, bug.attacks[0].flat], [18, { fortitude: 7, reflex: 5, will: 0 }, 23, 16, "3", 7]);
});
test("cada modelo em cada tipo que aceita: ficha igual ao anunciado, sem texto quebrado", () => {
	const list = []; for (const [i, c] of creatures.entries()) { const fit = modelsFor(c.type); if (fit.length) for (const k of [i, i + 5]) list.push(withModel(c, fit[k % fit.length].id, ["fire", "cold", "acid"][i % 3])); }
	assert.ok(new Set(list.map((c) => c.model.name)).size === MODELS.length); assert.deepEqual(differs(list).slice(0, 12), []); assert.deepEqual(list.filter((c) => /undefined|NaN/.test(JSON.stringify([c.name, c.rd, c.re, c.immune, c.specials, c.attacks, c.crLabel].filter((x) => x !== undefined)))).map((c) => c.id), []);
});
test("vampiro monstro resiste de verdade: RD, frio, cura acelerada e tipo morto-vivo", async () => {
	const D = await import("../module/defesas.js"), v = withModel(by("ogro"), "vampiro"), a = draft(C.creatureData(v, lib, { draft })), p = D.defenseProfile(a); assert.equal(v.type, "mortoVivo"); assert.equal(v.align, "Caótico e Maligno"); assert.equal(D.conditionImmune(a, "paralisado"), true);
	const { parseRE } = await import("../module/combat-rules.js"); assert.deepEqual(parseRE(a.flags.trpg.re), { lightning: 10, cold: 10 }); assert.equal(p.undead, true); assert.equal(a.flags.trpg.fastHeal, 5); assert.equal(a.flags.trpg.rd, "10/adamante mágica");
	const both = tuned(by("ogro"), lib, { power: 0, model: "vampiro", class: "mago", levels: 3, seed: 1 }); assert.deepEqual(differs([both]), []); assert.match(both.name, /vampiro Mago/);
});
test("revelar pela ficha mostra os mesmos números do livro, sem os ajustes internos do sistema", async () => {
	const K = await import("../module/conhecimento.js"), wrong = [];
	for (const c of creatures.filter((_c, i) => i % 4 === 0)) { const d = C.creatureData(c, lib, { draft }), a = draft(d); a.name = c.name; a.type = "npc"; a.id = "x"; const f = K.creatureFromActor(a, R.attackOf, R.damageOf), mine = Object.fromEntries(K.factsOf(f).map((x) => [x.id, x.text])), book = Object.fromEntries(K.factsOf(c).map((x) => [x.id, x.text]));
		for (const k of ["ac", "hp", "saves"]) if (mine[k] !== book[k]) wrong.push(`${c.name} ${k}: ${mine[k]} x ${book[k]}`); if (K.keyOf(f) !== K.keyOf(c)) wrong.push(`${c.name}: chave ${K.keyOf(f)}`); if (/undefined|NaN|Ajuste da CA|para dar a CA/.test(JSON.stringify(mine))) wrong.push(`${c.name}: texto`); if (c.cr > 0 && mine.kind !== book.kind) wrong.push(`${c.name}: ${mine.kind} x ${book.kind}`); }
	assert.deepEqual(wrong.slice(0, 12), []);
});
