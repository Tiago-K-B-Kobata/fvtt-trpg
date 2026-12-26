// Achados da revisão externa (rodada 9) conferidos no livro: criação da ficha, dados do Básico e magias do Acervo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ELITE, F, P, add, hero, item, lib, lv, blank, apply } from "./helpers/ficha.mjs";
import { makeActor, makeItem } from "./helpers/fake-foundry.mjs";
const A = await import("../module/assistente.js");
const L = await import("../module/livros.js");
const E = await import("../module/efeitos.js");
const { acervoItemData } = await import("../module/acervo.js");
const { reduceDamage } = await import("../module/combat-rules.js");
const need = (p, i, key) => P.levelNeeds(p, lib, i).find((n) => n.key === key);
const spell = (id) => lib.spells.find((s) => s.id === id);
const smart = { ...ELITE, int: 16 };

test("Truque mágico do ladino dá PM (1 + Int, e +1 por vez), lança magia arcana e a magia fica na reserva dele", () => {
	const truque = { "tecnica-ladina": ["truque-magico"], "tecnica-ladina:truque-magico": ["misseis-magicos"] };
	const p = add(hero({ abilities: smart }), lv("ladino"), lv("ladino", { picks: truque }));
	assert.deepEqual(P.planState(p, lib).mp, { ladino: 4 });
	const two = add(p, lv("ladino"), lv("ladino"), lv("ladino", { picks: { "tecnica-ladina": ["truque-magico"], "tecnica-ladina:truque-magico": ["sono"] } }));
	assert.deepEqual(P.planState(two, lib).mp, { ladino: 5 });
	assert.deepEqual(P.heroFor(p, lib).casts, ["arcana"]);
	const doc = apply(blank(), two);
	assert.equal(doc.system.attributes.mp.max, 5);
	assert.equal(doc.items.find((i) => i.name === "Sono").flags.trpg.classId, "ladino");
	assert.equal(item(doc, "class:ladino").system.spellcasting.ability, "int");
	assert.deepEqual(P.planState(add(hero(), lv("ladino"), lv("ladino")), lib).mp, {}, "sem a técnica, sem PM");
});

test("talento da Tormenta custa Carisma ao humano; só os dois do lefou são de graça", () => {
	const t = [{ id: "carapaca" }, { id: "visco-rubro" }];
	const human = add(hero({ abilities: { ...ELITE, cha: 14 } }), lv("guerreiro", { raceFeats: { "race-feats": t } }));
	assert.equal(P.planState(human, lib).abilities.cha, 12);
	const lefou = add(P.newPlan({ race: { id: "lefou", picks: ["str", "con"] }, abilities: { ...ELITE, cha: 14 }, alignment: "tn" }), lv("guerreiro", { raceFeats: { "race-feats:talentos-tormenta": t }, feats: [{ id: "corpo-aberrante" }] }));
	assert.equal(P.planState(lefou, lib).abilities.cha, 13);
});

test("Conhecimento Mágico oferece todo nível que a classe lança, na lista dela", () => {
	const wizard = add(hero({ abilities: smart }), lv("mago"), lv("mago"), lv("mago"), lv("mago"), lv("mago", { feats: [{ id: "conhecimento-magico" }] }));
	const n = need(wizard, 4, "feat:conhecimento-magico");
	assert.equal(n.missing, 2);
	const list = A.needOptions(wizard, lib, 4, n);
	assert.deepEqual([...new Set(list.map((o) => o.circle))].sort(), [0, 1, 2, 3]);
	assert.ok(list.every((o) => spell(o.id).lists.arcana !== undefined), "mago só aprende arcana");
	const mixed = add(wizard, lv("clerigo"));
	mixed.levels[5].feats = undefined;
	const late = add(hero({ abilities: smart }), ...Array(5).fill(0).map(() => lv("mago")), lv("clerigo"), lv("mago", { feats: [{ id: "conhecimento-magico" }] }));
	const both = A.needOptions(late, lib, 6, need(late, 6, "feat:conhecimento-magico"));
	assert.equal(both.some((o) => spell(o.id).lists.arcana === undefined && o.circle > 1), false, "clérigo de 1º nível só alcança o 1º círculo");
	assert.ok(both.some((o) => spell(o.id).lists.arcana === undefined && o.circle === 1));
	const plain = add(hero(), lv("guerreiro", { feats: [{ id: "conhecimento-magico" }] }));
	assert.equal(need(plain, 0, "feat:conhecimento-magico"), undefined, "quem não lança magia não aprende nenhuma, e a criação não trava");
});

