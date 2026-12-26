import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../module/combat-rules.js";

test("RD: texto livre do jogador", () => {
	assert.deepEqual(C.parseRD("5"), [{ value: 5, bypass: [], unknown: [] }]);
	assert.deepEqual(C.parseRD("10/mágica"), [{ value: 10, bypass: ["magic"], unknown: [] }]);
	assert.deepEqual(C.parseRD("3/cortante ou perfurante"), [{ value: 3, bypass: ["slashing", "piercing"], unknown: [] }]);
	assert.deepEqual(C.parseRD("5 / Tormenta"), [{ value: 5, bypass: [], unknown: ["tormenta"] }]);
	assert.deepEqual(C.parseRD("RD 5/—; 2/adamante"), [{ value: 5, bypass: [], unknown: [] }, { value: 2, bypass: ["adamante"], unknown: [] }]);
	assert.deepEqual(C.parseRD(""), []);
});

test("RE: texto livre do jogador", () => {
	assert.deepEqual(C.parseRE("Fogo 10 / Frio 5"), { fire: 10, cold: 5 });
	assert.deepEqual(C.parseRE("resistência a eletricidade 10, ácido 5"), { lightning: 10, acid: 5 });
	assert.deepEqual(C.parseRE("energia negativa 10"), { necrotic: 10 });
	assert.deepEqual(C.parseRE(""), {});
});

test("acerto: 20 natural sempre acerta, 1 sempre erra, crítico só se acertar (Cap. 9)", () => {
	assert.deepEqual(C.attackOutcome({ d20: 12, total: 17, ac: 15 }), { hit: true, crit: false, auto: null });
	assert.deepEqual(C.attackOutcome({ d20: 12, total: 14, ac: 15 }), { hit: false, crit: false, auto: null });
	assert.deepEqual(C.attackOutcome({ d20: 20, total: 22, ac: 30 }), { hit: true, crit: true, auto: "20" });
	assert.deepEqual(C.attackOutcome({ d20: 1, total: 40, ac: 15 }), { hit: false, crit: false, auto: "1" });
	assert.deepEqual(C.attackOutcome({ d20: 19, total: 25, ac: 20, threshold: 19 }), { hit: true, crit: true, auto: null });
	assert.deepEqual(C.attackOutcome({ d20: 19, total: 18, ac: 20, threshold: 19 }), { hit: false, crit: false, auto: null }, "ameaça que erra não é crítico");
});

test("resistência: 20 natural passa, 1 falha", () => {
	assert.deepEqual(C.saveOutcome({ d20: 11, total: 14, dc: 16 }), { success: false, auto: null });
	assert.deepEqual(C.saveOutcome({ d20: 11, total: 16, dc: 16 }), { success: true, auto: null });
	assert.deepEqual(C.saveOutcome({ d20: 20, total: 21, dc: 30 }), { success: true, auto: "20" });
	assert.deepEqual(C.saveOutcome({ d20: 1, total: 30, dc: 10 }), { success: false, auto: "1" });
});

test("total por parte de dano a partir dos termos rolados", () => {
	const op = (o) => ({ operator: o });
	// "1d8 + 1" (3 termos) + "1d6" (1 termo) + "@halfLevel"=3 (1 termo)
	const terms = [{ total: 6 }, op("+"), { number: 1 }, op("+"), { total: 4 }, op("+"), { number: 3 }];
	assert.deepEqual(C.damagePartTotals(terms, [3, 1, 1]), [7, 4, 3]);
	assert.deepEqual(C.damagePartTotals([{ total: 6 }, op("-"), { number: 1 }], [3]), [5]);
	assert.equal(C.damagePartTotals([{ total: 6 }, op("*"), { number: 2 }], [3]), null, "multiplicação: aplica como um todo");
});

