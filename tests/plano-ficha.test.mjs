// Plano da ficha: criar em qualquer nível, subir, multiclasse, nível em branco e desfazer (motor dos assistentes).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../data/livros/basico-${p}.json`, import.meta.url), "utf8"));
const lib = { ...json("racas"), ...json("classes"), ...json("talentos") };
const P = await import("../module/plano-ficha.js");
const ELITE = { str: 17, dex: 13, con: 15, int: 12, wis: 10, cha: 8 };
const hero = (o = {}) => P.newPlan({ race: { id: "humano", picks: ["str", "con"] }, abilities: ELITE, alignment: "lg", ...o });
const lv = (cls, o = {}) => ({ class: cls, ...o });
const add = (plan, ...levels) => levels.reduce((p, l) => P.withLevel(p, l), plan);

test("humano guerreiro de 1º nível: atributos com raça, PV, BBA e o que falta escolher", () => {
	const p = add(hero(), lv("guerreiro"));
	const s = P.planState(p, lib);
	assert.deepEqual([s.level, s.abilities.str, s.abilities.con, s.hp, s.bab], [1, 19, 17, 20 + 3, 1]);
	const need = Object.fromEntries(P.levelNeeds(p, lib, 0).map((n) => [n.key, n.missing]));
	assert.deepEqual(need, { feats: 1, "race-feats": 2, skills: 2 + 1, "race-skills": 2, "class:tecnica-luta": 1 });
	assert.ok(s.feats.some((f) => f.id === "fortitude-maior" && f.origin === "Guerreiro"), "talentos adicionais da classe entram sozinhos");
});

test("PV: mudar Constituição vale para todos os níveis, e nível nunca dá menos de 1 PV", () => {
	const p = add(hero(), lv("guerreiro"), lv("guerreiro"), lv("guerreiro"));
	assert.equal(P.planState(p, lib).hp, 23 + 8 + 8);
	const up = add(hero(), lv("guerreiro"), lv("guerreiro", { ability: "con" }), lv("guerreiro")); // Con 18
	assert.equal(P.planState(up, lib).hp, 24 + 9 + 9);
	const frail = add(P.newPlan({ race: { id: "elfo" }, abilities: { ...ELITE, con: 3 }, alignment: "tn" }), lv("mago"), lv("mago"));
	assert.equal(P.planState(frail, lib).hp, Math.max(1, 8 - 5) + 1);
});

test("multiclasse: PV inicial só na primeira classe, BBA somado, PM separados, 1 perícia ou talento da classe nova", () => {
	const p = add(hero({ abilities: { ...ELITE, int: 16, wis: 14 } }), lv("mago"), lv("mago"), lv("guerreiro"), lv("clerigo"));
	const s = P.planState(p, lib);
	assert.deepEqual(s.classes, { mago: 2, guerreiro: 1, clerigo: 1 });
	assert.equal(s.hp, 8 + 3 + (2 + 3) + (5 + 3) + (4 + 3));
	assert.equal(s.bab, 1 + 1 + 0);
	assert.deepEqual(s.mp, { mago: 1 + 3 + 3, clerigo: 1 + 2 });
	const need = P.levelNeeds(p, lib, 2);
	assert.equal(need.find((n) => n.key === "multiclass").missing, 1);
	assert.equal(need.some((n) => n.key === "skills"), false);
	assert.equal(s.feats.some((f) => f.id === "usar-armaduras-pesadas"), false, "classe nova não dá todos os talentos adicionais");
	assert.equal(P.levelNeeds(add(p, lv("guerreiro")), lib, 4).some((n) => n.key === "multiclass"), false);
});

test("talento no ímpar, atributo no par, contados pelo nível de personagem", () => {
	const p = add(hero(), ...Array.from({ length: 6 }, (_, i) => lv(i % 2 ? "ladino" : "guerreiro")));
	const has = (i, k) => P.levelNeeds(p, lib, i).some((n) => n.key === k);
	assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => has(i, "feats")), [true, false, true, false, true, false]);
	assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => has(i, "ability")), [false, true, false, true, false, true]);
});

test("nível em branco (ND +1): conta no nível, mas não dá PV, PM, BBA nem habilidade", () => {
	const p = add(hero(), lv("guerreiro"), lv(null), lv("guerreiro"));
	const s = P.planState(p, lib);
	assert.deepEqual([s.level, s.classes, s.bab, s.hp], [3, { guerreiro: 2 }, 2, 23 + 8]);
	assert.deepEqual(P.levelNeeds(p, lib, 1).map((n) => n.key), ["ability"]);
	assert.ok(P.levelNeeds(p, lib, 2).some((n) => n.key === "feats"), "3º nível de personagem dá talento");
	const first = P.planState(add(hero(), lv(null), lv("guerreiro")), lib);
	assert.equal(first.hp, 23, "o PV inicial fica para o primeiro nível de classe");
});

test("Vitalidade e Poder Mágico entram no total e crescem com o nível", () => {
	const p = add(hero(), lv("mago", { feats: [{ id: "vitalidade" }] }), lv("mago"), lv("mago", { feats: [{ id: "poder-magico" }] }), lv("mago"), lv("mago", { feats: [{ id: "poder-magico" }] }));
	const s = P.planState(p, lib);
	assert.equal(s.hp, 11 + 4 * 5 + 5);
	assert.equal(s.mp.mago, 1 + 1 + 4 * 3 + 1 + 2);
});