test("magia de Conhecimento Mágico entra na classe que a lança", () => {
	const p = add(hero({ abilities: smart }), lv("mago"), lv("clerigo"), lv("mago", { feats: [{ id: "conhecimento-magico" }], featPicks: { "conhecimento-magico": ["bencao", "misseis-magicos"] } }));
	const items = F.planItems(p, lib);
	const cls = (name) => items.find((i) => i.name === name)?.flags.trpg.classId;
	assert.deepEqual([cls("Bênção"), cls("Mísseis Mágicos")], ["clerigo", "mago"]);
});

test("multiclasse para monge oferece Usar Arma Exótica já com as armas do monge", () => {
	const p = add(hero(), lv("guerreiro"), lv("monge"));
	const o = A.needOptions(p, lib, 1, need(p, 1, "multiclass")).find((x) => x.id === "usar-arma-exotica");
	assert.ok(o);
	assert.equal(o.choices, undefined, "a classe já diz quais armas");
	const next = A.togglePick(p, lib, 1, "multiclass", "usar-arma-exotica");
	assert.deepEqual(next.levels[1].multiclass, { feat: { id: "usar-arma-exotica", choice: "nunchaku, sai e shuriken" } });
});

test("RD: qareen da terra e bárbaro em fúria", () => {
	const rd = (list) => E.damageReductionText("", new E.EffectSet(list));
	const terra = lib.races.find((r) => r.id === "qareen").traits.find((t) => t.id === "descendencia").options.find((o) => o.id === "terra").fx;
	assert.equal(rd(terra), "3/cortante ou perfurante");
	const hit = (type) => reduceDamage({ parts: [{ type, total: 10 }], rd: "3/cortante ou perfurante", attack: { fromWeapon: true } }).final;
	assert.deepEqual([hit("bludgeoning"), hit("slashing"), hit("piercing")], [7, 10, 10]);
	const barb = (n) => L.classFeatures(lib.classes.find((c) => c.id === "barbaro"), n).filter((f) => ["furia", "reducao-dano"].includes(f.id)).flatMap((f) => f.fx.filter((e) => e.target === "rd"));
	assert.equal(rd(barb(10)), "3", "exemplo do livro, p. 47");
	assert.equal(rd(barb(20)), "10");
});

test("escolha de arma não liga para maiúsculas, e 'arco' do elfo vale para os arcos", () => {
	const feats = lib.feats;
	const spec = feats.find((f) => f.id === "especializacao-em-arma");
	const foco = feats.find((f) => f.id === "foco-em-arma");
	const who = (choice) => ({ abilities: ELITE, bab: 4, level: 4, classes: { guerreiro: 4 }, skills: [], feats: [{ id: "foco-em-arma", choice }], features: [], alignment: "tn", casts: [] });
	const lacks = (have, want) => L.unmetRequirements(spec, who(have), { feats, deities: lib.deities, choice: want }).length;
	assert.deepEqual([lacks("espada longa", "Espada Longa"), lacks("arco", "Arco Longo"), lacks("espada longa", "Espada Curta")], [0, 0, 1]);
	assert.equal(L.canRepeatFeat(foco, [{ id: "foco-em-arma", choice: "espada longa" }], "Espada Longa"), false);
	assert.equal(L.canRepeatFeat(foco, [{ id: "foco-em-arma", choice: "espada longa" }], "Florete"), true);
});

test("Ao Sabor do Destino pego tarde traz as escolhas dos níveis anteriores", () => {
	const nine = add(hero({ abilities: { ...ELITE, cha: 14 } }), ...Array(8).fill(0).map(() => lv("guerreiro")), lv("guerreiro", { feats: [{ id: "ao-sabor-do-destino" }] }));
	const asks = P.levelNeeds(nine, lib, 8).filter((n) => n.key.startsWith("feat:ao-sabor"));
	assert.deepEqual(asks.map((n) => [n.key, n.kind, n.count, n.at]), [["feat:ao-sabor-do-destino@6", "skill", 1, 6], ["feat:ao-sabor-do-destino@8", "ability", 1, 8]]);
	let p = A.togglePick(nine, lib, 8, "feat:ao-sabor-do-destino@6", "prc");
	p = A.togglePick(p, lib, 8, "feat:ao-sabor-do-destino@8", "str");
	assert.equal(P.planState(p, lib).abilities.str, P.planState(nine, lib).abilities.str + 2);
	const fx = F.planItems(p, lib).find((i) => i.name === "Ao Sabor do Destino").flags.trpg.fx;
	assert.ok(fx.some((e) => e.target === "skill.prc" && e.value === 4));
	const six = add(hero(), ...Array(4).fill(0).map(() => lv("guerreiro")), lv("guerreiro", { feats: [{ id: "ao-sabor-do-destino" }] }), lv("guerreiro"));
	assert.deepEqual(P.levelNeeds(six, lib, 5).filter((n) => n.key.startsWith("feat:")).map((n) => n.key), ["feat:ao-sabor-do-destino"], "no tempo certo, a chave não muda");
});

