// Classes de prestígio e variantes: o motor (dados de mentira; os livros entram depois).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ELITE, F, P, add, hero, lib as book, lv } from "./helpers/ficha.mjs";
const { default: fs } = await import("node:fs");
const data = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const A = await import("../module/assistente.js");
const L = await import("../module/livros.js");
const prestige = (id, o = {}) => ({ id, name: id, prestige: true, max: 10, hp: [2, 2], bab: "low", features: [], ...o });
const lib = A.prepareLibrary({ ...book, forge: data("forja.json"), gear: data("livros/basico-itens.json"), classes: [...book.classes,
	prestige("torre", { advances: { magic: "arcana" }, requires: [{ casts: "arcana", circle: 4 }, { any: [{ skill: "conNob" }, { skill: "conGeo" }] }] }),
	prestige("dragao", { max: 5, advances: { magic: "qualquer", at: "odd" } }),
	prestige("teurgista", { advances: { magic: ["arcana", "divina"] } }),
	prestige("medico", { hp: [3, 3], features: [{ id: "saude", name: "Saúde", at: 1, summary: "", fx: [{ target: "hp", value: 10 }, { target: "mp", value: 2 }] }, { id: "corpo", name: "Corpo", at: 2, summary: "", gain: { con: 2 } }] }),
	{ id: "colosso", variantOf: "guerreiro", name: "Colosso", page: 10, remove: ["tecnica-luta"], change: {}, add: [{ id: "enorme", name: "Enorme", at: 1, summary: "Grande." }], feats: { add: ["Vitalidade"], drop: ["Usar Escudos"] }, skills: { add: ["sur"], drop: ["cav"] } },
] });
const WISE = { ...ELITE, int: 16, wis: 16, cha: 16 };
const many = (cls, n) => Array(n).fill(0).map(() => lv(cls));
const make = (...l) => add(hero({ abilities: WISE }), ...l);

test("prestígio que soma na magia: PM, nível de magia e magias novas da classe de antes", () => {
	const p = make(...many("mago", 5), ...many("torre", 5));
	const pure = make(...many("mago", 10));
	assert.equal(P.planState(p, lib).mp.mago, P.planState(pure, lib).mp.mago);
	assert.deepEqual(Object.keys(P.planState(p, lib).mp), ["mago"], "prestígio não cria outra reserva");
	assert.equal(P.castableCircles(p, lib).arcana.max, P.castableCircles(pure, lib).arcana.max);
	const need = P.levelNeeds(p, lib, 9).find((n) => n.key === "more-spells:mago");
	const same = P.levelNeeds(pure, lib, 9).find((n) => n.key === "spells");
	assert.deepEqual([need.count, need.circle, need.kind], [same.count, same.circle, "spell"]);
	const id = A.needOptions(p, lib, 9, need).find((o) => !o.blocked).id;
	const next = A.togglePick(p, lib, 9, need.key, id);
	assert.deepEqual(next.levels[9].moreSpells, { mago: [id] });
	assert.ok(P.planState(next, lib).spells.includes(id));
	assert.equal(F.planItems(next, lib).find((i) => i.flags.trpg.plan === `spell:mago/${id}`)?.flags.trpg.classId, "mago");
	assert.equal(A.needOptions(next, lib, 9, need).find((o) => o.id === id).picked, true);
});

test("só nos níveis ímpares: feiticeiro 8 / dragão 5 lança como feiticeiro 11", () => {
	assert.equal(P.castLevels(make(...many("feiticeiro", 8), ...many("dragao", 5)), lib).feiticeiro, 11);
});

