// Assistentes de criar personagem e subir de nível: o que cada escolha oferece e o que acontece ao mudar de ideia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { P, F, lib as book, add, lv, hero, apply, blank, check, live, item, ELITE, dice } from "./helpers/ficha.mjs";
import fs from "node:fs";
const A = await import("../module/assistente.js");
const S = await import("../module/loja.js");
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const lib = A.prepareLibrary({ ...book, forge: read("forja.json"), gear: read("livros/basico-itens.json") });
const need = (plan, i, key) => P.levelNeeds(plan, lib, i).find((n) => n.key === key);
const opts = (plan, i, key) => A.needOptions(plan, lib, i, need(plan, i, key));
const pick = (plan, i, key, value) => A.togglePick(plan, lib, i, key, value);

test("20 pontos: custos do livro, sobra e estouro", () => {
	assert.equal(A.pointCost({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }), 0);
	assert.equal(A.pointCost({ str: 18, dex: 14, con: 14, int: 8, wis: 10, cha: 10 }), 14 + 4 + 4 - 2);
	assert.equal(A.pointCost({ str: 7, dex: 9, con: 11, int: 12, wis: 13, cha: 15 }), -4 - 1 + 1 + 2 + 3 + 6);
	assert.equal(A.pointCost({ str: 19 }), null, "fora da tabela");
});

test("4d6: descarta o menor; conjunto fraco pode rolar de novo", () => {
	assert.equal(A.dropLowest([6, 1, 4, 5]), 15);
	assert.equal(A.isWeakSet([13, 13, 12, 10, 8, 7]), true, "maior valor 13");
	assert.equal(A.isWeakSet([14, 8, 8, 8, 9, 9]), true, "soma dos modificadores não passa de 0");
	assert.equal(A.isWeakSet([15, 13, 12, 10, 10, 8]), false);
});

test("cada perícia, talento, opção e magia oferecida diz se dá para pegar e por quê", () => {
	const p = add(hero(), lv("guerreiro"));
	const skills = opts(p, 0, "skills");
	assert.ok(skills.every((o) => o.name && !o.id.includes("*")), "Ofício vira a lista de ofícios");
	assert.ok(skills.some((o) => o.id === "ath") && !skills.some((o) => o.id === "conArc"), "só as perícias da classe");
	const feats = opts(p, 0, "feats");
	const cleave = feats.find((o) => o.id === "trespassar");
	assert.deepEqual(cleave.warnings, ["Ataque Poderoso"]);
	assert.equal(cleave.blocked, "", "pré-requisito só avisa");
	assert.equal(feats.find((o) => o.id === "usar-escudos").blocked, "Você já tem");
	assert.ok(feats.find((o) => o.id === "foco-em-arma").choices.some((c) => c.name === "Espada Longa"));
	const fight = opts(p, 0, "class:tecnica-luta");
	assert.ok(fight.length && fight.every((o) => o.type === "combate"));
	const bard = add(hero(), lv("bardo"));
	const songs = opts(bard, 0, "class:musica-bardo");
	assert.match(songs.find((o) => o.id === "inspirar-coragem-aprimorada")?.blocked ?? "", /nível|precisa/i, "opção de nível mais alto aparece travada");
	const spells = opts(add(hero({ abilities: { ...ELITE, int: 16 } }), lv("mago")), 0, "spells");
	assert.ok(spells.length > 20 && spells.every((o) => o.circle === 1));
	assert.ok(opts(add(hero(), lv("mago")), 0, "cantrips").every((o) => o.circle === 0));
});

test("escolher, trocar e tirar: não passa do limite e o clique de novo tira", () => {
	let p = add(hero(), lv("guerreiro"));
	p = pick(p, 0, "skills", "ath");
	assert.deepEqual(p.levels[0].skills, ["ath"]);
	p = pick(p, 0, "skills", "ath");
	assert.deepEqual(p.levels[0].skills ?? [], []);
	p = pick(p, 0, "feats", "esquiva");
	p = pick(p, 0, "feats", "vitalidade");
	assert.deepEqual(p.levels[0].feats, [{ id: "vitalidade" }], "escolha única troca em vez de travar");
	for (const s of ["ath", "cav", "inti", "init"]) p = pick(p, 0, "skills", s);
	assert.equal(p.levels[0].skills.length, 3, "no limite, a quarta não entra");
});

test("talento que pede arma ou perícia só conta depois de escolhida", () => {
	let p = pick(add(hero(), lv("guerreiro")), 0, "feats", "foco-em-arma");
	assert.equal(need(p, 0, "feats").missing, 1);
	p = A.setPickChoice(p, lib, 0, "feats", 0, "Espada Longa");
	assert.deepEqual(p.levels[0].feats, [{ id: "foco-em-arma", choice: "Espada Longa" }]);
	assert.equal(need(p, 0, "feats").missing, 0);
});