test("Maestria em perícia mostra na ficha as perícias escolhidas", () => {
	const p = add(hero({ abilities: { ...ELITE, int: 14 } }), lv("ladino", { skills: ["fur", "lad", "prc"] }), lv("ladino", { picks: { "tecnica-ladina": ["maestria-pericia"], "tecnica-ladina:maestria-pericia": ["fur", "lad", "prc"] } }));
	const it = F.planItems(p, lib).find((i) => i.name.startsWith("Maestria em perícia"));
	assert.match(it.system.description.value, /Furtividade, Ladinagem e Percepção/);
	assert.deepEqual(it.flags.trpg.mastery, ["fur", "lad", "prc"]);
});

test("perícia da raça escolhida antes não se repete na primeira classe", () => {
	const p = add(hero(), lv(null, { raceSkills: ["ath", "prc"] }), lv("guerreiro", { skills: ["ath", "init"] }));
	assert.deepEqual(A.cleanPlan(p, lib).levels[1].skills, ["init"]);
});

test("Corpo Aberrante exige OUTRO talento da Tormenta", () => {
	const one = add(hero(), lv("guerreiro", { feats: [{ id: "corpo-aberrante" }] }));
	assert.deepEqual(P.featWarnings(one, lib, 0, { id: "corpo-aberrante" }), ["Outro talento da Tormenta"]);
	const two = add(hero(), lv("guerreiro", { feats: [{ id: "corpo-aberrante" }], raceFeats: { "race-feats": [{ id: "carapaca" }] } }));
	assert.deepEqual(P.featWarnings(two, lib, 0, { id: "corpo-aberrante" }), []);
});

test("Estudioso Arcano pede uma magia só, e ela vai para o grimório", () => {
	const p = add(hero(), lv("guerreiro", { feats: [{ id: "estudioso-arcano", choice: "raio-de-fogo" }] }));
	assert.equal(P.levelNeeds(p, lib, 0).some((n) => n.key === "feat:estudioso-arcano"), false);
	const items = F.planItems(p, lib);
	assert.ok(items.some((i) => i.name === "Raio de Fogo" && i.type === "spell"));
	assert.ok(items.some((i) => i.name === "Estudioso Arcano (Raio de Fogo)"));
	const list = P.featChoices(lib.feats.find((f) => f.id === "estudioso-arcano"), lib, P.planState(p, lib));
	assert.ok(list.length && list.every((o) => spell(o.id).lists.arcana === 0));
});

/* ---- Magias ---- */
const data = (id) => acervoItemData(spell(id));

test("raio: o ataque de toque já é contra Reflexos, sem outro teste que corte o dano", () => {
	for (const id of ["raio-de-acido", "raio-de-acido-maior", "raio-de-acido-supremo", "raio-de-fogo", "raio-de-frio", "raio-gosmento"]) {
		const d = data(id);
		assert.deepEqual([id, d.system.save.ability, d.system.actionType], [id, "", "rsak"]);
	}
	assert.equal(data("sementes-de-fogo").system.save.ability, "reflex", "aqui o livro pede o teste de verdade");
});

test("Leque Cromático tem teste de Vontade, e cabeçalho não engole o teste em magia nenhuma", () => {
	const d = data("leque-cromatico");
	assert.deepEqual([d.system.save.ability, d.flags.trpg.saveEffect, d.system.duration.units], ["will", "negates", "inst"]);
	assert.deepEqual(lib.spells.filter((s) => /Teste de Resist/.test(s.duration ?? "")).map((s) => s.id), []);
});