test("duas classes conjuradoras: teurgista soma nas duas; com uma vaga só, o jogador escolhe", () => {
	const t = make(...many("mago", 3), ...many("clerigo", 3), ...many("teurgista", 5));
	assert.deepEqual(P.castLevels(t, lib), { mago: 8, clerigo: 8 });
	const d = make(...many("mago", 3), ...many("clerigo", 3), lv("dragao"));
	const n = P.levelNeeds(d, lib, 6).find((x) => x.key === "advance");
	assert.deepEqual([n.missing, A.needOptions(d, lib, 6, n).map((o) => o.id)], [1, ["mago", "clerigo"]]);
	const chosen = A.togglePick(d, lib, 6, "advance", "clerigo");
	assert.deepEqual(P.castLevels(chosen, lib), { mago: 3, clerigo: 4 });
	assert.equal(P.levelNeeds(chosen, lib, 6).find((x) => x.key === "advance").missing, 0);
});

test("entrar em prestígio não dá perícia nem talento, e não quebra sem lista de perícias", () => {
	const p = make(...many("guerreiro", 5), lv("medico"));
	assert.deepEqual(P.levelNeeds(p, lib, 5).map((n) => n.key), ["ability"]);
	assert.equal(A.openNeeds(A.suggestAll(make(...many("mago", 7), ...many("torre", 3), lv("teurgista")), lib), lib).length, 0);
});

test("PV, PM e habilidade permanentes de uma habilidade de classe entram na conta", () => {
	const base = P.planState(make(...many("mago", 5)), lib);
	const one = P.planState(make(...many("mago", 5), lv("medico")), lib);
	assert.equal(one.hp, base.hp + 3 + one.mods.con + 10);
	assert.equal(one.mp.mago, base.mp.mago + 2);
	const two = P.planState(make(...many("mago", 5), ...many("medico", 2)), lib);
	assert.equal(two.abilities.con, one.abilities.con + 2);
	assert.equal(two.mods.con, one.mods.con + 1);
});

test("aviso ao entrar: pré-requisitos de antes do nível e nível máximo", () => {
	const early = make(...many("mago", 2), lv("torre"));
	assert.deepEqual(P.classWarnings(early, lib, 2, "torre"), ["Lançar magias arcanas de 4º nível (você chega ao 1º)", "Treinado em Conhecimento (nobreza) ou Treinado em Conhecimento (geografia)"]);
	const ok = make(lv("mago", { skills: ["conGeo"] }), ...many("mago", 6), lv("torre"));
	assert.deepEqual(P.classWarnings(ok, lib, 7, "torre"), []);
	const past = make(...many("mago", 5), ...many("dragao", 6));
	assert.deepEqual(P.classWarnings(past, lib, 10, "dragao"), ["dragao só vai até o 5º nível"]);
	assert.deepEqual(P.classWarnings(past, lib, 0, "mago"), []);
});

test("tipos novos de pré-requisito; o que o código não conhece vira aviso, nunca passa calado", () => {
	const h = { abilities: { ...ELITE, int: 8 }, bab: 6, level: 6, classes: { ladino: 6 }, race: "elfo", size: "med", skills: ["fur"], feats: [], features: [], alignment: "le", deity: "nimb", casts: ["arcana"], circles: { arcana: 2 } };
	const text = (r) => L.unmetRequirements({ requires: [r] }, h, { feats: lib.feats, deities: lib.deities }).map((x) => x.text)[0] ?? "ok";
	assert.equal(text({ race: ["elfo", "meio-elfo"] }), "ok");
	assert.match(text({ race: ["anao"] }), /^Raça: anão/i);
	assert.equal(text({ alignment: "l" }), "ok"); assert.equal(text({ alignment: "e" }), "ok"); assert.equal(text({ alignment: "le" }), "ok");
	assert.equal(text({ alignment: "!l" }), "Tendência que não seja Leal"); assert.equal(text({ alignment: "g" }), "Tendência Bondosa"); assert.equal(text({ alignment: "lg" }), "Tendência Leal e Bondosa");
	assert.equal(text({ deity: ["nimb"] }), "ok"); assert.equal(text({ deity: ["khalmyr"] }), "Devoto de Khalmyr"); assert.equal(text({ deity: "none" }), "Não ter divindade");
	assert.equal(text({ skill: "fur", ranks: 9 }), "ok"); assert.match(text({ skill: "fur", ranks: 10 }), /10 graduações em Furtividade \(você tem 9\)/);
	assert.equal(text({ size: ["sm", "med"] }), "ok"); assert.match(text({ size: ["tiny"] }), /Tamanho/);
	assert.equal(text({ ability: "int", max: 8 }), "ok"); assert.match(text({ ability: "str", max: 8 }), /no máximo 8/);
	assert.equal(text({ not: { skill: "fur" } }), "Não pode: Treinado em Furtividade"); assert.equal(text({ not: { skill: "lad" } }), "ok");
	assert.equal(text({ story: "Ter morrido uma vez." }), "Com o mestre: Ter morrido uma vez.");
	assert.match(text({ inventado: 1 }), /Confira no livro/);
	const all = [...lib.feats, ...lib.classes].flatMap((x) => L.unmetRequirements({ ...x, requires: x.requires ?? [] }, h, { feats: lib.feats, deities: lib.deities }));
	assert.equal(all.some((x) => /Confira no livro/.test(x.text)), false, "todo pré-requisito do Básico é conhecido");
});

