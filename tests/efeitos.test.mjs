// Efeitos dos livros na ficha (flags.trpg.fx em itens e efeitos ativos): roda o Actor5e/Item5e reais.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor } from "./helpers/fake-foundry.mjs";
const E = await import("../module/efeitos.js");
const feat = (name, fx, extra = {}) => ({ type: "feat", name, flags: { trpg: { fx, ...extra } } });
const base = (o = {}) => makeActor({ abilities: { str: 14, dex: 14, wis: 14, cha: 16 }, ...o });
const armor = (type, equipped = true) => ({ type: "equipment", name: `Armadura ${type}`, system: { equipped, armor: { type, value: 0, dex: null } } });

test("bônus sempre ativos entram em CA, resistências, perícias, deslocamento e habilidades", () => {
	const a = base();
	const b = base({ items: [feat("Esquiva", [{ target: "ac", value: 1 }]), feat("Fortitude Maior", [{ target: "save.fortitude", value: 2 }]), feat("Graça divina", [{ target: "save", value: "max(0, @car)" }]), feat("Foco", [{ target: "skill.prc", value: 4 }]), feat("Corrida", [{ target: "speed.walk", value: 3 }]), feat("Força", [{ target: "str", value: 4 }])] });
	assert.equal(b.system.attributes.ac.value - a.system.attributes.ac.value, 1);
	assert.equal(b.system.saves.fortitude.save - a.system.saves.fortitude.save, 2 + 3);
	assert.equal(b.system.saves.will.save - a.system.saves.will.save, 3);
	assert.equal(b.system.skills.prc.total - a.system.skills.prc.total, 4);
	assert.equal(b.system.attributes.movement.walk - a.system.attributes.movement.walk, 3);
	assert.equal(b.system.abilities.str.mod - a.system.abilities.str.mod, 2);
	assert.equal(b.system.abilities.str.value, 14, "o valor digitado não muda");
});

test("bônus de situação não entra sozinho: vira caixa marcável na rolagem", () => {
	const a = base(), b = base({ items: [feat("Élfica", [{ target: "save.will", value: 4, when: "contra encantamentos" }])] });
	assert.equal(b.system.saves.will.save, a.system.saves.will.save);
	assert.deepEqual(b.getConditionals(["all", "save", "save.will"]).map((c) => [c.name, c.value, c.active]), [["Élfica: contra encantamentos", "+4", false]]);
	assert.deepEqual(b.getConditionals(["all", "save", "save.reflex"]), []);
});

test("habilidade de ligar só vale ligada; desligada some", () => {
	const rage = (on) => base({ items: [feat("Fúria", [{ target: "ac", value: -2 }, { target: "rd", value: 1 }], { toggle: true, active: on })] });
	assert.equal(rage(true).system.attributes.ac.value - rage(false).system.attributes.ac.value, -2);
	assert.equal(rage(false).getDamageReduction(), "");
	assert.equal(rage(true).getDamageReduction(), "1");
});

test("exigência de armadura: monge perde o sexto sentido de armadura ou escudo; ladino aceita leve", () => {
	const six = feat("Sexto sentido", [{ target: "ac", value: "max(0, @sab)" }], { req: "sem-armadura" });
	const light = feat("X", [{ target: "ac", value: 2 }], { req: "leve" });
	const ac = (items) => base({ items }).system.attributes.ac.value;
	assert.equal(ac([six]) - ac([]), 2);
	for (const t of ["light", "heavy", "shield"]) assert.equal(ac([six, armor(t)]) - ac([armor(t)]), 0, t);
	assert.equal(ac([six, armor("heavy", false)]) - ac([]), 2, "na mochila não conta");
	assert.deepEqual(["light", "medium", "heavy"].map((t) => ac([light, armor(t)]) - ac([armor(t)])), [2, 0, 0]);
});

test("redução de dano: vale a maior; a do bárbaro soma com todas; a digitada continua valendo", () => {
	const rd = (fx, flags) => base({ items: fx.map((f, i) => feat(`F${i}`, [f])), flags }).getDamageReduction();
	assert.equal(rd([{ target: "rd", value: 2 }, { target: "rd", value: 5 }]), "5");
	assert.equal(rd([{ target: "rd", value: 2, stacks: true }, { target: "rd", value: 1 }]), "3");
	assert.equal(rd([{ target: "rd", value: 2, stacks: true }], { rd: "5/adamante" }), "2; 7/adamante");
	assert.equal(rd([], { rd: "5/adamante" }), "5/adamante");
	assert.equal(rd([{ target: "rd", value: 10, unless: "mágica" }]), "10/mágica");
	const re = base({ items: [feat("Fogo", [{ target: "re.fire", value: 5 }, { target: "re.cold", value: "2 + 2 * @tormenta" }])], flags: { re: "ácido 10" } });
	assert.equal(re.getEnergyResistance(), "ácido 10; fogo 5; frio 2");
});

test("errata: magias na mesma característica não somam (vale a maior); talento e magia somam", () => {
	const spell = (v) => feat("Magia", [{ target: "ac", value: v }], { spell: true });
	const ac = (items) => base({ items }).system.attributes.ac.value - base().system.attributes.ac.value;
	assert.equal(ac([spell(4), spell(8)]), 8);
	assert.equal(ac([spell(4), feat("Esquiva", [{ target: "ac", value: 1 }])]), 5);
	assert.equal(ac([spell(4), spell(-2)]), 2, "penalidade de magia continua valendo");
});