test("alcance, momento do dano e ação conferidos no texto", () => {
	assert.deepEqual(["lamina-invisivel-menor", "lamina-invisivel", "lamina-invisivel-maior"].map((id) => data(id).system.range.value), [6, 12, 18]);
	assert.deepEqual(["flecha-acida", "flecha-acida-maior"].map((id) => data(id).flags.trpg.dot.who), ["conjurador", "conjurador"]);
	assert.equal(data("vento-dilacerador").system.damage.versatile, "", "a metade já sai sozinha para quem passa");
	assert.equal(data("protecao-contra-raios").system.actionType, "");
	assert.equal(data("drenar-energia").system.actionType, "rsak");
	assert.deepEqual(data("tsunami-do-oceano-absoluta").system.damage.parts, [["50", "bludgeoning"], ["50", "cold"]]);
	assert.deepEqual(data("drenar-forca-vital").system.damage.parts, [["1d8", "temphp"]]);
	assert.deepEqual(data("estrepes-magicos").system.damage.parts, [["1", "force"]]);
	assert.match(data("luz-cegante-maior").system.chatFlavor, /[Pp]aladino/);
	for (const id of ["cura-arcana-menor", "cura-arcana", "cura-arcana-maior"]) assert.match(data(id).system.chatFlavor, /PV por nível do alvo/);
	assert.match(data("simbolo-de-sangue").system.chatFlavor, /1 PV por nível/);
	assert.match(data("chuva-restauradora-de-allihanna-absoluta").system.chatFlavor, /10 PV/);
});

test("Teletransporte Ilusório é uma magia própria", () => {
	const t = spell("teletransporte-ilusorio");
	assert.deepEqual([t?.lists, t?.saveAbility, t?.book], [{ arcana: 4 }, "will", "Manual do Arcano"]);
	assert.doesNotMatch(spell("super-arcano").html, /Teletransporte/);
	assert.deepEqual(lib.spells.filter((s) => (s.html.match(/Tempo de Execu/g) ?? []).length > 1).map((s) => s.id), []);
});

test("'none' não deixa o texto inventar um ataque", () => {
	const s = { ...spell("bola-de-fogo"), effect: { action: "none" } };
	assert.equal(acervoItemData(s).system.actionType, "");
});

test("duração em fórmula aparece no item, em vez de sumir", () => {
	const actor = makeActor({ level: 5 });
	const it = makeItem(actor, { name: "Fúria", type: "feat", system: { activation: { type: "free", cost: 1 }, duration: { value: "5 + @con", units: "round" } } });
	it._prepareActivation();
	assert.match(it.labels.duration, /^\d+ /);
	assert.doesNotMatch(it.labels.duration, /NaN|@/);
});

test("dano por turno: a magia conta como mágica e o ½ nível digitado não soma duas vezes", async () => {
	const { dotData } = await import("../module/dot.js");
	assert.equal(dotData({ formula: "2d6", type: "acid" }, { magic: true }).magic, true);
	assert.deepEqual(dotData({ formula: "2d6 + @meionivel", type: "acid" }, { halfLevel: 5, rollData: { meionivel: 5 } }).formulas, ["2d6 + 5"]);
	assert.deepEqual(dotData({ formula: "2d6", type: "acid" }, { halfLevel: 5, rollData: {} }).formulas, ["2d6 + 5", "2d6"]);
});

test("Montador aceita multiplicação na fórmula", async () => {
	const src = await import("../module/montador.js");
	assert.ok(src.FORMULA.test("10*@details.level") && src.FORMULA.test("2d6 + 3") && !src.FORMULA.test("2d6 +* 3") && !src.FORMULA.test("abc"));
});

test("todas as magias com efeito usam só o que o motor entende", async () => {
	const { CONDITIONS } = await import("../module/rules.js");
	const bad = [];
	const list = lib.spells.filter((s) => s.effect?.buff);
	for (const s of list) {
		const b = s.effect.buff;
		for (const part of [b, b.onPass ?? {}, ...(b.options ?? [])]) {
			for (const e of [...(part.fx ?? []), ...(part.foes ?? [])]) {
				if (!L.isKnownTarget(e.target)) bad.push(`${s.name}: ${e.target}`);
				if (e.target.startsWith("speed") && e.when) bad.push(`${s.name}: deslocamento com situação não é somado`);
				if (typeof e.value !== "number" && !/^\d+d\d+$|@/.test(e.value)) bad.push(`${s.name}: valor ${e.value}`);
			}
			for (const c of part.cond ?? []) if (!CONDITIONS[c]) bad.push(`${s.name}: ${c}`);
		}
		if (!["eu", "alvo", "aliados", "inimigos", "todos"].includes(b.who)) bad.push(`${s.name}: ${b.who}`);
	}
	assert.deepEqual(bad, []);
	assert.ok(list.length > 260, `${list.length} magias`);
});
