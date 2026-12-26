// Companheiro animal, montaria sagrada e familiar (Básico p. 54, 63 e 68, com a errata).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lib as base, P, F, blank, apply, live, hero, add, lv } from "./helpers/ficha.mjs";
const { prepareLibrary, needOptions, togglePick, openNeeds, suggestAll } = await import("../module/assistente.js");
const A = await import("../module/aliados.js");
const lib = prepareLibrary({ ...base, allies: JSON.parse(fs.readFileSync(new URL("../data/livros/basico-aliados.json", import.meta.url), "utf8")) });

const sheet = (plan) => sheetOf(plan, lib);
const sheetOf = (plan, lib) => { const doc = blank(); const c = F.planChanges(doc, plan, lib); const out = structuredClone(doc); for (const [p, v] of Object.entries(c.actor)) { const k = p.split("."), last = k.pop(); k.reduce((a, x) => (a[x] ??= {}), out)[last] = v; } let n = 0; out.items = c.create.map((d) => ({ ...structuredClone(d), _id: `i${++n}` })); return out; };
/** Números do quadro do livro tirados da ficha calculada de verdade. */
function block(plan) {
	const a = live(sheet(plan));
	const s = a.system;
	const w = a.items.find((i) => i.type === "weapon");
	w.getAttackToHit?.();
	return { hp: s.attributes.hp.max, ac: s.attributes.ac.value, saves: ["fortitude", "reflex", "will"].map((k) => s.saves[k].save), prc: s.skills.prc.total, bab: s.attributes.bab.total, size: s.traits.size, walk: s.attributes.movement.walk + (a.bookEffects.sum(["speed.walk"]).total), weapon: w.name, dice: w.system.damage.parts[0][0], actor: a, item: w };
}
const pick = (b, ...k) => Object.fromEntries(k.map((x) => [x, b[x]]));

