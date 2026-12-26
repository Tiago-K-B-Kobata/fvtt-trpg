// O plano vira itens e campos da ficha: criar, subir e desfazer sem perder o que o jogador mexeu à mão.
import { test } from "node:test";
import assert from "node:assert/strict";
import { F, P, ELITE, TRPG, add, apply, blank, check, hero, item, lib, live, lv, systemFor, template, view } from "./helpers/ficha.mjs";

test("clérigo anão de 1º nível: classe, traços, habilidades, talentos, magias e campos da ficha", () => {
	const plan = add(P.newPlan({ race: { id: "anao" }, abilities: { ...ELITE, wis: 16 }, alignment: "lg", deity: "khalmyr" }),
		lv("clerigo", { feats: [{ id: "vitalidade" }], skills: ["cur", "conRel"], picks: { devoto: ["khalmyr"], "canalizar-energia": ["positiva"] }, spells: ["abencoar-agua"], cantrips: [] }));
	const doc = apply(blank(), plan);
	const a = check(doc, plan, "clérigo");
	assert.equal(doc.system.details.race, "Anão");
	assert.equal(doc.flags.trpg.deity, "Khalmyr");
	assert.equal(doc.system.details.alignment, "Leal e Bondoso");
	assert.equal(doc.system.attributes.movement.walk, 6);
	assert.equal(doc.system.attributes.senses.darkvision, 18);
	assert.deepEqual([...doc.system.traits.armorProf.value].sort(), ["hvy", "lgt", "med", "shl"]);
	assert.deepEqual(doc.system.traits.weaponProf.value, ["sim"]);
	assert.ok(doc.system.traits.languages.value.includes("dwarvish"));
	assert.equal(doc.system.attributes.hp.value, doc.system.attributes.hp.max, "começa com PV cheios");
	assert.equal(item(doc, "class:clerigo").system.spellcasting.ability, "wis");
	assert.equal(item(doc, "class:clerigo").flags.trpg.castingMode, "prepared");
	assert.equal(item(doc, "trait:passo-firme").flags.trpg.featCategory, "racial");
	const canal = item(doc, "feature:clerigo/canalizar-energia");
	assert.match(canal.name, /Canalizar energia/);
	assert.match(canal.system.description.value, /Cura criaturas vivas/, "traz o texto da opção escolhida");
	assert.equal(canal.system.uses.per, "day");
	const spell = item(doc, "spell:clerigo/abencoar-agua");
	assert.equal(spell.system.spellList, "divina");
	const s = a.items.get(spell._id);
	assert.equal(s.spellClass.name, "Clérigo", "a magia acha a classe pelo código do livro");
	assert.equal(s.castingMode, "prepared");
	assert.ok(doc.items.every((i) => i.flags.trpg.livro?.book || i.type === "spell"), "todo item diz de que livro veio");
});

test("subir de nível soma só a diferença: PV digitado, dano sofrido e texto mudado à mão ficam", () => {
	const one = add(hero(), lv("barbaro"));
	let doc = apply(blank(), one);
	doc.system.attributes.hp.max += 5; // o mestre deu 5 PV
	doc.system.attributes.hp.value = 7;
	const rage = item(doc, "feature:barbaro/furia");
	rage.system.description.value = "<p>minha versão</p>";
	rage.name = "Ira do Norte";
	rage.system.uses.value = 0;
	const before = structuredClone(doc);
	const four = add(one, lv("barbaro"), lv("barbaro"), lv("barbaro"));
	const gain = P.planState(four, lib).hp - P.planState(one, lib).hp;
	doc = apply(doc, four);
	assert.equal(doc.system.attributes.hp.max, before.system.attributes.hp.max + gain);
	assert.equal(doc.system.attributes.hp.value, 7 + gain);
	const now = item(doc, "feature:barbaro/furia");
	assert.equal(now.system.description.value, "<p>minha versão</p>");
	assert.equal(now.name, "Ira do Norte");
	assert.equal(now.system.uses.value, 1, "ganhou 1 uso por dia no 4º nível");
	assert.deepEqual(view(apply(doc, one)), view(before), "desfazer volta ao que era, com as mudanças do jogador");
});