test("variante: troca só o que muda, e vale como a classe de origem para pré-requisito", () => {
	const c = lib.classes.find((x) => x.id === "colosso"), g = lib.classes.find((x) => x.id === "guerreiro");
	assert.deepEqual([c.hp, c.bab, c.skills.count], [g.hp, g.bab, g.skills.count]);
	assert.equal(c.features.some((f) => f.id === "tecnica-luta"), false);
	assert.ok(c.features.some((f) => f.id === "enorme"));
	assert.ok(c.feats.includes("Vitalidade") && !c.feats.includes("Usar Escudos") && c.skills.list.includes("sur") && !c.skills.list.includes("cav"));
	const p = make(...many("colosso", 4));
	assert.deepEqual(P.planState(p, lib).classes, { colosso: 4 });
	assert.equal(P.heroFor(p, lib).classes.guerreiro, 4);
	assert.ok(g.features.some((f) => f.id === "tecnica-luta"), "a original não muda");
});

test("lista de prestígio: abertas, com falta, só do mestre, e as regras com o que já foi cumprido", () => {
	const more = { ...lib, classes: [...lib.classes, prestige("heroi", { requires: [{ level: 5 }, { story: "Salvar uma vila." }] })] };
	const p = make(...many("mago", 5), lv("mago"));
	const by = Object.fromEntries(P.prestigeOptions(p, more, 5).map((o) => [o.cls.id, o]));
	assert.deepEqual([by.medico.open, by.torre.open, by.heroi.open], [true, false, true], "o que só o mestre confere não fecha a classe");
	assert.deepEqual(by.heroi.rules.map((r) => [r.label, r.ok]), [["Personagem de 5º nível", true], ["Com o mestre: Salvar uma vila.", false]]);
	assert.equal(by.guerreiro, undefined);
	const full = make(...many("mago", 5), ...many("dragao", 5), lv("mago"));
	assert.equal(P.prestigeOptions(full, lib, 10).find((o) => o.cls.id === "dragao").open, false, "já chegou ao fim");
});

