// Teste de integração: roda o cálculo derivado REAL de Actor5e / Item5e com um Foundry falso mínimo.
// Não substitui testar no Foundry, mas pega erros de execução e confere os números das regras.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { settings, Item5e, makeItem, makeActor, repo } from "./helpers/fake-foundry.mjs";

/* ---------- testes ---------- */
test("ficha de nível 5 calcula sem erro e resistência = ½ nível + mod", () => {
	const a = makeActor({ abilities: { con: 14, dex: 16, wis: 10 } });
	assert.equal(a.system.details.level, 5);
	assert.equal(a.system.saves.fortitude.save, 2 + 2); // ½5=2, Con 14 = +2
	assert.equal(a.system.saves.reflex.save, 2 + 3);
});

test("CA = 10 + ½ nível + Des (+ tamanho) — p. 223/230", () => {
	assert.equal(makeActor({ abilities: { dex: 14 } }).system.attributes.ac.value, 10 + 2 + 2);
	assert.equal(makeActor({ abilities: { dex: 14 }, size: "sm" }).system.attributes.ac.value, 15);
	assert.equal(makeActor({ abilities: { dex: 14 }, size: "colossal" }).system.attributes.ac.value, 14 - 8);
});

test("Furtividade soma tamanho (Pequeno +4)", () => {
	const med = makeActor({ abilities: { dex: 12 } }).system.skills.fur.total;
	const sm = makeActor({ abilities: { dex: 12 }, size: "sm" }).system.skills.fur.total;
	assert.equal(sm - med, 4);
});

test("abalado: −2 em resistências e perícias", () => {
	const base = makeActor();
	const sh = makeActor({ statuses: ["abalado"] });
	assert.equal(sh.system.saves.will.save - base.system.saves.will.save, -2);
	assert.equal(sh.system.skills.prc.total - base.system.skills.prc.total, -2);
});

test("fatigado: For e Des efetivas −2 → mod cai", () => {
	const a = makeActor({ abilities: { str: 14, dex: 14 }, statuses: ["fatigado"] });
	assert.equal(a.system.abilities.str.mod, 1);
	assert.equal(a.system.abilities.dex.mod, 1);
});

test("cego: CA −8; indefeso: CA 5 + tamanho", () => {
	const base = makeActor({ abilities: { dex: 14 } }).system.attributes.ac.value;
	assert.equal(makeActor({ abilities: { dex: 14 }, statuses: ["cego"] }).system.attributes.ac.value, base - 8);
	assert.equal(makeActor({ statuses: ["paralisado"], size: "sm" }).system.attributes.ac.value, 6);
});

test("CD de habilidade = 10 + ½ nível + mod", () => {
	assert.equal(makeActor({ abilities: { cha: 16 } }).system.abilities.cha.dc, 10 + 2 + 3);
});

test("magia: CD = 10 + círculo + mod da classe da magia (sem ½ nível)", () => {
	const a = makeActor({
		abilities: { wis: 16, cha: 18 },
		classes: [
			{ levels: 5, bab: "high", spellcasting: { progression: "half", ability: "wis" } },
			{ levels: 2, bab: "med", spellcasting: { progression: "full", ability: "cha" } },
		],
	});
	const [pal, bard] = a.items.filter((i) => i.type === "class");
	const spell = makeItem(a, { type: "spell", flags: { trpg: { classId: bard.id } }, system: { level: 3, actionType: "save", save: { ability: "reflex", scaling: "spell" } } });
	spell.labels = {};
	assert.equal(spell.spellcastingAbility, "cha");
	assert.equal(spell.getSaveDC(), 10 + 3 + 4);
	const spell2 = makeItem(a, { type: "spell", flags: { trpg: { classId: pal.id } }, system: { level: 1, actionType: "save", save: { ability: "will", scaling: "spell" } } });
	assert.equal(spell2.getSaveDC(), 10 + 1 + 3);
});