test("talento que a classe dá sem dizer a arma pede a escolha", () => {
	const p = add(hero(), ...Array(6).fill(0).map((_, i) => lv("swashbuckler", i === 1 ? { picks: { "estilo-combate": ["tiro"] } } : {})));
	const n = need(p, 5, "choice:rapidez-de-recarga");
	assert.equal(n.missing, 1);
	const done = pick(p, 5, "choice:rapidez-de-recarga", "Mosquete");
	assert.equal(need(done, 5, "choice:rapidez-de-recarga").missing, 0);
	assert.ok(F.planItems(done, lib).some((i) => i.name === "Rapidez de Recarga (Mosquete)"));
});

test("trocar a classe de um nível limpa só o que era da classe", () => {
	let p = add(hero(), lv("guerreiro"));
	p = P.fillLevel(p, lib);
	const kept = p.levels[0].raceFeats;
	p = A.setLevelClass(p, lib, 0, "mago");
	assert.equal(p.levels[0].class, "mago");
	assert.deepEqual(p.levels[0].raceFeats, kept);
	assert.equal(p.levels[0].picks?.["tecnica-luta"], undefined);
	assert.ok((p.levels[0].skills ?? []).every((s) => opts(p, 0, "skills").some((o) => o.id === s)), "perícia que não é da classe nova sai");
});

test("trocar a raça e baixar a Inteligência tira o excesso, sem erro", () => {
	let p = P.fillLevel(add(hero({ abilities: { ...ELITE, int: 16 } }), lv("ladino")), lib);
	const before = p.levels[0].skills.length;
	p = A.setAbilities(p, lib, { ...ELITE, int: 8 });
	assert.equal(p.levels[0].skills.length, before - 4);
	p = A.setRace(p, lib, "anao");
	assert.deepEqual([p.race.picks, p.levels[0].raceFeats, p.levels[0].raceSkills], [[], undefined, undefined]);
	assert.deepEqual(P.levelNeeds(p, lib, 0).filter((n) => n.key.startsWith("race")), []);
});

test("mudar a quantidade de níveis repete a última classe e corta o fim", () => {
	let p = add(hero(), lv("guerreiro"), lv("ladino"));
	p = A.setLevelCount(p, lib, 5);
	assert.deepEqual(p.levels.map((l) => l.class), ["guerreiro", "ladino", "ladino", "ladino", "ladino"]);
	p = A.setLevelCount(p, lib, 1);
	assert.equal(p.levels.length, 1);
});

test("o que falta: lista por nível e se já dá para criar", () => {
	const p = add(hero(), lv("guerreiro"));
	const open = A.openNeeds(p, lib);
	assert.ok(open.some((n) => n.index === 0 && n.key === "skills"));
	const full = A.suggestAll(p, lib);
	assert.deepEqual(A.openNeeds(full, lib), []);
	assert.deepEqual(A.openNeeds(A.suggestAll(add(P.newPlan({ race: { id: "elfo" }, abilities: ELITE }), ...Array(20).fill(lv("mago"))), lib), lib), []);
});

test("sugerir nunca troca o que o jogador já escolheu", () => {
	const p = pick(add(hero(), lv("guerreiro")), 0, "feats", "esquiva");
	assert.deepEqual(A.suggestAll(p, lib).levels[0].feats, [{ id: "esquiva" }]);
});

test("resumo da subida: números, novidades e o que melhorou", () => {
	const a = P.fillLevel(add(hero(), lv("barbaro")), lib);
	const b = P.fillLevel(P.withLevel(a, lv("barbaro")), lib);
	const s = A.summarize(P.planState(a, lib), P.planState(b, lib), lib);
	assert.ok(s.numbers.some((n) => n.label === "Pontos de vida" && n.after > n.before));
	assert.ok(s.news.length > 0 && s.news.every((n) => n.name && n.text !== undefined));
});

test("loja: catálogo com preço, peso e categoria; monstruosos e serviços ficam de fora", () => {
	const all = S.shopCatalog(lib);
	assert.ok(all.length > 200);
	assert.ok(all.every((x) => x.id && x.name && x.group && Number.isFinite(x.price)));
	assert.equal(new Set(all.map((x) => x.id)).size, all.length, "ids únicos");
	assert.ok(!all.some((x) => /Dracônic|Estadia/.test(x.name)));
	assert.equal(all.find((x) => x.name === "Espada Longa").price, 15);
});