test("aviso de pré-requisito usa a ficha daquele nível", () => {
	const p = add(hero({ abilities: { ...ELITE, str: 10, con: 10 } }), lv("guerreiro"));
	assert.deepEqual(P.featWarnings(p, lib, 0, { id: "trespassar" }), ["Força 13 (você tem 12)", "Ataque Poderoso"]);
	const q = add(hero(), lv("guerreiro", { feats: [{ id: "ataque-poderoso" }] }), lv("guerreiro"));
	assert.deepEqual(P.featWarnings(q, lib, 1, { id: "trespassar" }), []);
});

test("subir mostra o que muda, e desfazer volta exatamente ao que era", () => {
	const before = add(hero(), lv("barbaro"), lv("barbaro"), lv("barbaro", { feats: [{ id: "esquiva" }] }));
	const after = add(before, lv("barbaro", { ability: "str" }));
	const d = P.diffStates(P.planState(before, lib), P.planState(after, lib));
	assert.deepEqual([d.level, d.hp, d.bab, d.abilities], [1, 9, 1, { str: 1 }]);
	assert.deepEqual(d.improved.map((f) => f.id), ["furia"]);
	const undone = P.withoutLastLevel(after);
	assert.deepEqual(undone, before);
	assert.deepEqual(P.planState(undone, lib), P.planState(before, lib));
	const back = P.diffStates(P.planState(after, lib), P.planState(undone, lib));
	assert.deepEqual([back.level, back.hp, back.abilities], [-1, -9, { str: -1 }]);
	assert.throws(() => P.withoutLastLevel(hero()), /nenhum nível/i);
});

test("não passa do 20º nível, e classe desconhecida dá erro claro", () => {
	const p = add(hero(), ...Array(20).fill(lv("guerreiro")));
	assert.throws(() => P.withLevel(p, lv("guerreiro")), /20/);
	assert.throws(() => P.planState(add(hero(), lv("inventor")), lib), /inventor/);
});

test("FLUXO: cada raça × cada classe, do 1º ao 20º, preenchendo tudo; depois desfaz até o começo", () => {
	for (const race of lib.races) for (const cls of lib.classes) {
		const free = Object.keys(ELITE).filter((k) => !race.abilityChoice?.except?.includes(k));
		let p = P.newPlan({ race: { id: race.id, picks: free.slice(0, race.abilityChoice?.count ?? 0), choices: Object.fromEntries(race.traits.filter((t) => P.raceChoice(t)).map((t) => [t.id, P.raceChoice(t)[0].id])) }, abilities: ELITE, alignment: "tn" });
		const snaps = [];
		for (let i = 0; i < 20; i++) {
			snaps.push(p);
			p = P.fillLevel(P.withLevel(p, lv(cls.id)), lib);
			assert.deepEqual(P.levelNeeds(p, lib, i).filter((n) => n.missing > 0), [], `${race.id}/${cls.id} ${i + 1}º`);
			const s = P.planState(p, lib);
			assert.ok(s.hp > 0 && Number.isFinite(s.hp) && s.level === i + 1);
		}
		for (let i = 19; i >= 0; i--) { p = P.withoutLastLevel(p); assert.deepEqual(p, snaps[i], `${race.id}/${cls.id}: desfazer do ${i + 1}º`); }
	}
});

test("FLUXO: 80 personagens com multiclasse e níveis em branco sorteados sobem e desfazem sem sobra", () => {
	let seed = 7;
	const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n; // sorteio fixo: a falha se repete
	for (let k = 0; k < 80; k++) {
		const pool = [rnd(13), rnd(13), rnd(13)].map((i) => lib.classes[i].id);
		let p = hero();
		const snaps = [];
		let blanks = 0;
		for (let i = 0; i < 20; i++) {
			snaps.push(p);
			const cls = rnd(6) === 0 ? null : pool[rnd(3)];
			if (!cls) blanks++;
			p = P.fillLevel(P.withLevel(p, lv(cls)), lib);
			assert.deepEqual(P.levelNeeds(p, lib, i).filter((n) => n.missing > 0), []);
		}
		const s = P.planState(p, lib);
		assert.equal(Object.values(s.classes).reduce((a, b) => a + b, 0) + blanks, 20);
		assert.equal(s.feats.filter((f) => /º nível$/.test(f.origin)).length, 10, "um talento a cada nível ímpar");
		const zero = P.diffStates(s, P.planState(p, lib));
		assert.deepEqual([zero.hp, zero.gained, zero.improved, zero.feats], [0, [], [], []]);
		for (let i = 19; i >= 0; i--) { p = P.withoutLastLevel(p); assert.deepEqual(p, snaps[i]); }
	}
});

test("nível em branco não dá PV nem pela Vitalidade", () => {
	const p = add(hero(), lv("guerreiro", { feats: [{ id: "vitalidade" }] }), lv("guerreiro"));
	assert.equal(P.planState(add(p, lv(null)), lib).hp, P.planState(p, lib).hp);
});