test("CD: magia com atributo no item usa 10+círculo+mod; habilidade usa 10+½nível+mod; condicional de CD soma", () => {
	const a = makeActor({ abilities: { cha: 18, int: 10 } }); // nível 5, Car +4
	const spellCha = makeItem(a, { type: "spell", system: { level: 3, actionType: "save", save: { ability: "will", scaling: "cha" } } });
	assert.equal(spellCha.getSaveDC(), 10 + 3 + 4, "magia de 3º com Car +4 = 17 (não 19)");
	const feat = makeItem(a, { type: "feat", system: { actionType: "save", save: { ability: "will", scaling: "spell" } } });
	assert.equal(feat.getSaveDC(), 10 + 2 + 0, "habilidade com Atributo-Chave (Int +0), nível 5 = 12");
	const featCha = makeItem(a, { type: "feat", system: { actionType: "save", save: { ability: "will", scaling: "cha" } } });
	assert.equal(featCha.getSaveDC(), 10 + 2 + 4);
	// Condicionais de CD (o jogador cadastra): valem sempre, porque CD não tem janela de rolagem
	const b = makeActor({ abilities: { cha: 18, int: 10 }, flags: { conditionals: {
		c1: { id: "c1", name: "Foco em Habilidade", value: "+1", target: "dc", always: false },
		c2: { id: "c2", name: "Talento de habilidade", value: "+2", target: "dc.ability" },
		c3: { id: "c3", name: "Magia Penetrante", value: "+1", target: "dc.spell" },
		c4: { id: "c4", name: "Elfo (arcanas)", value: "+1", target: "dc.list.arcana" },
		c5: { id: "c5", name: "Classe (fogo)", value: "+2", target: "dc.school.fogo" },
		c6: { id: "c6", name: "Elétrica", value: "+2", target: "dc.school.elet" },
		c7: { id: "c7", name: "Texto", value: "metade", target: "dc" },
	} } });
	const save = { ability: "will", scaling: "cha" };
	assert.equal(makeItem(b, { type: "feat", system: { actionType: "save", save: { ability: "will", scaling: "spell" } } }).getSaveDC(), 10 + 2 + 0 + 1 + 2, "habilidade: todas + habilidades");
	assert.equal(makeItem(b, { type: "spell", system: { level: 3, spellList: "divina", school: "nec", actionType: "save", save } }).getSaveDC(), 10 + 3 + 4 + 1 + 1, "magia divina comum: todas + magias");
	assert.equal(makeItem(b, { type: "spell", system: { level: 3, spellList: "arcana", school: "fogo", actionType: "save", save } }).getSaveDC(), 10 + 3 + 4 + 1 + 1 + 1 + 2, "arcana de fogo: + elfo + fogo");
	assert.equal(b.system.attributes.dcBonusTotal, 1, "bônus que vale para tudo");
	assert.equal(b.system.attributes.dcBonusSpell, 2, "bônus de todas as magias (cabeçalho do círculo)");
});

test("magia: raio usa Des, toque usa For; custo = círculo + metamagia", () => {
	const a = makeActor();
	const ray = makeItem(a, { type: "spell", flags: { trpg: { metamagicPM: 2 } }, system: { level: 2, actionType: "rsak" } });
	const touch = makeItem(a, { type: "spell", system: { level: 0, actionType: "msak" } });
	assert.equal(ray.abilityMod, "dex");
	assert.equal(touch.abilityMod, "str");
	assert.equal(ray.spellCostPM, 4);
	assert.equal(touch.spellCostPM, 0);
	// Duas metamagias somam: 3º círculo + Ampliada (+2) + Maximizada (+3) = 8 PM; truque + metamagia paga só a metamagia
	const multi = makeItem(a, { type: "spell", flags: { trpg: { metamagics: { m1: { name: "Ampliada", pm: 2 }, m2: { name: "Maximizada", pm: 3 } } } }, system: { level: 3 } });
	assert.equal(multi.spellCostPM, 8);
	assert.equal(makeItem(a, { type: "spell", flags: { trpg: { metamagics: { m1: { name: "Ampliada", pm: 2 } } } }, system: { level: 0 } }).spellCostPM, 2);
});

test("arma: For soma em corpo a corpo e arremesso, não em disparo", () => {
	const a = makeActor();
	const sword = makeItem(a, { type: "weapon", system: { actionType: "mwak" } });
	const bow = makeItem(a, { type: "weapon", system: { actionType: "rwak", properties: {} } });
	const dagger = makeItem(a, { type: "weapon", system: { actionType: "rwak", properties: { thr: true } } });
	const off = makeItem(a, { type: "weapon", flags: { trpg: { autoDamage: false } }, system: { actionType: "mwak" } });
	assert.equal(sword.weaponAddsStrength, true);
	assert.equal(bow.weaponAddsStrength, false);
	assert.equal(dagger.weaponAddsStrength, true);
	assert.equal(off.weaponAutoDamage, false);
	assert.equal(sword.weaponAutoDamage, true);
});

test("arma à distância ataca com Des, inclusive exótica (pistola, besta de repetição)", () => {
	const a = makeActor();
	for (const wt of ["simpleR", "martialR", "exoR"]) {
		assert.equal(makeItem(a, { type: "weapon", system: { actionType: "rwak", weaponType: wt, properties: {} } }).abilityMod, "dex", wt);
	}
	assert.equal(makeItem(a, { type: "weapon", system: { actionType: "mwak", weaponType: "exoM", properties: {} } }).abilityMod, "str");
});