test("item do plano que o jogador apagou não volta ao subir de nível", () => {
	const one = add(hero(), lv("barbaro"));
	const doc = apply(blank(), one);
	doc.items = doc.items.filter((i) => i.flags.trpg.plan !== "feature:barbaro/analfabetismo");
	const up = apply(doc, add(one, lv("barbaro")));
	assert.equal(item(up, "feature:barbaro/analfabetismo"), undefined);
	assert.ok(item(up, "feature:barbaro/furia"));
});

test("equipamento e itens próprios não são tocados por subir nem desfazer", () => {
	const one = add(hero(), lv("guerreiro"));
	const doc = apply(blank(), one);
	doc.items.push({ _id: "meu", name: "Espada do avô", type: "weapon", flags: { trpg: {} }, system: systemFor("weapon", template.Item) });
	const up = apply(doc, add(one, lv("guerreiro")));
	const down = apply(up, one);
	for (const d of [up, down]) assert.ok(d.items.some((i) => i._id === "meu"));
});

test("desfazer com pouco PV não derruba o personagem", () => {
	const one = add(hero(), lv("guerreiro"));
	const two = add(one, lv("guerreiro"));
	const doc = apply(blank(), two);
	doc.system.attributes.hp.value = 3;
	assert.equal(apply(doc, one).system.attributes.hp.value, 1);
	doc.system.attributes.hp.value = -4;
	assert.equal(apply(doc, one).system.attributes.hp.value, -4, "quem já estava caído continua como estava");
});

test("nível em branco conta no nível da ficha, sem PV nem BBA", () => {
	const plan = add(hero(), lv("guerreiro"), lv(null), lv(null));
	const doc = apply(blank(), plan);
	check(doc, plan, "ND +2");
	assert.equal(item(doc, "class:em-branco").system.levels, 2);
	assert.equal(item(apply(doc, add(hero(), lv("guerreiro"))), "class:em-branco"), undefined);
});

test("PM separados: cada magia paga da própria classe, e o descanso recupera todas", async () => {
	const plan = add(hero({ abilities: { ...ELITE, int: 16, wis: 14, cha: 14 } }), lv("bardo", { spells: ["armadura-arcana"] }), lv("bardo"), lv("feiticeiro", { spells: ["misseis-magicos"] }));
	const doc = apply(blank(), plan);
	const a = check(doc, plan, "bardo/feiticeiro");
	assert.equal(doc.flags.trpg.mpClass, "bardo");
	const missile = a.items.get(item(doc, "spell:feiticeiro/misseis-magicos")._id);
	const cost = missile.spellCostPM;
	const pay = missile._getSpellCastUpdates();
	assert.deepEqual(pay.actorUpdates, { "flags.trpg.mp.feiticeiro.value": a.mpPool("feiticeiro").max - cost });
	const song = a.items.get(item(doc, "spell:bardo/armadura-arcana")._id);
	assert.equal(song._getSpellCastUpdates().actorUpdates["system.attributes.mp.value"], a.mpPool("bardo").max - 1);
	a.flags.trpg.mp.feiticeiro.value = 0;
	const { updates } = a._getRestMagicPointRecovery();
	assert.equal(updates["flags.trpg.mp.feiticeiro.value"], a.mpPool("feiticeiro").max, "recupera tudo, como a principal (Básico p. 145)");
});

test("a classe que ganhou PM primeiro continua dona da reserva principal", () => {
	const plan = add(hero({ abilities: { ...ELITE, wis: 16 } }), lv("paladino", { picks: {} }), lv("paladino"), lv("paladino"), lv("clerigo"), lv("paladino"), lv("paladino", { picks: { "bencao-justica": ["magias"] } }));
	const s = P.planState(plan, lib);
	assert.equal(Object.keys(s.mp)[0], "clerigo");
});

test("bônus de escolha caem na perícia, na energia e na arma escolhidas", () => {
	const plan = add(hero(), lv("guerreiro", { skills: ["ath"], feats: [{ id: "foco-em-pericia", choice: "ath" }], raceFeats: { "race-feats": [{ id: "foco-em-arma", choice: "Espada Longa" }] } }), lv("guerreiro"), lv("guerreiro", { feats: [{ id: "resistencia-a-energia", choice: "fire" }] }));
	const doc = apply(blank(), plan);
	const a = live(doc);
	const plain = live(apply(blank(), add(hero(), lv("guerreiro", { skills: ["ath"] }), lv("guerreiro"), lv("guerreiro"))));
	assert.equal(a.system.skills.ath.total - plain.system.skills.ath.total, 4);
	assert.match(a.getEnergyResistance(), /fogo 2/);
	assert.ok(doc.items.some((i) => i.name === "Foco em Perícia (Atletismo)"));
	assert.ok(doc.items.some((i) => i.name === "Foco em Arma (Espada Longa)"));
});