test("companheiro animal de 1º nível: o quadro do livro com a errata (PV 7, CA 14, Fort +4, Ref +4, Von +1, Percepção +5)", () => {
	const b = block(A.allyPlan(lib, "companheiro-animal", 1));
	assert.deepEqual(pick(b, "hp", "ac", "saves", "prc", "bab", "size", "walk", "weapon", "dice"), { hp: 7, ac: 14, saves: [4, 4, 1], prc: 5, bab: 0, size: "med", walk: 9, weapon: "Mordida", dice: "1d6" });
});
test("cavalo de guerra e cão de guarda chegam com os números do livro", () => {
	assert.deepEqual(pick(block(A.allyPlan(lib, "cavalo-de-guerra", 4)), "hp", "ac", "saves", "prc", "bab", "size", "weapon", "dice"), { hp: 28, ac: 14, saves: [7, 5, 3], prc: 8, bab: 3, size: "lg", weapon: "Cascos", dice: "1d8" });
	assert.deepEqual(pick(block(A.allyPlan(lib, "cao-de-guarda", 3)), "hp", "ac", "saves", "prc", "bab", "size", "weapon", "dice"), { hp: 21, ac: 15, saves: [5, 5, 2], prc: 7, bab: 2, size: "med", weapon: "Mordida", dice: "1d6" });
	assert.equal(A.allyPlan(lib, "cavalo-de-guerra", 1).levels.length, 4, "nunca nasce menor que o do livro");
});
test("familiar: CA 14, Fort +2, Ref +4, Von +1, Percepção +5; cada bicho muda uma coisa", () => {
	const b = block(A.allyPlan(lib, "familiar", 1, { choices: { especie: "coruja" } }));
	assert.deepEqual(pick(b, "ac", "saves", "prc", "size"), { ac: 14, saves: [2, 4, 1], prc: 5, size: "tiny" });
	assert.equal(b.actor.bookEffects.sum(["speed.fly"]).total, 12);
	assert.equal(block(A.allyPlan(lib, "familiar", 1, { choices: { especie: "gato" } })).actor.bookEffects.sum(["speed.fly"]).total, 0);
});
test("animal não aparece nas listas de raça e classe do jogador, mas o motor acha", () => {
	assert.ok(lib.races.filter((r) => !r.ally).length === base.races.length && lib.classes.filter((c) => !c.ally).length === base.classes.length);
	assert.ok(lib.classes.find((c) => c.id === "companheiro-animal").ally);
});
test("o que cada personagem tem direito, e em que nível o aliado está", () => {
	const druid = add(hero(), lv("druida", { picks: { "vinculo-natural": ["animal"] } }));
	const up = (p, c, n) => add(p, ...Array.from({ length: n }, () => lv(c)));
	const of = (p) => A.alliesOf(p, lib).map((x) => [x.key, x.kind, x.rise]);
	assert.deepEqual(of(druid), [["druida", "animal", 0]]);
	assert.deepEqual(of(up(druid, "druida", 6)), [["druida", "animal", 6]]);
	assert.deepEqual(of(up(druid, "guerreiro", 3)), [["druida", "animal", 0]], "nível de outra classe não sobe o animal");
	assert.deepEqual(of(add(hero(), lv("druida", { picks: { "vinculo-natural": ["natureza"] } }))), []);
	const ranger = up(add(hero(), lv("ranger"), lv("ranger"), lv("ranger"), lv("ranger", { picks: { "vinculo-selvagem": ["animal"] } })), "ranger", 2);
	assert.deepEqual(of(ranger), [["ranger", "animal", 2]], "ranger 6 = druida 3 (três níveis abaixo)");
	const pal = add(hero(), ...[1, 2, 3, 4].map(() => lv("paladino")), lv("paladino", { picks: { "vinculo-divino": ["montaria"] } }), lv("paladino"));
	assert.deepEqual(of(pal), [["paladino", "montaria", 1]]);
	assert.equal(A.levelFor(lib, "cavalo-de-guerra", 1), 5); assert.equal(A.levelFor(lib, "cao-de-guarda", 1), 4);
	const mage = add(hero(), lv("mago", { picks: { "vinculo-arcano": ["familiar"], "familiar-animal": ["coruja"] } }), lv("mago"));
	assert.deepEqual(A.alliesOf(mage, lib).map((x) => [x.key, x.kind, x.species, A.levelFor(lib, "familiar", x.rise)]), [["mago", "familiar", "coruja", 1]]);
	const sorc = add(hero(), lv("feiticeiro", { feats: [{ id: "familiar", choice: "rato" }] }));
	assert.deepEqual(A.alliesOf(sorc, lib).map((x) => [x.key, x.kind, x.species]), [["familiar", "familiar", "rato"]]);
	assert.ok(P.planState(sorc, lib).feats.some((f) => f.id === "fortitude-maior"), "o benefício do rato vem junto com o talento");
});
test("sobe pelo assistente: talento nos ímpares, habilidade nos pares, poder no 1º, 5º, 10º, 15º e 20º", () => {
	const kinds = (n) => P.levelNeeds(A.allyPlan(lib, "companheiro-animal", n), lib, n - 1).filter((x) => x.missing).map((x) => x.key);
	assert.deepEqual([1, 2, 3, 4, 5, 10].map(kinds), [["class:habilidades"], ["ability"], ["feats"], ["ability"], ["feats", "class:habilidades"], ["ability", "class:habilidades"]]);
	const horse = (n) => P.levelNeeds(A.allyPlan(lib, "cavalo-de-guerra", n), lib, n - 1).map((x) => x.key);
	assert.deepEqual([4, 5, 6].map(horse), [[], ["feats"], ["ability"]]);
});
test("poderes: nunca repete o mesmo nome; aprimorados no 10º, maiores no 15º; tamanho novo troca o antigo; sem elemental", () => {
	const opts = (plan, i) => Object.fromEntries(needOptions(plan, lib, i, P.levelNeeds(plan, lib, i).find((n) => n.key === "class:habilidades")).map((o) => [o.id, o.blocked]));
	let p = A.allyPlan(lib, "companheiro-animal", 10);
	p = togglePick(p, lib, 0, "class:habilidades", "agilidade");
	p = togglePick(p, lib, 4, "class:habilidades", "tamanho-grande");
	const o5 = opts(A.allyPlan(lib, "companheiro-animal", 5), 4);
	assert.match(o5["voar-2"], /nível 10/); assert.equal(o5.nadar, "");
	const o10 = opts(p, 9);
	assert.match(o10.agilidade, /já tem/); assert.match(o10["agilidade-2"], /já tem/i, "p. 54: não pode escolher a mesma habilidade duas vezes");
	assert.equal(o10["voar-2"], ""); assert.match(o10["voar-3"], /nível 15/); assert.equal(o10["tamanho-enorme-2"], "");
	assert.ok(!Object.keys(o10).some((k) => k.startsWith("elemental")));
	const str = (q) => { const a = live(sheet(q)); return [a.system.abilities.str.mod, a.system.attributes.sizeMods.attack]; };
	assert.deepEqual(str(p), [4, -1], "For 15 + 4 = 19, Grande");
	p = togglePick(p, lib, 9, "class:habilidades", "tamanho-enorme-2");
	assert.deepEqual(str(p), [6, -2], "Enorme troca o Grande: For 15 + 8 = 23");
});
test("garras e presas viram ataques na ficha do animal, no tamanho dele", () => {
	let p = togglePick(A.allyPlan(lib, "companheiro-animal", 1), lib, 0, "class:habilidades", "garras-presas");
	const weapons = sheet(p).items.filter((i) => i.type === "weapon").map((i) => [i.name, i.system.damage.parts[0]]);
	assert.deepEqual(weapons, [["Mordida", ["1d6", "piercing"]], ["Garra", ["1d4", "slashing"]]], "a mordida já existe: só entram as garras");
});
test("sugerir completa até o 20º sem travar e desfazer para no nível do livro", () => {
	const full = suggestAll(A.allyPlan(lib, "companheiro-animal", 20), lib);
	assert.deepEqual(openNeeds(full, lib), []);
	const dog = suggestAll(A.allyPlan(lib, "cao-de-guarda", 5), lib);
	let back = P.withoutLastLevel(P.withoutLastLevel(dog));
	assert.throws(() => P.withoutLastLevel(back), /livro|feito à mão/);
	assert.equal(live(sheet(back)).system.attributes.hp.max, 21);
});
/** Ataque e dano prontos da arma natural, como a ficha mostra. */
const hit = (b) => {
	const { parts, rollData } = b.item.getAttackToHit();
	const get = (p) => p.slice(1).split(".").reduce((o, k) => o?.[k], rollData);
	const x = b.item.weaponAutoDamageExtras();
	const plus = x.halfLevel + x.str;
	return [parts.reduce((s, p) => s + (Number(String(p).startsWith("@") ? get(p) : p) || 0), 0), `${b.dice}${plus < 0 ? plus : `+${plus}`}`];
};
test("ataques do livro: mordida +2 (1d6+2), cascos +6 (1d8+6), mordida do cão +5 (1d6+3), familiar +4 (1)", () => {
	const of = (...a) => hit(block(A.allyPlan(lib, ...a)));
	assert.deepEqual([of("companheiro-animal", 1), of("cavalo-de-guerra", 4), of("cao-de-guarda", 3), of("familiar", 1)].map(([a, d]) => `${a} ${d}`.replace(/\s/g, "")), ["21d6+2", "61d8+6", "51d6+3", "41-3"]);
});
test("Companheiro Dracônico: meio-dragão com tudo do modelo, e volta ao normal sem sobras", () => {
	const plain = A.allyPlan(lib, "companheiro-animal", 5);
	const plan = { ...plain, models: ["meio-dragao"], race: { ...plain.race, choices: { "dragao-sopro": "fire" } } };
	const b = block(plan), a = b.actor, s = a.system;
	assert.deepEqual(["str", "con", "int", "cha"].map((k) => s.abilities[k].value), [23, 21, 4, 8]);
	assert.deepEqual([b.ac, b.hp, s.attributes.senses.darkvision, s.attributes.movement.fly], [20, 50, 18, 18], "CA 16 + 4; PV 5 × (4 + 5) + Vitalidade 5; voa o dobro de 9m");
	assert.deepEqual([a.flags.trpg.creatureType, a.bookEffects.active(["imm.fire"]).length, a.bookEffects.active(["imm.sono"]).length], ["monstro", 1, 1]);
	const doc = sheet(plan);
	assert.deepEqual(doc.items.filter((i) => i.type === "weapon").map((i) => i.name), ["Mordida", "Garra"], "não duplica a mordida");
	const breath = doc.items.find((i) => i.name.startsWith("Sopro"));
	assert.deepEqual([breath.name, breath.system.damage.parts[0][1], breath.system.save.ability, breath.system.save.scaling, breath.system.uses.max, breath.system.source], ["Sopro: Fogo", "fire", "reflex", "con", "max(1, @con)", "Reinos de Moreania 126"]);
	const back = F.planChanges(doc, plain, lib);
	assert.equal(back.actor["system.abilities.str.value"], 15); assert.equal(back.actor["flags.trpg.creatureType"], "animal");
	assert.equal(back.delete.length, 5, "4 traços e a garra saem");
});
test("Animal Aberrante: RD e resistências crescem com o nível do animal", () => {
	const at = (n) => { const p = { ...A.allyPlan(lib, "cavalo-de-guerra", n), models: ["criatura-da-tormenta"] }; const a = block(p).actor; return [a.getDamageReduction(), /fogo (\d+)/i.exec(a.getEnergyResistance())?.[1], a.system.skills.prc.total]; };
	assert.deepEqual(at(4), ["10/mágica", "10", 12]);
	assert.deepEqual(at(10).slice(0, 2), ["15/mágica", "15"]);
	assert.equal(block({ ...A.allyPlan(lib, "cao-de-guarda", 3), models: ["criatura-da-tormenta"] }).actor.getDamageReduction(), "5/mágica");
});
test("dois modelos juntos somam (dragão da Tormenta) e a visão no escuro não diminui", () => {
	const p = { ...A.allyPlan(lib, "companheiro-animal", 1), models: ["meio-dragao", "criatura-da-tormenta"] };
	const b = block(p);
	assert.equal(b.ac, 14 + 4 + 2); assert.equal(b.actor.system.attributes.senses.darkvision, 18);
});
test("talentos e prestígio que mexem no aliado: +2 níveis que acumulam, modelo, outra classe que soma, só cão, vários animais", () => {
	const feats = [...lib.feats, { id: "aprimorado", name: "Companheiro Aprimorado", type: "combate", repeat: "stack", ally: { kinds: ["animal", "montaria"], rise: 2 } }, { id: "draconico", name: "Companheiro Dracônico", type: "concedido", ally: { models: ["meio-dragao"] } }];
	const prest = (id, o) => ({ id, name: id, prestige: true, hp: [4, 4], bab: "med", skills: { count: 0, list: [] }, feats: [], features: [{ id: `${id}-f`, name: "Montaria", at: 1, summary: "", ...o }] });
	const l2 = { ...lib, feats, classes: [...lib.classes, prest("ginete", { companion: "montaria", companionLevel: "character" }), prest("cavaleiro", { companion: "montaria", companionAdds: true }), prest("campeao", { companion: "montaria", companionLevel: "character", species: ["cao-de-guarda"] }), prest("feras", { companion: "animal", at: [1, 3] })] };
	const of = (p) => A.alliesOf(p, l2).map((x) => [x.key, x.rise, x.models.join(), x.only?.join() ?? ""]);
	const druid = add(hero(), lv("druida", { picks: { "vinculo-natural": ["animal"] }, feats: [{ id: "aprimorado" }] }), lv("druida"), lv("druida", { feats: [{ id: "aprimorado" }] }), lv("druida"), lv("druida", { feats: [{ id: "draconico" }] }));
	assert.deepEqual(of(druid), [["druida", 8, "meio-dragao", ""]], "druida 5 com +4: companheiro de 9º");
	const pal = add(hero(), ...[1, 2, 3, 4].map(() => lv("paladino")), lv("paladino", { picks: { "vinculo-divino": ["montaria"] } }));
	assert.deepEqual(of(add(pal, lv("cavaleiro"), lv("cavaleiro"))), [["paladino", 2, "", ""]]);
	assert.deepEqual(of(add(hero(), ...[1, 2, 3, 4, 5, 6].map(() => lv("guerreiro")), lv("ginete"))), [["ginete", 2, "", ""]]);
	assert.deepEqual(of(add(hero(), lv("guerreiro"), lv("campeao"))), [["campeao", 0, "", "cao-de-guarda"]]);
	assert.deepEqual(of(add(hero(), lv("feras"), lv("feras"), lv("feras"))).map((x) => x[0]), ["feras", "feras#2"]);
	const both = add(druid, lv("mago", { picks: { "vinculo-arcano": ["familiar"], "familiar-animal": ["corvo"] } }));
	assert.deepEqual(of(both).map((x) => x[2]), ["meio-dragao", ""], "um talento muda um animal só");
});