test("fórmulas de item têm @for @meionivel @halfLevel @nivel @bba (e o dano automático não duplica)", () => {
	const a = makeActor({ abilities: { str: 16 } }); // nível 5, For +3
	const sword = makeItem(a, { type: "weapon", system: { actionType: "mwak", damage: { parts: [["1d8 + @halfLevel + @for", ""]] } } });
	delete sword.getRollData; // usa o getRollData REAL do Item5e
	const rd = sword.getRollData();
	assert.deepEqual([rd.for, rd.meionivel, rd.halfLevel, rd.nivel], [3, 2, 2, 5]);
	// Extras do dano automático: mesmos na ficha e na rolagem
	assert.deepEqual(sword.weaponAutoDamageExtras(), { halfLevel: 0, str: 0 }, "fórmula já tem ½ nível e For");
	const plain = makeItem(a, { type: "weapon", system: { actionType: "mwak", damage: { parts: [["1d8", ""]] } } });
	assert.deepEqual(plain.weaponAutoDamageExtras(), { halfLevel: 2, str: 3 });
	const bow = makeItem(a, { type: "weapon", system: { actionType: "rwak", properties: {}, damage: { parts: [["1d8", ""]] } } });
	assert.deepEqual(bow.weaponAutoDamageExtras(), { halfLevel: 2, str: 0 });
});

test("crítico: padrão multiplica tudo; opção \"como o livro\" não multiplica dados extras", async () => {
	class DiceTerm { constructor(number, faces) { Object.assign(this, { number, faces, options: {} }); } alter(m, b) { this.number = this.number * m + (b || 0); } }
	class NumericTerm { constructor(number) { Object.assign(this, { number, options: {} }); } }
	foundry.dice.terms = { DiceTerm, NumericTerm, OperatorTerm: class {} };
	const DamageRoll = (await import(pathToFileURL(path.join(repo, "module/dice/damage-roll.js")).href)).default;
	const roll = (opts) => {
		const r = Object.create(DamageRoll.prototype);
		r.terms = [new DiceTerm(1, 8), new NumericTerm(2), new NumericTerm(3), new DiceTerm(1, 6)]; // 1d8 + 2 + 3 + 1d6 (fogo)
		r.options = { critical: true, criticalMultiplier: 3, ...opts };
		r.resetFormula = () => {};
		r.configureDamage();
		return r.terms.map((t) => t.number);
	};
	assert.deepEqual(roll({ multiplyNumeric: true }), [3, 6, 9, 3], "multiplicar tudo (padrão da mesa) ×3: 3d8 + 6 + 9 + 3d6");
	assert.deepEqual(roll({ multiplyNumeric: true, onlyFirstDie: true }), [3, 6, 9, 1], "como o livro ×3: 3d8 + 6 + 9 + 1d6");
	const { criticalMode } = await import(pathToFileURL(path.join(repo, "module/item/entity.js")).href);
	assert.equal(criticalMode(), "all", "padrão = multiplicar tudo");
	settings.set("trpg.criticalMode", "book");
	assert.equal(criticalMode(), "book");
	settings.delete("trpg.criticalMode");
	assert.deepEqual(roll({}), [3, 2, 3, 3], "sem as opções (magias): comportamento antigo");
});

test("grimório: dois cliques rápidos em + não preparam duas cópias com PM para uma", async () => {
	const a = makeActor();
	a.system.attributes.mp = { value: 3, max: 3, temp: 0 };
	a.update = async (u) => { await new Promise((r) => setTimeout(r, 5)); if ("system.attributes.mp.value" in u) a.system.attributes.mp.value = u["system.attributes.mp.value"]; if ("system.attributes.mp.temp" in u) a.system.attributes.mp.temp = u["system.attributes.mp.temp"]; };
	const mk = () => {
		const s = makeItem(a, { type: "spell", flags: { trpg: { castingMode: "prepared" } }, system: { level: 3, preparation: { mode: "prepared" } } });
		s.update = async (u) => { await new Promise((r) => setTimeout(r, 5)); for (const [k, v] of Object.entries(u)) if (k.startsWith("flags.trpg.")) s.flags.trpg[k.slice(11)] = v; };
		return s;
	};
	const s1 = mk(), s2 = mk();
	await Promise.all([s1.changePrepared(1), s2.changePrepared(1)]);
	assert.equal(a.system.attributes.mp.value, 0);
	assert.equal(s1.preparedCount + s2.preparedCount, 1, "só uma cópia paga com 3 PM");
	// Magia espontânea não se prepara
	const sp = makeItem(a, { type: "spell", flags: { trpg: { castingMode: "spontaneous" } }, system: { level: 1 } });
	a.system.attributes.mp.value = 5;
	sp.update = async () => assert.fail("não devia gravar");
	await sp.changePrepared(1);
	assert.equal(a.system.attributes.mp.value, 5);
});