test("redução: RD só no físico, RE por energia, exceções da barra", () => {
	const espadaFlam = [{ type: "slashing", total: 8 }, { type: "fire", total: 4 }];
	// RD 5 + fogo 10: corte 8−5=3, fogo 4−4=0 → 3
	assert.deepEqual(C.reduceDamage({ parts: espadaFlam, rd: "5", re: "Fogo 10" }), { base: 12, final: 3, rd: 5, re: { fire: 4 }, unknown: [], rdValue: 5, immune: {}, vulnerable: {}, ghost: "", heal: 0 });
	// RD não afeta energia
	assert.equal(C.reduceDamage({ parts: [{ type: "fire", total: 10 }], rd: "5" }).final, 10);
	// 10/mágica: arma mágica fura
	assert.equal(C.reduceDamage({ parts: [{ type: "slashing", total: 12 }], rd: "10/mágica", attack: { magic: true } }).final, 12);
	assert.equal(C.reduceDamage({ parts: [{ type: "slashing", total: 12 }], rd: "10/mágica" }).final, 2);
	// 3/cortante ou perfurante: espada (corte) fura, maça (esmagamento) não
	assert.equal(C.reduceDamage({ parts: [{ type: "slashing", total: 6 }], rd: "3/cortante ou perfurante" }).final, 6);
	assert.equal(C.reduceDamage({ parts: [{ type: "bludgeoning", total: 6 }], rd: "3/cortante ou perfurante" }).final, 3);
	// adamante
	assert.equal(C.reduceDamage({ parts: [{ type: "piercing", total: 9 }], rd: "10/adamante", attack: { material: "adamante" } }).final, 9);
	// exceção que o sistema não entende: aplica a RD e avisa (os jogadores decidem)
	const t = C.reduceDamage({ parts: [{ type: "slashing", total: 8 }], rd: "5 / Tormenta" });
	assert.equal(t.final, 3);
	assert.deepEqual(t.unknown, ["tormenta"]);
	// arma sem tipo conta como física; magia sem tipo não
	assert.equal(C.reduceDamage({ parts: [{ type: "", total: 8 }], rd: "5", attack: { fromWeapon: true } }).final, 3);
	assert.equal(C.reduceDamage({ parts: [{ type: "", total: 8 }], rd: "5" }).final, 8);
	// metade (passou no teste) antes da RE: 15 de fogo → 7, RE 5 → 2
	assert.equal(C.reduceDamage({ parts: [{ type: "fire", total: 15 }], multiplier: 0.5, re: "fogo 5" }).final, 2);
	// RD maior que vale: 5/mágica (arma mágica fura) e 2/— → usa 2
	assert.equal(C.reduceDamage({ parts: [{ type: "slashing", total: 10 }], rd: "5/mágica; 2", attack: { magic: true } }).final, 8);
});

test("condição de 2 rodadas: sai no mesmo ponto da iniciativa 2 rodadas depois", () => {
	const d = { rounds: 2, startRound: 3, startTurn: 1 };
	assert.deepEqual(C.roundsStatus(d, { round: 3, turn: 1 }), { expired: false, left: 2 });
	assert.deepEqual(C.roundsStatus(d, { round: 4, turn: 0 }), { expired: false, left: 2 });
	assert.deepEqual(C.roundsStatus(d, { round: 4, turn: 1 }), { expired: false, left: 1 });
	assert.deepEqual(C.roundsStatus(d, { round: 5, turn: 0 }), { expired: false, left: 1 });
	assert.deepEqual(C.roundsStatus(d, { round: 5, turn: 1 }), { expired: true, left: 0 });
	assert.deepEqual(C.roundsStatus(d, { round: 6, turn: 0 }), { expired: true, left: 0 });
	assert.deepEqual(C.roundsStatus({ rounds: 3 }, { round: 1 }), { expired: false, left: 3 }, "fora do combate: ainda não conta");
	assert.deepEqual(C.roundsStatus({}, { round: 9 }), { expired: false, left: null }, "sem duração: até tirar");
});