test("talento repetido de uso diário vira um item só, com mais usos", () => {
	const plan = add(hero(), lv("guerreiro", { feats: [{ id: "surto-heroico" }] }), lv("guerreiro"), lv("guerreiro", { feats: [{ id: "surto-heroico" }] }));
	const doc = apply(blank(), plan);
	const list = doc.items.filter((i) => i.name.startsWith("Surto Heroico"));
	assert.equal(list.length, 1);
	assert.equal(live(doc).items.get(list[0]._id).system.uses.max, 2);
	assert.equal(live(apply(doc, add(hero(), plan.levels[0]))).items.get(list[0]._id).system.uses.max, 1);
});

test("fórmulas com nível da classe: fúria, cura do monge e sopro", () => {
	const plan = add(hero({ abilities: { ...ELITE, wis: 14 } }), ...Array(8).fill(lv("monge")), ...Array(4).fill(lv("barbaro")));
	const doc = apply(blank(), plan);
	const a = live(doc);
	assert.equal(a.items.get(item(doc, "feature:barbaro/furia")._id).system.uses.max, 2);
	const heal = a.items.get(item(doc, "feature:monge/integridade-corporal")._id);
	assert.equal(heal.system.actionType, "heal");
	assert.equal(heal.getRollData().classe, 8);
});

test("ataques naturais viram armas prontas", () => {
	const mino = apply(blank(), add(P.newPlan({ race: { id: "minotauro" }, abilities: ELITE, alignment: "tn" }), lv("guerreiro")));
	const horns = item(mino, "attack:trait/chifres/chifres");
	assert.deepEqual([horns.type, horns.system.weaponType, horns.system.damage.parts[0], horns.system.equipped], ["weapon", "natural", ["1d6", "piercing"], true]);
	const plan = add(hero(), ...Array(4).fill(lv("monge")));
	const monk = apply(blank(), plan);
	assert.equal(item(monk, "attack:desarmado").system.damage.parts[0][0], "1d8");
	assert.equal(item(apply(monk, add(hero(), lv("monge"))), "attack:desarmado").system.damage.parts[0][0], "1d6");
});