test("paralisado (p. 239): For e Des efetivas 0; CA fixa também vira 5 + tamanho", () => {
	const a = makeActor({ abilities: { str: 16, dex: 14 }, statuses: ["paralisado"] });
	assert.equal(a.system.abilities.str.mod, -5);
	assert.equal(a.system.abilities.dex.mod, -5);
	const b = makeActor({ size: "sm", statuses: ["paralisado"] });
	b.system.attributes.ac.calc = "flat";
	b.system.attributes.ac.flat = 17;
	b.prepareDerivedData();
	assert.equal(b.system.attributes.ac.value, 5 + 1, "Pequeno paralisado com CA fixa 17 → 6");
	const c = makeActor({ statuses: ["abalado"] });
	c.system.attributes.ac.calc = "flat";
	c.system.attributes.ac.flat = 17;
	c.prepareDerivedData();
	assert.equal(c.system.attributes.ac.value, 17 + (c.system.attributes.conditionMods.ac || 0));
});

test("Fintar parte do total de Enganação (com o bônus manual da perícia)", () => {
	const a = makeActor({ abilities: { cha: 14, int: 16 } });
	const eng = a.system.skills.eng;
	eng.total += 2; // prepareData soma o bônus manual (flags.trpg.eng.skill-bonus) ao total mostrado na ficha
	assert.equal(a.getManeuver("fintar").total, eng.total, "mesmo atributo (Car) = mesmo total da perícia");
	a.flags.trpg.maneuvers = { fintar: { ability: "int" } };
	assert.equal(a.getManeuver("fintar").total, eng.total - 2 + 3, "trocar Car (+2) por Int (+3) troca só o atributo");
});

test("pergaminho: criado direto da magia (sem compêndio), nome escapado no texto", async () => {
	const scroll = await Item5e.createScrollFromSpell({ name: "Bola <b>de</b> Fogo", img: "x.svg", type: "spell", system: { level: 3, description: { value: "<p>6d6</p>" }, damage: { parts: [["6d6", "fire"]] } } });
	assert.equal(scroll.type, "consumable");
	assert.equal(scroll.system.consumableType, "scroll");
	assert.equal(scroll.system.level, 3);
	assert.match(scroll.system.description.value, /Bola &lt;b&gt;de&lt;\/b&gt; Fogo/);
	assert.match(scroll.system.description.value, /6d6/);
});

test("pergaminho usa regras de magia: CD 10 + círculo + atributo, ½ nível no dano, raio com Des", async () => {
	const data = await Item5e.createScrollFromSpell({ name: "Raio", type: "spell", flags: { trpg: {} }, system: { level: 3, actionType: "rsak", ability: "cha", save: { ability: "ref", scaling: "spell" }, damage: { parts: [["1d6", "fire"]] } } });
	assert.equal(data.flags.trpg.scrollSpell, true);
	assert.equal(data.flags.trpg.scrollLevel, 3, "círculo também na flag (consumível não tem campo level)");
	const a = makeActor({ level: 6, abilities: { int: 18, dex: 14, cha: 10 } });
	a.system.attributes.spellcasting = "int";
	const sc = makeItem(a, { type: "consumable", flags: data.flags, system: data.system });
	assert.equal(sc.isSpellScroll, true);
	assert.equal(sc.abilityMod, "dex", "raio = Des, mesmo com outro atributo salvo");
	sc.labels = {};
	assert.equal(sc.getSaveDC(), 10 + 3 + a.system.abilities.int.mod);
});

test("magia que também consome PM por recurso vinculado paga sobre o PM que sobrou", () => {
	const a = makeActor({ classes: [] });
	a.type = "npc";
	a.system.attributes.mp = { value: 5, temp: 0 };
	const s = makeItem(a, { type: "spell", system: { level: 3 } });
	const u = s._getSpellCastUpdates({ value: 3, temp: 0 }); // o uso já gastou 2
	assert.equal(u.actorUpdates["system.attributes.mp.value"], 0);
	assert.equal(s._getSpellCastUpdates({ value: 1, temp: 0 }), false, "3 + 2 com 3 PM: não lança");
});