test("tela: classes, variantes e prestígio separados; filtro mostra só as que posso; rótulos claros", async () => {
	const U = await import("../module/assistente-ui.js");
	const ui = { ...U.wizardState({ mode: "levelup", plan: make(...many("mago", 5)), lib }), seen: {}, open: {} };
	const list = (o) => [...U.renderWizard({ ...ui, ...o }, lib).matchAll(/data-wz="class" data-id="(\w+)"/g)].map((m) => m[1]);
	assert.equal(list({}).includes("guerreiro"), true); assert.equal(list({}).some((id) => ["torre", "colosso"].includes(id)), false);
	assert.deepEqual(list({ classTab: "variant" }), ["colosso"]);
	assert.deepEqual(list({ classTab: "prestige" }), ["dragao", "medico", "teurgista"]);
	assert.deepEqual(list({ classTab: "prestige", onlyOkClass: false }), ["dragao", "medico", "teurgista", "torre"]);
	assert.match(U.renderWizard(ui, lib), /Prestígio <small>3 liberadas<\/small>/);
	assert.doesNotMatch(U.renderWizard({ ...ui }, book.forge ? book : { ...lib, classes: book.classes }), /data-wz="classtab"/, "sem variantes nem prestígio, sem abas");
	const inside = U.renderWizard({ ...ui, plan: A.setLevelClass(ui.plan, lib, 5, "torre") }, lib);
	assert.match(inside, /Pré-requisitos/); assert.match(inside, /você chega ao 3º/); assert.doesNotMatch(inside, /undefined|NaN/);
	assert.deepEqual(P.levelNeeds(make(...many("mago", 5), lv("torre")), lib, 5).filter((n) => n.classId).map((n) => U.needLabel(n, lib)), ["Magias de Mago"].map((x) => { const c = P.levelNeeds(make(...many("mago", 5), lv("torre")), lib, 5).find((n) => n.classId).count; return c > 1 ? `${c} magias de Mago` : "Magia de Mago"; }));
	const create = U.renderWizard({ ...U.wizardState({ mode: "create", plan: make(...many("mago", 2), lv("torre")), lib }), step: "class", seen: {}, open: {} }, lib);
	assert.match(create, /<optgroup label="Prestígio"/); assert.match(create, /Lançar magias arcanas de 4º nível/);
	assert.equal(U.wizardState({ mode: "levelup", plan: make(...many("mago", 5), ...many("dragao", 5)), lib }).plan.levels.at(-1).class, "mago", "prestígio completo: sugere a classe de antes");
});

test("Mestre do Conhecimento (qualquer) e Teurgista (as duas): a classe é escolhida uma vez e vale até o fim", () => {
	const l = A.prepareLibrary({ ...book, classes: [...book.classes, prestige("mestre", { advances: { magic: "qualquer" } }), prestige("teurgista", { advances: { magic: ["arcana", "divina"] } })] });
	const p = make(...many("mago", 4), ...many("clerigo", 3), ...many("mestre", 4));
	const ask = (x) => x.levels.flatMap((_, i) => P.levelNeeds(x, l, i).filter((n) => n.kind === "advance").map(() => i + 1));
	assert.deepEqual(ask(p), [8], "antes de escolher, só o primeiro nível pergunta");
	const c = A.togglePick(p, l, 7, "advance", "clerigo");
	assert.deepEqual(P.castLevels(c, l), { mago: 4, clerigo: 7 });
	assert.deepEqual(ask(c), [8], "depois também: os outros seguem a mesma classe");
	assert.deepEqual(P.castLevels(A.togglePick(c, l, 7, "advance", "mago"), l), { mago: 8, clerigo: 3 }, "trocar vale para todos");
	// Exemplo do livro: mago 3/clérigo 3/teurgista 5 = mago 8/clérigo 8, sem perguntar nada
	const t = make(...many("mago", 3), ...many("clerigo", 3), ...many("teurgista", 5));
	assert.deepEqual([P.castLevels(t, l), ask(t)], [{ mago: 8, clerigo: 8 }, []]);
	// Duas arcanas: pergunta só a arcana
	const two = make(...many("mago", 3), ...many("feiticeiro", 3), ...many("clerigo", 3), ...many("teurgista", 2));
	assert.deepEqual(two.levels.flatMap((_, i) => P.levelNeeds(two, l, i).filter((n) => n.kind === "advance").map((n) => [i + 1, n.key])), [[10, "advance:arcana"]]);
	assert.deepEqual(P.castLevels(A.togglePick(two, l, 9, "advance:arcana", "feiticeiro"), l), { mago: 3, feiticeiro: 5, clerigo: 5 });
});