test("resumo do grupo: linha de cada personagem", async () => {
	const { partyRow } = await import("../module/party-summary.js");
	const fx = { statuses: new Set(["abalado"]), duration: { rounds: 2, startRound: 1, startTurn: 0 } };
	const r = partyRow({
		name: "Valen", img: "v.png", uuid: "Actor.v",
		system: { attributes: { hp: { value: -5, max: 30, temp: 2, tempmax: 0 }, mp: { value: 7, max: 14 }, ac: { value: 21 } }, saves: { fortitude: { save: 6 }, reflex: { save: -1 }, will: { save: 0 } } },
		flags: { trpg: { rd: "5", re: "Fogo 10" } },
		statuses: new Set(["abalado", "naoExiste"]),
		effects: [fx],
	}, { round: 2, turn: 0 });
	assert.deepEqual(r.hp, { value: -5, max: 30, temp: 2, pct: 0, state: "negativo", deathAt: -15 });
	assert.equal(r.mp.pct, 50);
	assert.equal(r.ac, 21);
	assert.deepEqual(r.saves, { fort: "+6", ref: "-1", von: "+0" });
	assert.equal(r.rd, "5");
	assert.deepEqual(r.conds.map((c) => [c.id, c.left]), [["abalado", 1]]);
});

test("6ª rodada: parte negativa reduz o total; metade arredonda só no fim", async () => {
	const { reduceDamage } = C;
	const neg = reduceDamage({ parts: [{ type: "slashing", total: 6 }, { type: "fire", total: 4 }, { type: "slashing", total: -2 }], multiplier: 1, rd: "", re: "" });
	assert.equal(neg.final, 8);
	const half = reduceDamage({ parts: [{ type: "slashing", total: 5 }, { type: "fire", total: 3 }], multiplier: 0.5, rd: "", re: "" });
	assert.equal(half.final, 4);
});

test("6ª rodada: duração nos formatos antigo e v14; efeito do teste pelo texto", async () => {
	const { durationOf, durationData, saveEffectFromText } = C;
	assert.deepEqual(durationOf({ duration: { rounds: 2, startRound: 3, startTurn: 1 } }), { rounds: 2, startRound: 3, startTurn: 1 });
	assert.deepEqual(durationOf({ duration: { value: 3, units: "rounds" }, start: { round: 5, turn: 0 } }), { rounds: 3, startRound: 5, startTurn: 0 });
	assert.equal(durationOf({ duration: { value: 3, units: "rounds" } }).startRound, null);
	const d = durationData(2, { started: true, round: 4, turn: 2, id: "c" });
	assert.equal(d.duration.value, 2); assert.equal(d.duration.units, "rounds"); assert.equal(d.start.round, 4);
	assert.equal(durationOf({ duration: { value: 2, units: "rounds" }, start: { round: 7, turn: 1 } }).startRound, 7);
	assert.equal(saveEffectFromText("<p><strong>Teste de Resistência:</strong> Reflexos anula.</p>"), "negates");
	assert.equal(saveEffectFromText("Teste de resistência: Reflexos reduz à metade."), "half");
	assert.equal(saveEffectFromText("Sem teste."), "");
});

test("7ª rodada: RE sobre meio dano sem arredondar antes; metade+anula no mesmo texto não decide", () => {
	const r = C.reduceDamage({ parts: [{ type: "slashing", total: 5 }, { type: "fire", total: 3 }], multiplier: 0.5, rd: "", re: "Fogo 10" });
	assert.equal(r.final, 2);
	assert.equal(C.reduceDamage({ parts: [{ type: "slashing", total: 8 }, { type: "fire", total: 4 }], multiplier: 1, rd: "5/Tormenta", re: "Fogo 4" }).final, 3);
	assert.equal(C.saveEffectFromText("Teste de Resistência:  Vontade reduz à metade (construtos) ou Reflexos anula (objetos)  Esta magia"), "");
});

test("a posição marca flanco, corpo a corpo e distância sozinha", async () => {
	const { attackSituations } = await import("../module/combat-rules.js");
	const on = (o) => attackSituations(o).filter((c) => c.active).map((c) => c.id);
	assert.deepEqual(on({ melee: true, position: { flanking: true, engaged: true, meters: 1.5 } }), ["sit-flanco"]);
	assert.deepEqual(on({ melee: false, range: 9, position: { engaged: true, meters: 12 } }), ["sit-corpo", "sit-longe"]);
	assert.deepEqual(on({ melee: false, range: 9, position: { meters: 30 } }), ["sit-muito-longe"]);
	assert.deepEqual(on({ melee: false, range: 9, position: { meters: 9 } }), []); assert.deepEqual(on({ melee: true }), []);
});