test("descanso não reprepara truque que ficou grátis; pergaminho com atributo Nenhum usa Int", async () => {
	const a = makeActor({ abilities: { int: 18 }, classes: [{ levels: 5, bab: "med", spellcasting: { progression: "full", ability: "int" } }] });
	const cls = a.items.find((i) => i.type === "class");
	cls.flags = { trpg: { castingMode: "prepared" } };
	const truque = makeItem(a, { type: "spell", flags: { trpg: { classId: cls.id, preparedCount: 2, preparedPlanned: 2 } }, system: { level: 0 } });
	const raio = makeItem(a, { type: "spell", flags: { trpg: { classId: cls.id, preparedCount: 1, preparedPlanned: 1 } }, system: { level: 1 } });
	a.items.push(truque, raio);
	const plan = a._preparedSpellPlan();
	assert.deepEqual(plan.spells.map((x) => x.id), [raio.id]);
	assert.deepEqual(plan.free.map((x) => x.id), [truque.id]);
	assert.equal(plan.cost, 1);
	a.system.attributes.spellcasting = "";
	const data = await Item5e.createScrollFromSpell({ name: "B", type: "spell", flags: {}, system: { level: 3, actionType: "save", save: { ability: "ref", scaling: "spell" } } });
	const sc = makeItem(a, { type: "consumable", flags: data.flags, system: data.system });
	sc.labels = {};
	assert.equal(sc.getSaveDC(), 10 + 3 + 4);
});

test("raio de magia com outro atributo salvo continua usando Des no ataque", () => {
	const a = makeActor();
	const ray = makeItem(a, { type: "spell", system: { level: 1, actionType: "rsak", ability: "cha" } });
	assert.equal(ray.abilityMod, "dex");
});

test("metamagia acrescentada depois de preparar: lançar a cópia cobra só a diferença", () => {
	const a = makeActor({ classes: [{ levels: 5, bab: "med", spellcasting: { progression: "full", ability: "wis" } }] });
	const cls = a.items.find((i) => i.type === "class");
	cls.flags = { trpg: { castingMode: "prepared" } };
	a.system.attributes.mp = { value: 10, temp: 0 };
	// preparada por 3 PM (3º círculo); depois ganhou Maximizada (+3) → custa 6
	const s = makeItem(a, { type: "spell", flags: { trpg: { classId: cls.id, preparedCount: 1, preparedCosts: [3], metamagics: { m: { name: "Maximizada", pm: 3 } } } }, system: { level: 3 } });
	const u = s._getSpellCastUpdates();
	assert.equal(u.actorUpdates["system.attributes.mp.value"], 7, "paga 3 de diferença");
	assert.deepEqual(u.itemUpdates["flags.trpg.preparedCosts"], []);
	a.system.attributes.mp = { value: 2, temp: 0 };
	assert.equal(s._getSpellCastUpdates(), false, "sem PM para a diferença: bloqueia");
	// cópia antiga sem registro de custo vale o custo atual (não cobra nada a mais)
	const old = makeItem(a, { type: "spell", flags: { trpg: { classId: cls.id, preparedCount: 1 } }, system: { level: 3 } });
	assert.deepEqual(old._getSpellCastUpdates().actorUpdates, {});
});

test("NPC sem classe (ex.: dragão) lança magia pagando PM, sem preparar", () => {
	const npc = makeActor({ classes: [] });
	npc.type = "npc";
	const sopro = makeItem(npc, { type: "spell", system: { level: 2, preparation: { mode: "prepared" } } });
	assert.equal(sopro.castingMode, "spontaneous");
	const escolhida = makeItem(npc, { type: "spell", flags: { trpg: { castingMode: "prepared" } }, system: { level: 2 } });
	assert.equal(escolhida.castingMode, "prepared", "se o mestre marcar preparada na magia, vale a escolha");
	const pj = makeActor();
	assert.equal(makeItem(pj, { type: "spell", system: { level: 1, preparation: { mode: "prepared" } } }).castingMode, "prepared");
});

test("PV negativos: dano passa de 0; cura volta do negativo", async () => {
	const a = makeActor();
	a.system.attributes.hp = { value: 30, max: 30, temp: 0, tempmax: 0 };
	let upd;
	a.update = async (u) => { upd = u; a.system.attributes.hp.value = u["system.attributes.hp.value"]; return a; };
	await a.applyDamage(45);
	assert.equal(upd["system.attributes.hp.value"], -15);
	await a.applyDamage(-10); // cura 10
	assert.equal(upd["system.attributes.hp.value"], -5);
	await a.applyDamage(-100);
	assert.equal(upd["system.attributes.hp.value"], 30, "cura não passa do máximo");
});

test("moedas: Converter para no TO", async () => {
	const a = makeActor();
	a.system.currency = { cp: 125, sp: 9, gp: 30, pp: 0 };
	let updated;
	a.update = (u) => (updated = u);
	await a.convertCurrency();
	assert.deepEqual(updated["system.currency"], { cp: 5, sp: 1, gp: 32, pp: 0 });
});