/* ---- Aliados dos outros livros ---- */
const read2 = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const more = ["compilado-talentos", "classes-prestigio", "classes-novas"].map(read2);
const big = prepareLibrary({ ...base, allies: read2("basico-aliados"), more });
const block2 = (plan) => { const a = live(sheetOf(plan, big)); const s = a.system, w = a.items.find((i) => i.type === "weapon"); return { hp: s.attributes.hp.max, ac: s.attributes.ac.value, saves: ["fortitude", "reflex", "will"].map((k) => s.saves[k].save), bab: s.attributes.bab.total, size: s.traits.size, dice: w.system.damage.parts[0][0].slice(0, 3) }; };
test("pesadelo, rinoceronte, grifo e enxame: números iguais aos do livro", () => {
	assert.deepEqual(block2(A.allyPlan(big, "pesadelo", 8)), { hp: 56, ac: 23, saves: [9, 8, 8], bab: 6, size: "lg", dice: "1d8" });
	const r = block2(A.allyPlan(big, "rinoceronte-lanudo", 10)); assert.deepEqual(r, { hp: 120, ac: 20, saves: [16, 7, 7], bab: 7, size: "lg", dice: "2d6" });
	assert.deepEqual(block2(A.allyPlan(big, "grifo", 3)), { hp: 24, ac: 17, saves: [5, 7, 2], bab: 3, size: "med", dice: "1d6" });
	assert.deepEqual(block2(A.allyPlan(big, "enxame", 1)), { hp: 7, ac: 14, saves: [4, 6, 1], bab: 0, size: "med", dice: "1d6" });
});
test("quem recebe: vaga aberta, bicho certo e nível certo", () => {
	const many = (n, id) => Array.from({ length: n }, () => lv(id)); const got = (...l) => A.alliesOf(add(hero(), ...l.flat()), big);
	assert.deepEqual(got(many(6, "guerreiro"), many(5, "algoz")).map((x) => [x.kind, x.only?.[0], x.rise]), [["montaria", "pesadelo", 0]]);
	assert.equal(got(many(5, "paladino"), many(2, "cavaleiro-da-luz"))[0].effective, 7, "níveis se acumulam");
	assert.equal(got(many(6, "guerreiro"), many(2, "pequeno-campeao"))[0].effective, 8, "nível de personagem");
	assert.deepEqual(A.speciesOf(big, "animal", null, 1).map((r) => r.id), ["companheiro-animal"]); assert.ok(A.speciesOf(big, "animal", null, 13).some((r) => r.id === "rinoceronte-lanudo"));
	assert.equal(A.levelFor(big, "rinoceronte-lanudo", 12), 10); assert.equal(A.levelFor(big, "rinoceronte-lanudo", 14), 12);
	assert.deepEqual([1, 5, 6, 8].map((n) => A.levelFor(big, "grifo", n - 1)), [3, 3, 4, 5]);
	const f = A.alliesOf(add(hero(), { ...lv("guerreiro"), feats: [{ id: "falcoeiro" }] }), big); assert.deepEqual(f.map((x) => [x.kind, x.species]), [["familiar", "falcao"]]);
});
test("familiar de livro desligado leva a marca do livro, e a lista de chamar aliado filtra por ela", () => {
	const kinds = big.races.find((r) => r.id === "familiar").traits.find((t) => t.id === "especie").options;
	const from = read2("classes-novas"), extra = kinds.filter((k) => k.book);
	assert.ok(extra.length > 0 && extra.every((k) => k.book === from.book)); assert.ok(kinds.filter((k) => !k.book).length > 0, "os do Básico ficam sempre");
	assert.match(fs.readFileSync(new URL("../module/aliados-mesa.js", import.meta.url), "utf8"), /"especie"\)\.options\.filter\(\(o\) => !lib\.off\?\.has\(o\.book\)\)/);
});