test("Teurgista com bardo: o bardo tem as duas listas, mas é uma classe só e sobe 1 por nível, nunca 2", () => {
	const l = lib, T = (n) => many("teurgista", n);
	assert.deepEqual(P.castLevels(make(...many("bardo", 5), ...T(3)), l), { bardo: 8 });
	assert.deepEqual(P.castLevels(make(...many("bardo", 5), ...many("clerigo", 3), ...T(3)), l), { bardo: 8, clerigo: 6 }, "bardo pela arcana, clérigo pela divina");
	const bm = make(...many("bardo", 5), ...many("mago", 3), ...T(3));
	assert.deepEqual(P.castLevels(bm, l), { bardo: 8, mago: 6 }, "mago pela arcana, bardo pela divina, sem perguntar: o bardo na arcana deixaria a divina vazia");
	assert.equal(P.levelNeeds(bm, l, 8).some((n) => n.kind === "advance"), false);
	const three = make(...many("bardo", 3), ...many("mago", 3), ...many("clerigo", 3), ...T(1));
	assert.deepEqual(P.levelNeeds(three, l, 9).filter((n) => n.kind === "advance").map((n) => [n.key, n.options]), [["advance:arcana", ["bardo", "mago"]], ["advance:divina", ["bardo", "clerigo"]]]);
	const only = make(...many("bardo", 5), lv("teurgista"));
	assert.deepEqual(P.levelNeeds(only, l, 5).filter((n) => n.classId).map((n) => n.key), ["more-spells:bardo"], "magias novas de um nível só");
	assert.equal(P.planState(make(...many("bardo", 5), ...T(3)), l).mp.bardo, P.planState(make(...many("bardo", 8)), l).mp.bardo);
});

test("agy: magia que vem de uma opção de classe usa a lista da opção, e a escolha não some", () => {
	const magic = { lists: ["arcana"], key: "int", mode: "prepared", every: 2, max: 9, cantrips: 0, known: [2, 1], mp: [3, 2] };
	const l = A.prepareLibrary({ ...book, classes: [...book.classes, { id: "arcano", variantOf: "guerreiro", name: "Arcano", page: 1, add: [{ id: "via", name: "Via", at: 1, summary: "", choice: { at: 1, options: [{ id: "magia", name: "Magia", summary: "", magic }] } }] }] });
	const p = make(lv("arcano", { picks: { via: ["magia"] } }));
	const n = P.levelNeeds(p, l, 0).find((x) => x.key === "spells");
	const only = A.needOptions(p, l, 0, n).find((o) => { const s = l.spells.find((x) => x.id === o.id); return s.lists.divina === undefined; });
	assert.ok(only, "oferece magia só arcana");
	assert.deepEqual(A.togglePick(p, l, 0, "spells", only.id).levels[0].spells, [only.id]);
	assert.equal(A.openNeeds(A.suggestAll(p, l), l).length, 0);
});

test("agy: Conhecimento Mágico num nível de prestígio não oferece magia que o mago já conhece", () => {
	const known = book.spells.find((s) => s.lists.arcana === 1 && s.lists.divina === undefined).id;
	const p = make(lv("mago", { spells: [known] }), ...many("mago", 4), lv("torre"), lv("torre", { feats: [{ id: "conhecimento-magico" }] }));
	const n = P.levelNeeds(p, lib, 6).find((x) => x.key === "feat:conhecimento-magico");
	assert.equal(A.needOptions(p, lib, 6, n).find((o) => o.id === known).blocked, "Você já conhece");
});

test("agy: tendência Neutra vale nos dois eixos", () => {
	const ok = (rule, alignment) => !L.unmetRequirements({ requires: [{ alignment: rule }] }, { alignment }, { feats: [], deities: [] }).length;
	assert.deepEqual(["ln", "cn", "ng", "ne", "tn", "lg", "ce"].map((a) => ok("n", a)), [true, true, true, true, true, false, false]);
	assert.deepEqual(["ln", "tn", "lg"].map((a) => ok("!n", a)), [false, false, true]);
	assert.deepEqual(["ln", "tn"].map((a) => ok("tn", a)), [false, true]);
});