test("manobra: BBA + For + tamanho (Grande +4) + bônus geral + próprio − níveis negativos", () => {
	const a = makeActor({ abilities: { str: 16 }, size: "lg", flags: { maneuvers: { general: 2, agarrar: { bonus: 4 } }, negativeLevels: 1 } });
	const m = a.getManeuver("agarrar");
	assert.equal(m.bab, a.system.attributes.bab.total);
	assert.equal(m.total, a.system.attributes.bab.total + 3 + 4 + 2 + 4 - 1);
	assert.equal(a.getManeuver("derrubar").total, a.system.attributes.bab.total + 3 + 4 + 2 - 1);
});

test("manobra: atributo trocável (Destreza) e Pequeno −4", () => {
	const a = makeActor({ abilities: { str: 10, dex: 18 }, size: "sm", flags: { maneuvers: { desarmar: { ability: "dex" } } } });
	assert.equal(a.getManeuver("desarmar").total, a.system.attributes.bab.total + 4 - 4);
});

test("fintar: Enganação com atributo trocável", () => {
	const a = makeActor({ abilities: { cha: 14, int: 18 }, flags: { maneuvers: { fintar: { ability: "int" } } } });
	const m = a.getManeuver("fintar");
	assert.equal(m.isFeint, true);
	assert.equal(m.total, 4 + a.system.skills.eng.prof);
});

test("condicionais: filtra por alvo e marca os 'sempre ativos'", () => {
	const a = makeActor({
		flags: {
			conditionals: [
				{ id: "1", name: "Contra veneno", value: "+2", target: "save.fortitude" },
				{ id: "2", name: "Bênção", value: "1", target: "all", always: true },
				{ id: "3", name: "Agarrar Aprimorado", value: "+4", target: "maneuver.agarrar" },
				{ id: "4", name: "Vazio", value: "", target: "all" },
			],
		},
	});
	assert.deepEqual(a.getConditionals(["all", "save", "save.fortitude"]).map((c) => c.id), ["1", "2"]);
	assert.deepEqual(a.getConditionals(["all", "save", "save.will"]).map((c) => c.id), ["2"]);
	assert.equal(a.getConditionals(["all"]).find((c) => c.id === "2").active, true);
	assert.deepEqual(a.getConditionals(["all", "maneuver", "maneuver.agarrar"]).map((c) => c.id), ["2", "3"]);
});

test("rolagem personalizada tipo perícia: treinada = nível + 3 + mod + bônus", () => {
	const a = makeActor({ abilities: { wis: 14 } });
	assert.equal(a.getCustomRollTotal({ ability: "wis", trained: true, bonus: "2" }), 2 + 5 + 3 + 2);
	assert.equal(a.getCustomRollTotal({ ability: "wis", trained: false }), 2 + 2);
});

test("fórmula livre: variáveis em português", () => {
	const a = makeActor({ abilities: { str: 16, cha: 12 } });
	const d = a.getPortugueseRollData();
	assert.deepEqual([d.for, d.car, d.nivel, d.meionivel, d.bba], [3, 1, 5, 2, a.system.attributes.bab.total]);
});

test("condicionais guardados como objeto por id (formato do formulário) também funcionam", () => {
	const a = makeActor({ flags: { conditionals: { abc: { name: "Foco", value: "+1", target: "attack", sort: 2 }, xyz: { name: "Fé", value: "2", target: "attack", sort: 1 } } } });
	assert.deepEqual(a.getConditionals(["all", "attack"]).map((c) => c.id), ["xyz", "abc"]);
});

test("lançar espontânea: paga PM (círculo + metamagia), temporários primeiro; sem PM bloqueia", () => {
	const a = makeActor({ classes: [{ levels: 5, bab: "med", spellcasting: { progression: "full", ability: "cha" } }] });
	const cls = a.items.find((i) => i.type === "class");
	cls.flags = { trpg: { castingMode: "spontaneous" } };
	a.system.attributes.mp = { value: 5, temp: 1, max: 10, tempmax: 0 };
	const s = makeItem(a, { type: "spell", flags: { trpg: { classId: cls.id, metamagicPM: 1 } }, system: { level: 2, actionType: "save" } });
	assert.equal(s.castingMode, "spontaneous");
	const u = s._getSpellCastUpdates();
	assert.deepEqual(u.actorUpdates, { "system.attributes.mp.value": 3, "system.attributes.mp.temp": 0 });
	a.system.attributes.mp = { value: 1, temp: 0 };
	assert.equal(s._getSpellCastUpdates(), false);
});