test("arma escolhida: Foco em Arma só naquela arma, no rótulo de ataque e no dano", () => {
	const items = [
		{ type: "weapon", name: "Espada longa +1", system: { actionType: "mwak", ability: "str", damage: { parts: [["1d8", "slashing"]] } } },
		{ type: "weapon", name: "Adaga", system: { actionType: "mwak", ability: "str", damage: { parts: [["1d4", "piercing"]] } } },
		feat("Foco em Arma", [{ target: "attack", value: 1, with: "choice" }], { choice: "Espada longa" }),
		feat("Geral", [{ target: "attack.melee", value: 2 }, { target: "damage.melee", value: "1d6", when: "furtivo" }, { target: "damage", value: 1 }]),
	];
	const a = base({ items });
	const [sword, dagger] = a.items.filter((i) => i.type === "weapon");
	assert.equal(E.itemBonus(a, sword, "attack").total, 3);
	assert.equal(E.itemBonus(a, dagger, "attack").total, 2);
	assert.deepEqual(E.itemBonus(a, sword, "damage").formulas, ["1"]);
	assert.deepEqual(E.itemBonus(a, sword, "attack").parts.map((p) => p.source), ["Foco em Arma", "Geral"]);
});

test("de onde vem o número: lista as fontes com o valor calculado", () => {
	const a = base({ items: [feat("Esquiva", [{ target: "ac", value: 1 }]), feat("Sexto sentido", [{ target: "ac", value: "@sab" }])] });
	assert.deepEqual(a.explainBonus(["ac"]), [{ source: "Esquiva", value: 1 }, { source: "Sexto sentido", value: 2 }]);
});

test("nível da classe na fórmula e talentos da Tormenta contados", () => {
	const a = makeActor({ classes: [{ levels: 5, bab: "high" }], items: [feat("Carapaça", [{ target: "ac", value: "1 + floor(@tormenta / 2)" }], { featType: "tormenta" }), feat("Visco", [], { featType: "tormenta" }), feat("Olhos", [], { featType: "tormenta" })] });
	assert.equal(a.explainBonus(["ac"])[0].value, 2);
	const p = makeActor({ classes: [{ levels: 3, bab: "high" }, { levels: 4, bab: "med" }], items: [feat("Classe", [{ target: "ac", value: "@classe" }], { classId: "paladino" })] });
	p.items.filter((i) => i.type === "class")[1].flags = { trpg: { livro: { id: "paladino" } } };
	assert.equal(E.collectEffects(p).sum(["ac"]).total, 4);
});

test("troca de atributo de perícia (Ágil: Atletismo por Destreza)", () => {
	const a = makeActor({ abilities: { str: 8, dex: 18 }, items: [{ type: "feat", name: "Ágil", flags: { trpg: { sets: { ath: "dex" } } } }] });
	assert.equal(a.system.skills.ath.mod, 4);
	assert.equal(makeActor({ abilities: { str: 18, dex: 8 }, items: [{ type: "feat", name: "Ágil", flags: { trpg: { sets: { ath: "dex" } } } }] }).system.skills.ath.mod, 4, "só troca se for melhor (o talento diz “pode”)");
});

test("fórmula estragada em um item não derruba a ficha", () => {
	const a = base({ items: [feat("Quebrado", [{ target: "ac", value: "1 +" }, { target: "save", value: null }, null])] });
	assert.equal(a.system.attributes.ac.value, base().system.attributes.ac.value);
});

test("ataque da ficha: o rótulo já traz o bônus do talento, e a janela oferece as situações", () => {
	const items = [
		{ type: "weapon", name: "Arco longo", system: { actionType: "rwak", ability: "dex", proficient: true, damage: { parts: [["1d8", "piercing"]] } } },
		feat("Tiro Certeiro", [{ target: "attack.ranged", value: 1, when: "alvo a até 9m" }, { target: "damage.ranged", value: 1, when: "alvo a até 9m" }]),
		feat("Foco em Arma", [{ target: "attack", value: 1, with: "choice" }], { choice: "Arco longo" }),
	];
	const a = base({ items });
	const bow = a.items.find((i) => i.type === "weapon");
	const { parts, rollData } = bow.getAttackToHit();
	assert.ok(parts.includes("@bookAttack"));
	assert.equal(rollData.bookAttack, 1);
	assert.deepEqual(E.itemSituational(a, bow, "attack").map((c) => c.name), ["Tiro Certeiro: alvo a até 9m"]);
	assert.deepEqual(E.itemSituational(a, bow, "damage").map((c) => c.value), ["+1"]);
});

test("CD: talento de CD fixo entra em habilidades e magias; por lista só nas da lista", () => {
	const sp = (list) => ({ type: "spell", name: list, system: { level: 1, spellList: list, save: { ability: "will", scaling: "spell" }, preparation: { mode: "prepared" } }, flags: {} });
	const dc = (fx, list) => { const a = makeActor({ abilities: { int: 16 }, classes: [{ levels: 5, bab: "low", spellcasting: { progression: "full", ability: "int" } }], items: [sp(list), feat("Dom", fx)] }); const s = a.items.find((i) => i.type === "spell"); s.getSaveDC(); return s.system.save.dc; };
	assert.equal(dc([{ target: "dc.list.arcana", value: 2 }], "arcana") - dc([], "arcana"), 2);
	assert.equal(dc([{ target: "dc.list.arcana", value: 2 }], "divina") - dc([], "divina"), 0);
	const abl = (fx) => base({ items: [feat("X", fx)] }).system.abilities.cha.dc;
	assert.equal(abl([{ target: "dc.ability", value: 1 }]) - abl([]), 1);
});
