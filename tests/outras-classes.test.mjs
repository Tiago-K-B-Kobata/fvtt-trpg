// Classes novas e variantes dos outros livros: sobem até o fim sem quebrar, e a ficha bate com o plano.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { needOptions, prepareLibrary, suggestAll } from "../module/assistente.js";
import { lib as base, P, F, hero, lv, add } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, more: ["compilado-talentos", "classes-prestigio", "classes-novas"].map(read) });
const build = (levels) => suggestAll(add(hero(), ...levels), lib);
const basic = lib.classes.filter((c) => !c.prestige && !c.ally && c.book === "classes");

test("classes novas e variantes: 20 níveis, PV, ataque, perícias e itens da ficha", () => {
	assert.ok(basic.length >= 25, String(basic.length));
	for (const c of basic) {
		assert.ok(c.hp[0] > 0 && c.hp[1] > 0 && ["low", "med", "high"].includes(c.bab) && c.skills.count > 0 && c.skills.list.length > 3 && c.feats.length, `${c.name}: dados básicos`);
		const plan = build(Array.from({ length: 20 }, () => lv(c.id)));
		const s = P.planState(plan, lib);
		assert.equal(s.level, 20, c.name); assert.ok(s.hp >= 40 && Number.isFinite(s.bab), `${c.name}: PV ${s.hp}`);
		const items = F.planItems(plan, lib);
		assert.equal(items.find((i) => i.type === "class").system.levels, 20, c.name);
		if (c.magic) assert.ok(Object.values(s.mp).some((n) => n > 20), `${c.name}: PM`);
	}
});
test("variante conta como a classe de origem nos pré-requisitos", () => {
	const h = P.heroFor(build([lv("estilo-colosso"), lv("estilo-colosso"), lv("estilo-colosso"), lv("estilo-colosso")]), lib, 4);
	assert.equal(h.classes.guerreiro, 4);
});

test("mago especialista: escolhe talento OU habilidade da especialidade em cada mistério, e nada vem de graça", () => {
	const mages = lib.classes.filter((c) => c.variantOf === "mago"); assert.equal(mages.length, 13);
	for (const c of mages) {
		const mystery = c.features.find((f) => f.id === "misterios-arcanos"); assert.ok(mystery?.pick, `${c.name}: sem escolha`); assert.deepEqual(mystery.at, [1, 5, 10, 15, 20]);
		assert.ok(c.features.filter((f) => [f.at].flat()[0] === 1).length <= 9, `${c.name}: habilidades demais no 1º nível`);
		const own = lib.feats.filter((f) => f.within === c.id); assert.ok(own.length >= 5, `${c.name}: ${own.length}`);
		const plan = add(hero(), lv(c.id)); const need = P.levelNeeds(plan, lib, 0).find((n) => n.kind === "feat" && n.types?.includes("magia")); assert.ok(need, c.name);
		const shown = needOptions(plan, lib, 0, need).filter((o) => lib.feats.find((f) => f.id === o.id)?.within);
		assert.equal(shown.length, own.length); assert.ok(shown.every((o) => lib.feats.find((f) => f.id === o.id).within === c.id), "só as da própria especialidade");
	}
	const lich = lib.feats.find((f) => f.id === "necromante-lich"); assert.deepEqual(lich.requires[0], { class: "necromante", level: 15 });
	const plain = add(hero(), lv("mago")); const need = P.levelNeeds(plain, lib, 0).find((n) => n.kind === "feat" && n.types?.includes("magia"));
	assert.ok(!needOptions(plain, lib, 0, need).some((o) => lib.feats.find((f) => f.id === o.id)?.within), "mago comum não vê");
});
test("variantes conferidas no livro: quem perde o quê e desde quando", () => {
	const c = (id) => lib.classes.find((x) => x.id === id), at = (id, n) => [c(id).features.find((f) => f.name === n).at].flat();
	assert.ok(!c("arcanista").features.some((f) => f.id === "musica-de-bardo"));
	assert.deepEqual(at("tribo-do-totem", "Poder Totêmico"), [1, 15, 19]); assert.deepEqual(at("cla-das-nuvens", "Mira Lenta"), [1, 19]);
	assert.deepEqual(at("cla-das-nuvens", "Puxada Lenta"), [1, 11]); assert.deepEqual(at("cla-dos-rios", "Direcionar a Correnteza"), [1, 15]);
});
test("variante nunca dá o que ela substitui: uma linhagem só, e cada nome de habilidade uma vez", () => {
	for (const c of lib.classes.filter((x) => x.variantOf === "feiticeiro")) assert.ok(!c.features.some((f) => f.id === "linhagem-sobrenatural"), c.name);
	const twice = lib.classes.filter((c) => c.variantOf || c.book).flatMap((c) => { const n = c.features.map((f) => f.name.toLowerCase()); return n.filter((x, i) => n.indexOf(x) !== i).map((x) => `${c.name}: ${x}`); });
	assert.deepEqual(twice, []);
});
test("vínculo arcano do especialista: animais próprios, e quem não pode item ou familiar", () => {
	const c = (id) => lib.classes.find((x) => x.id === id), bond = (id) => c(id).features.find((f) => f.id === "vinculo-arcano")?.choice.options;
	assert.equal(bond("transmutador"), undefined); assert.ok(c("transmutador").feats.includes("Poder Mágico"));
	assert.deepEqual(bond("geomante").map((o) => o.id), ["item"]); assert.deepEqual(bond("necromante").map((o) => o.id), ["familiar"]);
	const animals = bond("ilusionista").find((o) => o.id === "familiar").features[0].choice.options.map((o) => o.id); assert.ok(["raposa", "gato"].every((x) => animals.includes(x)));
	assert.ok(!bond("mago").find((o) => o.id === "familiar").features[0].choice.options.some((o) => o.id === "raposa"), "o mago comum continua como no Básico");
	const base_ = P.planState(add(hero(), lv("ilusionista")), lib), fox = P.planState(add(hero(), { ...lv("ilusionista"), choices: { "vinculo-arcano": "familiar", "familiar-animal": "raposa" } }), lib);
	assert.ok(base_ && fox);
	const L = prepareLibrary({ ...base, allies: read("basico-aliados"), more: [read("classes-novas")] });
	assert.ok(L.races.find((r) => r.id === "familiar").traits.find((t) => t.id === "especie").options.some((o) => o.id === "raposa"), "a ficha do bicho existe");
});
test("escolhas permanentes são opção no assistente: totem soma perícias e, depois, a habilidade", () => {
	const t = "poder-totemico", at = (n) => P.planState(add(hero(), ...Array.from({ length: n }, (_, i) => ({ ...lv("tribo-do-totem"), ...(i ? {} : { picks: { [t]: ["mamute"] } }) }))), lib);
	assert.ok(P.levelNeeds(add(hero(), lv("tribo-do-totem")), lib, 0).some((n) => n.kind === "option" && n.source.id === t));
	const [a, b, c] = [14, 15, 19].map((n) => at(n).abilities.str); assert.deepEqual([b - a, c - a], [2, 4]);
	assert.ok(at(1).features.some((f) => f.fx?.some((e) => e.target === "skill.ath" && e.value === 2)));
	for (const [id, n] of [["cavaleiro", 10], ["lutador", 6], ["abencoado", 1]]) {
		const c = lib.classes.find((x) => x.id === id); assert.ok(c.features.some((f) => f.choice?.at.length === n), id);
	}
	assert.ok(!lib.classes.find((x) => x.id === "menestrel").magic, "menestrel não conjura (Manual do Malandro, p. 21)");
});