test("lançar preparada: gasta 1 cópia, sem PM; sem cópia bloqueia", () => {
	const a = makeActor({ classes: [{ levels: 5, bab: "med", spellcasting: { progression: "full", ability: "wis" } }] });
	const cls = a.items.find((i) => i.type === "class");
	cls.flags = { trpg: { castingMode: "prepared" } };
	const s = makeItem(a, { type: "spell", flags: { trpg: { classId: cls.id, preparedCount: 2 } }, system: { level: 1, actionType: "heal" } });
	const u = s._getSpellCastUpdates();
	assert.deepEqual(u.itemUpdates, { "flags.trpg.preparedCount": 1, "flags.trpg.preparedCosts": [1] });
	assert.deepEqual(u.actorUpdates, {});
	s.flags.trpg.preparedCount = 0;
	assert.equal(s._getSpellCastUpdates(), false);
});

test("truque (nível 0) sem metamagia: grátis e à vontade", () => {
	const a = makeActor();
	const s = makeItem(a, { type: "spell", system: { level: 0, actionType: "rsak" } });
	assert.equal(s._getSpellCastUpdates(), null);
});

test("preparar cópia: cobra PM e conta; desfazer não devolve PM", async () => {
	const a = makeActor();
	a.system.attributes.mp = { value: 4, temp: 0 };
	let actorUpd, itemUpd;
	a.update = async (u) => { actorUpd = u; Object.assign(a.system.attributes.mp, { value: u["system.attributes.mp.value"], temp: u["system.attributes.mp.temp"] }); };
	const s = makeItem(a, { type: "spell", flags: { trpg: { castingMode: "prepared" } }, system: { level: 3 } });
	s.update = async (u) => { itemUpd = u; s.flags.trpg.preparedCount = u["flags.trpg.preparedCount"]; };
	await s.changePrepared(1);
	assert.equal(a.system.attributes.mp.value, 1);
	assert.equal(itemUpd["flags.trpg.preparedCount"], 1);
	actorUpd = null;
	await s.changePrepared(1); // só 1 PM: não prepara
	assert.equal(s.preparedCount, 1);
	await s.changePrepared(-1);
	assert.equal(s.preparedCount, 0);
	assert.equal(actorUpd, null);
});

test("descanso: plano de repreparação soma cópias e PM; recursos extras com ↻ voltam ao máximo", () => {
	const a = makeActor({ flags: { extraResources: { g: { name: "Golpe Divino", value: 1, max: 5, lr: true }, h: { name: "Outro", value: 0, max: 3, lr: false } } } });
	const s1 = makeItem(a, { type: "spell", flags: { trpg: { castingMode: "prepared", preparedPlanned: 3 } }, system: { level: 1 } });
	const s2 = makeItem(a, { type: "spell", flags: { trpg: { castingMode: "prepared", preparedPlanned: 1, metamagicPM: 2 } }, system: { level: 2 } });
	const s3 = makeItem(a, { type: "spell", flags: { trpg: { castingMode: "spontaneous", preparedPlanned: 5 } }, system: { level: 1 } });
	a.items.push(s1, s2, s3);
	const plan = a._preparedSpellPlan();
	assert.equal(plan.copies, 4);
	assert.equal(plan.cost, 3 * 1 + 1 * 4);
	const upd = a._getRestResourceRecovery({ recoverShortRestResources: false, recoverLongRestResources: true });
	assert.equal(upd["flags.trpg.extraResources.g.value"], 5);
	assert.equal(upd["flags.trpg.extraResources.h.value"], undefined);
});

test("poder que gasta recurso extra: desconta; sem saldo bloqueia", () => {
	const a = makeActor({ flags: { extraResources: { g: { name: "Golpe Divino", value: 2, max: 5 } } } });
	const feat = makeItem(a, { type: "feat", system: { consume: { type: "resource", target: "extra.g", amount: 1 } } });
	const actorUpdates = {};
	assert.notEqual(feat._handleConsumeResource({}, actorUpdates, {}), false);
	assert.equal(actorUpdates["flags.trpg.extraResources.g.value"], 1);
	a.flags.trpg.extraResources.g.value = 0;
	assert.equal(feat._handleConsumeResource({}, {}, {}), false);
	a.system.resources.primary = { label: "Ki", value: 3, max: 3 };
	const feat2 = makeItem(a, { type: "feat", system: { consume: { type: "resource", target: "primary", amount: 2 } } });
	const up2 = {};
	feat2._handleConsumeResource({}, up2, {});
	assert.equal(up2["system.resources.primary.value"], 1);
});