test("todo tipo de ação e unidade gravados existem no sistema", () => {
	for (const cls of lib.classes) {
		let p = hero();
		for (let i = 0; i < 20; i++) p = P.fillLevel(P.withLevel(p, lv(cls.id)), lib);
		for (const i of F.planItems(p, lib)) {
			const s = i.system;
			if (s.actionType) assert.ok(TRPG.itemActionTypes[s.actionType], `${i.name}: ação ${s.actionType}`);
			if (s.activation?.type) assert.ok(TRPG.abilityActivationTypes[s.activation.type], `${i.name}: ativação ${s.activation.type}`);
			if (s.uses?.per) assert.ok(TRPG.limitedUsePeriods[s.uses.per], `${i.name}: uso por ${s.uses.per}`);
			if (s.duration?.units) assert.ok(TRPG.timePeriods[s.duration.units], `${i.name}: duração ${s.duration.units}`);
			for (const [, type] of s.damage?.parts ?? []) assert.ok(!type || TRPG.damageTypes[type] || TRPG.healingTypes[type], `${i.name}: dano ${type}`);
			assert.ok(i.name && !/undefined|\[object|NaN/.test(JSON.stringify(i)), i.name);
		}
	}
});

test("Acuidade, margem de ameaça e bônus presos ao tipo de arma ou armadura", async () => {
	const { critThreshold } = await import("../module/efeitos.js");
	const base = add(hero({ abilities: { str: 10, dex: 18, con: 12, int: 14, wis: 10, cha: 8 }, race: { id: "humano", picks: ["dex", "con"] } }), lv("swashbuckler", { feats: [{ id: "acuidade-com-arma" }], raceFeats: { "race-feats": [{ id: "acerto-critico-aprimorado", choice: "Florete" }, { id: "mestre-em-arma", choice: "Florete" }] } }), lv("swashbuckler"), lv("swashbuckler", { feats: [{ id: "foco-em-armadura", choice: "Couro" }] }));
	const doc = apply(blank(), base);
	const gear = (name, type, system) => doc.items.push({ _id: name, name, type, flags: { trpg: {} }, system: { ...systemFor(type, template.Item), ...system } });
	gear("Florete +1", "weapon", { equipped: true, actionType: "mwak", weaponType: "martialM", properties: { lgt: true }, critical: { threshold: 18, multiplier: 2 } });
	gear("Machado", "weapon", { equipped: true, actionType: "mwak", weaponType: "martialM", properties: { two: true }, critical: { threshold: 20, multiplier: 3 } });
	const rapier = (a) => a.items.get("Florete +1");
	let a = live(doc);
	assert.equal(rapier(a).abilityMod, "dex");
	assert.equal(a.items.get("Machado").abilityMod, "str", "arma pesada continua com Força");
	assert.equal(critThreshold(a, rapier(a)), 21 - (3 * 2 + 1), "dobra 18-20 e depois soma 1");
	assert.equal(critThreshold(a, a.items.get("Machado")), 20);
	const before = a.system.attributes.ac.value;
	gear("Couro", "equipment", { equipped: true, armor: { type: "light", value: 2, dex: 8 } });
	a = live(doc);
	assert.equal(a.system.attributes.ac.book - live({ ...doc, items: doc.items.filter((i) => i.name !== "Couro") }).system.attributes.ac.book, 1);
	assert.ok(a.system.attributes.ac.value > before);
});

test("repreparar no descanso cobra cada magia da reserva da classe dela", async () => {
	const plan = add(hero({ abilities: { ...ELITE, int: 16, wis: 16 } }), lv("mago", { spells: ["armadura-arcana"] }), lv("clerigo", { spells: ["abencoar-agua"], picks: { devoto: ["khalmyr"] } }));
	const doc = apply(blank(), plan);
	for (const k of ["spell:mago/armadura-arcana", "spell:clerigo/abencoar-agua"]) item(doc, k).flags.trpg.preparedPlanned = 1;
	const a = live(doc);
	const saved = {};
	a.update = async (u) => Object.assign(saved, u);
	a.updateEmbeddedDocuments = async (_t, list) => { saved.items = list; };
	await a._restPrepareSpells(a._preparedSpellPlan(), true, false);
	assert.equal(saved["system.attributes.mp.value"], a.mpPool("mago").max - 1);
	assert.equal(saved["flags.trpg.mp.clerigo.value"], a.mpPool("clerigo").max - 1);
	assert.deepEqual(saved.items.map((i) => i["flags.trpg.preparedCount"]), [1, 1]);
});

test("applyPlan grava itens antes do plano e, se rodar de novo, não duplica", async () => {
	const plan = add(hero(), lv("guerreiro"), lv("guerreiro"));
	let doc = blank();
	let fail = true;
	const log = [];
	const actor = {
		toObject: () => structuredClone(doc),
		items: { has: (id) => doc.items.some((i) => i._id === id) },
		async createEmbeddedDocuments(_t, list) { log.push("create"); doc = { ...doc, items: [...doc.items, ...list.map((d, i) => ({ ...structuredClone(d), system: { ...systemFor(d.type, template.Item), ...d.system }, _id: `n${doc.items.length + i}` }))] }; },
		async updateEmbeddedDocuments() { log.push("update"); },
		async deleteEmbeddedDocuments() { log.push("delete"); },
		async update(u) { if (fail) throw new Error("queda de conexão"); log.push("actor"); for (const [k, v] of Object.entries(u)) { const ks = k.split("."); const last = ks.pop(); ks.reduce((o, x) => (o[x] ??= {}), doc)[last] = v; } },
	};
	await assert.rejects(F.applyPlan(actor, plan, lib), /conexão/);
	const n = doc.items.length;
	fail = false;
	await F.applyPlan(actor, plan, lib);
	assert.equal(doc.items.length, n);
	assert.deepEqual(log, ["create", "actor"]);
	check(doc, plan, "depois da queda");
});