test("loja: comprar soma, limita o dinheiro só com aviso e vira itens da ficha com o troco", () => {
	const all = S.shopCatalog(lib);
	const id = (name) => all.find((x) => x.name === name).id;
	const cart = { [id("Espada Longa")]: 1, [id("Kit de aventureiro")]: 1, [id("Flechas (20)")]: 2 };
	const t = S.cartTotal(cart, all, 100, lib);
	assert.deepEqual([t.spent, t.left, t.over], [15 + 10 + 2, 73, false]);
	const items = S.cartItems(cart, all, lib);
	const sword = items.find((i) => i.name === "Espada Longa");
	assert.equal(sword.type, "weapon");
	assert.equal(items.find((i) => i.name === "Flechas (20)").system.quantity, 40, "duas aljavas = 40 flechas");
	const torch = items.find((i) => i.name === "Tocha");
	assert.equal(torch.system.quantity, 2, "o kit vira os itens dele");
	assert.ok(!items.some((i) => i.name === "Kit de aventureiro"));
	assert.equal(S.cartTotal({ [id("Cota de Talas")]: 1 }, all, 100, lib).over, true);
	assert.deepEqual(S.moneyFields(73.25), { "system.currency.gp": 73, "system.currency.sp": 2, "system.currency.cp": 5 });
});

test("dinheiro inicial pelo nível (p. 129)", () => {
	assert.deepEqual([1, 5, 20].map((n) => S.startingMoney(lib, n)), [100, 2000, 260000]);
});

test("FLUXO: 60 personagens montados clicando ao acaso, trocando de ideia no meio, até ficar sem pendência", () => {
	const rnd = dice(23);
	for (let k = 0; k < 60; k++) {
		const race = lib.races[rnd(lib.races.length)];
		let p = A.setRace(P.newPlan({ race: { id: "" }, abilities: { ...ELITE } }), lib, race.id);
		while (p.race.picks.length < (race.abilityChoice?.count ?? 0)) p = A.toggleRacePick(p, lib, Object.keys(ELITE)[rnd(6)]);
		p = A.setLevelCount(p, lib, 1 + rnd(8));
		p = p.levels.reduce((q, _l, i) => A.setLevelClass(q, lib, i, rnd(9) ? lib.classes[rnd(13)].id : null), p);
		for (let step = 0; step < 60; step++) {
			const open = A.openNeeds(p, lib);
			if (!open.length) break;
			if (rnd(15) === 0) { const i = rnd(p.levels.length); p = A.setLevelClass(p, lib, i, lib.classes[rnd(13)].id); continue; }
			const n = open[rnd(open.length)];
			const free = A.needOptions(p, lib, n.index, n).filter((o) => !o.blocked && !o.picked);
			if (!free.length) continue;
			const o = free[rnd(free.length)];
			p = A.togglePick(p, lib, n.index, n.key, o.id, o.choices?.[0]?.id);
			P.planState(p, lib);
		}
		p = A.suggestAll(p, lib);
		assert.deepEqual(A.openNeeds(p, lib), [], `${k}: ${race.id}`);
		assert.deepEqual(A.cleanPlan(p, lib), p, "limpar de novo não muda nada");
		check(apply(blank(), p), p, `montado ${k}`);
	}
});

test("raça com bônus à escolha pela metade não trava a ficha", () => {
	const base = A.setLevelCount(P.newPlan({ race: { id: "" }, abilities: { ...ELITE } }), lib, 1);
	const none = A.setRace(base, lib, "humano");
	assert.equal(A.racePicksMissing(none, lib), 2);
	const one = A.toggleRacePick(none, lib, "str");
	assert.deepEqual([P.planState(one, lib).abilities.str, A.racePicksMissing(one, lib)], [19, 1]);
	const three = ["con", "dex"].reduce((p, k) => A.toggleRacePick(p, lib, k), one);
	assert.deepEqual(three.race.picks, ["con", "dex"], "a terceira entra no lugar da primeira");
});

test("a mesma perícia não vale duas vezes: marcada como da classe, sai da raça", () => {
	let p = pick(add(hero(), lv("guerreiro")), 0, "race-skills", "ath");
	assert.equal(opts(p, 0, "skills").find((o) => o.id === "ath").blocked, "Você já é treinado");
	p = pick(p, 0, "skills", "ath");
	assert.deepEqual([p.levels[0].skills, p.levels[0].raceSkills], [["ath"], undefined]);
});

test("ficha ao lado mostra os mesmos números da ficha real", () => {
	for (const cls of lib.classes) {
		const p = A.suggestAll(add(hero(), ...Array(9).fill(lv(cls.id))), lib);
		const v = A.previewSheet(p, lib);
		const a = live(apply(blank(), p)).system;
		assert.deepEqual([v.hp, v.bab, v.ac, v.saves, v.speed], [a.attributes.hp.max, a.attributes.bab.total, a.attributes.ac.value, { Fortitude: a.saves.fortitude.save, Reflexos: a.saves.reflex.save, Vontade: a.saves.will.save }, a.attributes.movement.walk], cls.id);
	}
});

