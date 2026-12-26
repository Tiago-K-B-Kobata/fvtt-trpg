// Talentos que antes só tinham texto: o motor precisa fazer (achados do Codex, 25/12).
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, makeItem } from "./helpers/fake-foundry.mjs";
import { stepDamage, stepSize } from "../module/rules.js";
import { critThreshold } from "../module/efeitos.js";
import fs from "node:fs";
const feats = JSON.parse(fs.readFileSync(new URL("../data/livros/basico-talentos.json", import.meta.url))).feats;
const feat = (id, choice) => { const f = feats.find((x) => x.id === id); return { type: "feat", name: f.name, flags: { trpg: { fx: f.fx, choice } } }; };
const spell = (name, level, extra = {}) => ({ type: "spell", name, system: { level, ...extra } });

test("Dominar Magia: 1 PM a menos só na magia escolhida, mínimo 1", () => {
	const a = makeActor({ items: [feat("dominar-magia", "Bola de Fogo"), spell("Bola de Fogo", 3), spell("Voo", 3)] });
	const pm = (n) => a.items.find((i) => i.name === n).spellCostPM;
	assert.deepEqual([pm("Bola de Fogo"), pm("Voo")], [2, 3]);
	const b = makeActor({ items: [feat("dominar-magia", "Sono"), spell("Sono", 1), spell("Luz", 0)] });
	assert.deepEqual([b.items.find((i) => i.name === "Sono").spellCostPM, b.items.find((i) => i.name === "Luz").spellCostPM], [1, 0]);
});
test("Foco em Armadura: +1 na CA e penalidade 1 menor, só com ela vestida", () => {
	const chain = { type: "equipment", name: "Cota de Malha", system: { equipped: true, stealth: -5, armor: { type: "medium", value: 5 } } };
	const make = (items) => makeActor({ items });
	const base = make([chain]), foco = make([chain, feat("foco-em-armadura", "Cota de Malha")]), outra = make([chain, feat("foco-em-armadura", "Couro")]);
	assert.deepEqual([foco.system.attributes.ac.value - base.system.attributes.ac.value, foco.system.attributes.penalidadeArmadura, outra.system.attributes.penalidadeArmadura], [1, -4, -5]);
	const empty = makeActor({ items: [{ ...chain, system: { ...chain.system, stealth: null } }] });
	assert.equal(empty.system.attributes.penalidadeArmadura, 0, "campo vazio não vira NaN");
});
test("dados dos outros talentos chegaram ao formato de efeitos", () => {
	assert.deepEqual(["dominio-da-cura", "anatomia-insana"].map((id) => feats.find((f) => f.id === id).fx.at(-1).target), ["heal.spell", "critIgnore"]);
});
test("tamanho: a arma cresce junto (p. 130) e a Lâmina Afiada dobra a margem", () => {
	assert.deepEqual([stepDamage("1d8", 1), stepDamage("1d6+2", 2), stepDamage("1d10", 1), stepDamage("2d6", -1), stepDamage("1d4", 0), stepDamage("d6", 1)], ["2d6", "2d6+2", "2d8", "1d8", "1d4", "1d8"]);
	assert.deepEqual([stepSize("med", 1), stepSize("sm", -1), stepSize("col", 1)], ["lg", "tiny", "col"]);
	const a = makeActor({ items: [{ type: "weapon", name: "Espada Longa", system: { equipped: true, actionType: "mwak", critical: { threshold: 19 }, damage: { parts: [["1d8", "slashing"]] } } }] });
	const sword = a.items.find((i) => i.type === "weapon");
	a.effects = [{ id: "e", name: "Lâmina Afiada", flags: { trpg: { spell: true, choice: "Espada Longa", fx: [{ target: "weapon.threat", value: 2, with: "choice" }] } } }, { id: "g", name: "Aumentar Pessoa", flags: { trpg: { spell: true, fx: [{ target: "size", value: 1 }, { target: "str", value: 2 }] } } }];
	const before = a.system.attributes.ac.value;
	a.prepareDerivedData();
	assert.deepEqual([critThreshold(a, sword), sword.damageSteps, a.system.attributes.ac.value - before, a.getManeuver("derrubar").size], [17, 1, -1, 4]);
});
test("Armadura Arcana: soma com magia, não com a armadura vestida", () => {
	const mage = (items) => { const a = makeActor({ items }); const b = a.system.attributes.ac.value; a.effects = [{ id: "a", name: "Armadura Arcana", flags: { trpg: { spell: true, fx: [{ target: "ac", value: 4, armor: true, cumulative: true }] } } }, { id: "b", name: "Escudo Arcano", flags: { trpg: { spell: true, fx: [{ target: "ac", value: 4 }] } } }]; a.prepareDerivedData(); return a.system.attributes.ac.value - b; };
	const armor = (value) => [{ type: "equipment", name: "X", system: { equipped: true, armor: { type: "light", value } } }];
	assert.deepEqual([mage([]), mage(armor(2)), mage(armor(6))], [8, 6, 4]);
});
// ── Achados do teste executado (25/12) ─────────────────────────────────────
import { itemSituational, matchesChoice, powerFx } from "../module/efeitos.js";
/** Soma das partes que a rolagem usaria, sem o d20. */
async function rolled(a, call) {
	let got = null;
	const keep = CONFIG.Dice; const R = foundry.dice.Roll;
	CONFIG.Dice = { D20Roll: class { static ADV_MODE = { NORMAL: 0 }; constructor(f, data) { got = f.replace(/@([\w.]+)/g, (_, k) => k.split(".").reduce((o, p) => o?.[p], data)); this.options = {}; } applyConditionals() {} async evaluate() { return this; } async toMessage() {} } };
	CONFIG.TRPG = { ...CONFIG.TRPG }; a.getActiveTokens = () => []; a.getFlag ??= () => undefined; game.messages = { contents: [] };
	try { await call(); } finally { CONFIG.Dice = keep; foundry.dice.Roll = R; }
	return got.replace(/^1d20/, "0").split("+").reduce((s, x) => s + Number(x), 0);
}
test("a rolagem usa o mesmo total que a ficha mostra: perícia, resistência e habilidade", async () => {
	const fx = (target, value) => ({ target, value });
	const a = makeActor({ items: [{ type: "feat", name: "X", flags: { trpg: { fx: [fx("skill.ath", 4), fx("save.fortitude", 2), fx("save", 1), fx("ability", 3)] } } }] });
	const o = () => ({ fastForward: true, chatMessage: false });
	assert.equal(await rolled(a, () => a.rollSkill("ath", o())), a.system.skills.ath.total);
	assert.equal(await rolled(a, () => a.rollAbilitySave("fortitude", o())), a.system.saves.fortitude.save);
	assert.equal(await rolled(a, () => a.rollAbilityTest("str", o())), a.system.abilities.str.mod + 3);
});
test("Foco em Magia sobe a CD só da magia escolhida; Aprimorado soma", () => {
	const sp = (name) => spell(name, 3, { save: { ability: "will", scaling: "spell" }, spellList: "arcana" });
	const dc = (items) => { const a = makeActor({ items: [...items, sp("Sono"), sp("Medo")] }); return ["Sono", "Medo"].map((n) => a.items.find((i) => i.name === n).getSaveDC()); };
	const [s0, m0] = dc([]), [s1, m1] = dc([feat("foco-em-magia", "Sono"), feat("foco-em-magia-aprimorado", "Sono")]);
	assert.deepEqual([s1 - s0, m1 - m0], [4, 0]);
});
test("manobra é jogada de ataque: Fúria e Bênção entram; o talento de uma manobra continua só nela", () => {
	const a = makeActor({ items: [{ type: "feat", name: "Fúria", flags: { trpg: { toggle: true, active: true, fx: [{ target: "attack.melee", value: 2 }] } } }] });
	const b = makeActor();
	assert.deepEqual([a.getManeuver("derrubar").total - b.getManeuver("derrubar").total, a.getManeuver("derrubar").resist - b.getManeuver("derrubar").resist], [2, 2]);
});
test("armadura do talento é o tipo; arma exótica escolhida conta como conhecida", () => {
	const armor = (type) => ({ system: { armor: { type } }, name: "Peitoral" });
	assert.deepEqual([matchesChoice("Média", armor("medium")), matchesChoice("Média", armor("heavy")), matchesChoice("Peitoral", armor("medium")), matchesChoice("Katana", { name: "Katana +1" }), matchesChoice("", { name: "Katana" })], [true, false, true, true, false]);
});
test("dano contra tipo e tendência marca sozinho com o alvo certo; desligável", () => {
	const foe = (type, alignment, statuses = []) => ({ type: "npc", system: { details: { type: { value: type }, alignment }, traits: { size: "med" } }, statuses: new Set(statuses) });
	const a = makeActor({ items: [{ id: "s", type: "weapon", name: "Espada", flags: { trpg: { forged: { sel: { poderes: ["anticriatura-morto-vivo", "sagrada", "flamejante"] } } } }, system: { equipped: true, actionType: "mwak" } }, { id: "d", type: "weapon", name: "Adaga", system: { equipped: true, actionType: "mwak" } }, { type: "feat", name: "Ataque furtivo", flags: { trpg: { fx: [{ target: "damage", value: "3d6", when: "alvo desprevenido", vs: { open: true } }] } } }] });
	const sword = a.items.get("s"), dagger = a.items.get("d");
	const on = (it, f) => { game.user = { targets: new Set(f ? [{ actor: f }] : []) }; return itemSituational(a, it, "damage").filter((c) => c.active).map((c) => c.value); };
	assert.deepEqual(on(sword, foe("mortoVivo", "Leal e Maligno")), ["+2 + 2d6", "+2d6"]);
	assert.deepEqual(on(sword, foe("humanoid", "Ordeiro e bom", ["desprevenido"])), ["+3d6"]);
	assert.deepEqual(on(sword, { type: "character", system: { details: { alignment: "ce" }, traits: {} }, statuses: new Set() }), ["+2d6"]);
	assert.deepEqual([on(dagger, foe("mortoVivo", "Caótico e mau")), on(sword, null)], [[], []], "o poder é da espada, não da adaga");
	assert.equal(powerFx(["sagrada", "profana", "anarquica", "axiomatica"]).length, 4);
	const old = game.settings.get; game.settings.get = (s, k) => (k === "autoVersus" ? false : old(s, k));
	assert.deepEqual(on(sword, foe("mortoVivo", "Leal e Maligno")), []); game.settings.get = old; game.user = { targets: new Set() };
});
test("bônus de ataque mal escrito não derruba a ficha; poder sem usos fica em 0", async () => {
	const a = makeActor({ items: [{ type: "feat", name: "Grito", system: { uses: { per: "day", max: "@abilities.wis.mod - 3", value: 0 } } }] });
	const it = a.items.find((i) => i.name === "Grito"); it.prepareMaxUses();
	assert.equal(it.system.uses.max, 0);
	it.update = async () => { throw new Error("não devia ligar"); };
	assert.equal(await it.toggleActive(), false);
});
