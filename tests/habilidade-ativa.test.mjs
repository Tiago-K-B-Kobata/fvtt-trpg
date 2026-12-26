// Fúria: dura 5 + Con rodadas e cansa no fim (Básico p. 41). Investida: −2 na CA até o próximo turno (p. 226).
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, notes } from "./helpers/fake-foundry.mjs";
import { conditionModifiers } from "../module/rules.js";
import { attackSituations } from "../module/combat-rules.js";
import { afterToggle, chargePenalty, endCondition, effectGone, toggleRounds, usedThisFight } from "../module/habilidade-ativa.js";

/** Ator com efeitos de mentira: guarda o que foi criado e apagado. */
function fighter({ statuses = [], after = "fatigued", con = 16, name = "Fúria", duration = { value: "5 + @con", units: "round" } } = {}) {
	const a = makeActor({ abilities: { con }, statuses, items: [{ id: "r", type: "feat", name, system: { duration }, flags: { trpg: { toggle: true, active: true, after, encounter: true } } }] });
	a.isOwner = true;
	a.effects = [...statuses].map((s) => effect(a, { name: s, statuses: new Set([s]) }));
	a.createEmbeddedDocuments = async (_t, list) => list.map((d) => { const fx = effect(a, d); a.effects.push(fx); for (const s of fx.statuses) a.statuses.add(s); return fx; });
	const r = a.items.get("r");
	r.update = async (u) => { for (const [k, v] of Object.entries(u)) { const ks = k.split("."); const last = ks.pop(); ks.reduce((o, x) => (o[x] ??= {}), r)[last] = v; } };
	return { a, r };
}
const effect = (a, d) => { const fx = { ...d, statuses: new Set(d.statuses ?? []), parent: a, delete: async () => { a.effects.splice(a.effects.indexOf(fx), 1); for (const s of fx.statuses) a.statuses.delete(s); await effectGone(fx, {}, game.user.id); } }; return fx; };
game.user = { id: "eu" };
game.combat = null;
CONFIG.statusEffects = ["fatigado", "exausto", "inconsciente", "investida"].map((id) => ({ id, name: id, img: `${id}.svg` }));
CONFIG.ActiveEffect = {};

test("duração: 5 + Con; sem duração escrita não conta rodada", () => {
	assert.equal(toggleRounds(fighter({ con: 16 }).r), 8);
	assert.equal(toggleRounds(fighter({ con: 8 }).r), 4);
	assert.equal(toggleRounds(fighter({ duration: {} }).r), 0);
	assert.equal(toggleRounds(fighter({ duration: { value: 1, units: "minute" } }).r), 10);
});
test("fim da fúria: fatigado; já fatigado fica exausto; já exausto cai; Fúria Incansável não cansa", () => {
	assert.equal(endCondition(fighter().r), "fatigado");
	assert.equal(endCondition(fighter({ statuses: ["fatigado"] }).r), "exausto");
	assert.equal(endCondition(fighter({ statuses: ["exausto"] }).r), "inconsciente");
	assert.equal(endCondition(fighter({ after: "" }).r), "");
	const byHand = fighter({ after: undefined }); delete byHand.r.flags.trpg.after;
	assert.equal(endCondition(byHand.r), "fatigado", "Fúria digitada à mão também cansa");
	const other = fighter({ name: "Ataque Poderoso" }); delete other.r.flags.trpg.after;
	assert.equal(endCondition(other.r), "");
});
test("ligar cria o aviso com as rodadas; desligar tira o aviso e cansa por 1 minuto", async () => {
	const { a, r } = fighter();
	await afterToggle(r, true);
	assert.equal(a.effects.length, 1);
	assert.deepEqual([a.effects[0].name, a.effects[0].duration.value, a.effects[0].flags.trpg.toggleItem], ["Fúria", 8, "r"]);
	r.flags.trpg.active = false;
	await afterToggle(r, false);
	assert.deepEqual(a.effects.map((e) => [[...e.statuses][0], e.duration.value]), [["fatigado", 10]]);
});
test("acabaram as rodadas (o efeito some sozinho): a fúria desliga e cansa uma vez só", async () => {
	const { a, r } = fighter();
	await afterToggle(r, true);
	await a.effects[0].delete();
	assert.equal(r.flags.trpg.active, false);
	assert.deepEqual([...a.statuses], ["fatigado"]);
	assert.equal(a.effects.length, 1);
});
test("quem não apagou o efeito não mexe na ficha (só um computador desliga)", async () => {
	const { a, r } = fighter();
	await afterToggle(r, true);
	await effectGone(a.effects[0], {}, "outro");
	assert.equal(r.flags.trpg.active, true);
});
test("uma vez por encontro: avisa na segunda", () => {
	const { r } = fighter();
	assert.equal(usedThisFight(r), false);
	game.combat = { id: "c1", started: true, round: 1, turn: 0, combatants: [] };
	r.flags.trpg.usedIn = "c1";
	assert.equal(usedThisFight(r), true);
	game.combat = null;
});
test("investida: −2 na CA por uma rodada, só dentro do combate, sem repetir", async () => {
	assert.equal(conditionModifiers(["investida"]).ac, -2);
	const { a } = fighter();
	await chargePenalty(a, ["sit-investida"]);
	assert.equal(a.effects.length, 0, "fora de combate não há próximo turno");
	game.combat = { id: "c1", started: true, round: 2, turn: 1, combatants: [{ actor: a }] };
	await chargePenalty(a, ["sit-flanco"]);
	assert.equal(a.effects.length, 0);
	await chargePenalty(a, ["sit-investida"]); await chargePenalty(a, ["sit-investida"]);
	assert.deepEqual(a.effects.map((e) => [[...e.statuses][0], e.duration.value, e.start.round, e.start.turn]), [["investida", 1, 2, 1]]);
	game.combat = null;
});
test("cansado, enredado ou lento: a caixa da investida diz que não pode", () => {
	assert.match(attackSituations({ melee: true, noCharge: "Fatigado" })[0].name, /Fatigado: não pode/);
	assert.match(attackSituations({ melee: true })[0].name, /−2 na sua CA/);
});