test("sugestão combina com a classe: habilidade principal e talentos úteis antes da ordem alfabética", () => {
	const by = (cls) => A.suggestAll(add(hero(), lv(cls), lv(cls), lv(cls)), lib);
	assert.equal(by("mago").levels[1].ability, "int");
	assert.equal(by("clerigo").levels[1].ability, "wis");
	assert.equal(by("guerreiro").levels[1].ability, "str");
	assert.equal(by("ladino").levels[1].ability, "dex");
	assert.ok(by("guerreiro").levels[0].feats.concat(by("guerreiro").levels[0].raceFeats["race-feats"]).some((f) => f.id === "ataque-poderoso"));
	for (const s of ["fur", "lad"]) assert.ok(P.planState(by("ladino"), lib).skills.includes(s));
	for (const c of lib.classes) for (const f of A.suggestAll(add(hero(), ...Array(5).fill(lv(c.id))), lib).levels.flatMap((l) => l.feats ?? [])) assert.ok(lib.feats.some((x) => x.id === f.id));
});

test("magias sugeridas e filtro por livro", () => {
	const p = add(hero({ abilities: { ...ELITE, int: 16 } }), lv("mago"));
	const all = opts(p, 0, "spells");
	assert.ok(all.every((o) => o.book) && new Set(all.map((o) => o.book)).size > 1);
	const s = A.suggestAll(p, lib);
	for (const id of [...s.levels[0].spells, ...s.levels[0].cantrips]) assert.equal(lib.spells.find((x) => x.id === id).book, "Módulo Básico", id);
	assert.ok(all.every((o) => !/[a-zà-ú,]$/.test(o.summary)), "resumo não acaba no meio da frase");
});

test("talento só de 1º nível: marcado e livre na criação, travado do 2º nível em diante", () => {
	const special = { id: "destino", name: "Destino", type: "destino", summary: "Teste.", firstLevel: true };
	const more = { ...lib, feats: [...lib.feats, special] };
	const at = (n) => { const p = add(hero(), ...Array(n).fill(lv("guerreiro"))); return A.needOptions(p, more, n - 1, P.levelNeeds(p, more, n - 1).find((x) => x.key === "feats")).find((o) => o.id === "destino"); };
	assert.deepEqual([at(1).firstLevel, at(1).blocked], [true, ""]);
	assert.match(at(3).blocked, /1º nível/);
	let p = add(hero(), lv("guerreiro"), lv("guerreiro"), lv("guerreiro", { feats: [{ id: "destino" }] }));
	p = A.cleanPlan(p, more);
	assert.equal(p.levels[2].feats, undefined, "não passa pela limpeza");
	assert.ok(!A.suggestAll(p, more).levels.slice(1).some((l) => (l.feats ?? []).some((f) => f.id === "destino")));
});

test("loja com Forja: obra-prima, material e item mágico entram no carrinho com o preço da Forja", async () => {
	const { forgeItem } = await import("../module/forja.js");
	const all = S.shopCatalog(lib);
	const op = S.forgedId({ kind: "arma", baseId: "espadaLonga", aprimoramentos: ["obraPrima"] });
	const entry = S.cartEntry(op, all, lib);
	assert.deepEqual([entry.name, entry.price], ["Espada Longa obra-prima", 315]);
	const sel = { kind: "arma", baseId: "espadaLonga", materialId: "adamante", bonus: 1, poderes: ["flamejante"], aprimoramentos: [] };
	const magic = S.forgedId(sel);
	const price = forgeItem(lib.forge, sel).price;
	assert.equal(S.cartEntry(magic, all, lib).price, price);
	const cart = { [op]: 1, [magic]: 1, "arma:adaga": 2 };
	assert.equal(S.cartTotal(cart, all, 1e6, lib).spent, 315 + price + 4);
	const items = S.cartItems(cart, all, lib);
	const blade = items.find((i) => i.name === "Espada Longa obra-prima");
	assert.equal(blade.system.attackBonus, 1);
	assert.deepEqual(blade.flags.trpg.forged.sel.aprimoramentos, ["obraPrima"], "abre de novo na Forja da ficha");
	assert.ok(items.some((i) => /flamejante/.test(i.name) && i.system.damage.parts.some((p) => p[1] === "fire")));
	const bad = S.cartEntry(S.forgedId({ kind: "arma", baseId: "espadaLonga", bonus: 5, poderes: lib.forge.armas.poderes.filter((p) => p.corpoACorpo).map((p) => p.id) }), all, lib);
	assert.equal(bad, null, "combinação que a Forja recusa não vira compra");
	assert.equal(S.cartEntry("forja:{quebrado", all, lib), null);
});