test("magia sem classe escolhida segue a única classe conjuradora (Bardo espontâneo, Mago prepara)", () => {
	const spell = { type: "spell", name: "Raio", system: { level: 1 } };
	const bardo = makeActor({ classes: [], items: [{ type: "class", name: "Bardo", system: { levels: 5 }, flags: { trpg: { castingMode: "spontaneous" } } }, spell] });
	assert.equal(bardo.items.find((i) => i.type === "spell").castingMode, "spontaneous");
	// classe do compêndio sem o campo preenchido: pelo nome
	const mago = makeActor({ classes: [], items: [{ type: "class", name: "Mago", system: { levels: 5 } }, spell] });
	assert.equal(mago.items.find((i) => i.type === "spell").castingMode, "prepared");
	const feit = makeActor({ classes: [], items: [{ type: "class", name: "Feiticeiro", system: { levels: 5 } }, spell] });
	assert.equal(feit.items.find((i) => i.type === "spell").castingMode, "spontaneous");
	// duas classes conjuradoras: não escolhe sozinho (a magia decide)
	const multi = makeActor({ classes: [], items: [{ type: "class", name: "Mago", system: { levels: 3 } }, { type: "class", name: "Bardo", system: { levels: 2 } }, { ...spell, flags: { trpg: { castingMode: "spontaneous" } } }] });
	const s = multi.items.find((i) => i.type === "spell");
	assert.equal(s.spellClassAuto, null);
	assert.equal(s.castingMode, "spontaneous");
	// classe escolhida na magia continua mandando
	const m2 = makeActor({ classes: [], items: [{ id: "cM", type: "class", name: "Mago", system: { levels: 3 } }, { id: "cB", type: "class", name: "Bardo", system: { levels: 2 } }, { ...spell, flags: { trpg: { classId: "cB" } } }] });
	assert.equal(m2.items.find((i) => i.type === "spell").castingMode, "spontaneous");
});

test("cópia paga quando a magia era preparada: espontânea usa a cópia sem cobrar PM; descanso apaga a sobra", () => {
	const spell = { id: "sp1", type: "spell", name: "Raio", system: { level: 1 }, flags: { trpg: { preparedCount: 1, preparedPlanned: 1, preparedCosts: [1] } } };
	const a = makeActor({ classes: [], items: [{ type: "class", name: "Bardo", system: { levels: 5 }, flags: { trpg: { castingMode: "spontaneous" } } }, spell] });
	a.system.attributes.mp = { value: 10, max: 10, temp: 0 };
	const s = a.items.find((i) => i.type === "spell");
	assert.equal(s.castingMode, "spontaneous");
	const up = s._getSpellCastUpdates();
	assert.deepEqual(up.actorUpdates, {}, "não cobra PM de novo");
	assert.equal(up.itemUpdates["flags.trpg.preparedCount"], 0, "gasta a cópia paga");
	// descanso: a sobra (cópia/plano antigos) é apagada, sem entrar no repreparo
	const plan = a._preparedSpellPlan();
	assert.deepEqual(plan.stale.map((x) => x.id), ["sp1"]);
	assert.equal(plan.copies, 0);
	// sem cópias: espontânea volta a cobrar PM
	s.flags.trpg.preparedCount = 0;
	const up2 = s._getSpellCastUpdates();
	assert.equal(up2.actorUpdates["system.attributes.mp.value"], 9);
});

test("dois danos quase simultâneos somam (nenhum se perde)", async () => {
	const a = makeActor();
	a.system.attributes.hp = { value: 30, max: 30, temp: 5, tempmax: 0 };
	a.update = async (d) => { await new Promise((r) => setTimeout(r, 5)); a.system.attributes.hp.value = d["system.attributes.hp.value"]; a.system.attributes.hp.temp = d["system.attributes.hp.temp"]; return a; };
	await Promise.all([a.applyDamage(8), a.applyDamage(6), a.applyDamage(4, -1)]);
	assert.equal(a.system.attributes.hp.temp, 0);
	assert.equal(a.system.attributes.hp.value, 25);
});

test("PV negativos de NPC: aviso só para o mestre; de personagem: público", () => {
	const old = { CM: foundry.documents.ChatMessage, users: game.users };
	const out = [];
	foundry.documents.ChatMessage = { create: async (d) => out.push(d), getSpeaker: () => ({}) };
	game.users = [{ id: "gm", isGM: true }, { id: "p", isGM: false }];
	const a = makeActor();
	a.name = "X";
	Object.defineProperty(a, "hasPlayerOwner", { value: false, writable: true });
	a._announceHpState({ state: "negativo", deathAt: -10 }, -3);
	a.hasPlayerOwner = true;
	a._announceHpState({ state: "negativo", deathAt: -10 }, -3);
	foundry.documents.ChatMessage = old.CM; game.users = old.users;
	assert.deepEqual(out[0].whisper, ["gm"]);
	assert.ok(!out[1].whisper);
});
