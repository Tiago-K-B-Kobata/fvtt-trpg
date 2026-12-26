// Cartões de alvos com um Foundry falso: reproduz os 3 achados do review do PR #2.
import { test } from "node:test";
import assert from "node:assert/strict";

const created = [];
const sent = [];
const users = [{ id: "gm", isGM: true }, { id: "p1", isGM: false }];
globalThis.game = {
	user: { id: "p1", isGM: false, targets: new Set() },
	users: Object.assign(users, { activeGM: users[0] }),
	socket: { emit: (_e, d) => sent.push(d) },
	settings: { get: () => "public" },
	messages: { contents: [] },
};
globalThis.ui = { notifications: { warn() {}, info() {} } };
globalThis.foundry = {
	applications: { handlebars: { renderTemplate: async (_t, data) => JSON.stringify(data) } },
	documents: { ChatMessage: { create: async (d) => (created.push(d), d), getSpeaker: () => ({}) } },
};
const { postAttackTargets, applyDamageMessage, bindTargetResults } = await import("../module/target-results.js");

function actor(uuid, ac = 15, rd = "") {
	const a = { uuid, isOwner: true, img: "", taken: [], system: { attributes: { ac: { value: ac, vsMelee: ac, vsRanged: ac } } }, getFlag: (_s, k) => (k === "rd" ? rd : "") };
	a.applyDamage = async (n, m) => a.taken.push(n * m);
	return a;
}
const token = (name, a) => ({ name, actor: a, document: { uuid: `Token.${name}`, texture: {} } });

test("CA não vai no cartão público nem nos dados; vai para o mestre, que cria o cartão", async () => {
	created.length = 0; sent.length = 0;
	game.user.targets = new Set([token("Goblin", actor("Actor.g", 17))]);
	const roll = { total: 20, dice: [{ results: [{ result: 12, active: true }] }], options: {} };
	await postAttackTargets({ name: "Espada", id: "i", actor: {}, system: { actionType: "mwak" } }, roll, 20);
	assert.equal(created.length, 1);
	const [pub] = created;
	const [gm] = sent;
	assert.ok(!JSON.stringify(pub).includes("17"), "CA no cartão público");
	assert.ok(!pub.whisper?.length);
	assert.ok(JSON.stringify(gm.data).includes("contra CA 17"));
});

test("dois tokens vinculados à mesma ficha levam o dano uma vez; desvinculado leva separado", async () => {
	created.length = 0;
	const shared = actor("Actor.shared");
	const unlinked = actor("Scene.s.Token.t3.Actor.shared");
	game.user.targets = new Set([token("A", shared), token("B", shared), token("C", unlinked)]);
	const message = { rolls: [{ total: 8 }], flags: { trpg: { roll: { type: "damage" }, damageParts: [{ type: "slashing", total: 8 }] } }, speaker: {} };
	await applyDamageMessage(message, 1);
	assert.deepEqual(shared.taken, [8]);
	assert.deepEqual(unlinked.taken, [8]);
});

test("exceção da RD: o botão do mestre aplica o dano que a RD absorveu (não cura)", async () => {
	created.length = 0; sent.length = 0;
	const a = actor("Actor.o", 15, "5/Tormenta");
	game.user.targets = new Set([token("Ogro", a)]);
	const message = { rolls: [{ total: 10 }], flags: { trpg: { roll: { type: "damage" }, damageParts: [{ type: "slashing", total: 10 }], attackInfo: { fromWeapon: true } } }, speaker: {} };
	await applyDamageMessage(message, 1);
	assert.deepEqual(a.taken, [5]);
	const [pub] = created;
	const [gm] = sent.splice(0);
	assert.ok(!pub.content.includes("RD") && !pub.content.includes("applyRd"), "conta de RD no cartão público");
	assert.equal(gm.data.rows[0].applyRd, 5);
	// clique do mestre no botão
	game.user.isGM = users[0].isSelf = true;
	globalThis.fromUuid = async () => a;
	let handler;
	const btn = { dataset: { trpgApplyRd: "5", actorUuid: "Actor.o" }, disabled: false, addEventListener: (_e, h) => (handler = h) };
	const li = { querySelector: () => btn };
	const html = { querySelector: () => true, querySelectorAll: (sel) => (sel === ".trpg-tr-row" ? [li] : []) };
	const flags = {};
	bindTargetResults(html, { flags: {}, setFlag: async (_s, k, v) => (flags[k] = v) });
	await handler({ preventDefault() {} });
	assert.deepEqual(a.taken, [5, 5]);
	assert.equal(flags["rdApplied.row0"], true);
	game.user.isGM = users[0].isSelf = false;
});

test("ataque de toque é contra o teste de Reflexos do alvo, e o jogador não vê o número (p. 226)", async () => {
	const { isTouchAttack, opposedWinner } = await import("../module/combat-rules.js");
	const die = (n) => [{ results: [{ result: n, active: true }] }];
	const roll = { total: 15, dice: die(10), options: {} }; // bônus +5
	const run = async (saves, item = { actionType: "rsak" }, flags = {}) => {
		created.length = 0; sent.length = 0;
		const a = actor("Actor.t", 30);
		let n = 0;
		a.rollAbilitySave = async (k) => { assert.equal(k, "reflex"); const [total, d] = saves[n++]; return { total, dice: die(d) }; };
		game.user.targets = new Set([token("Alvo", a)]);
		await postAttackTargets({ name: "Raio", id: "i", actor: {}, flags: { trpg: flags }, system: item }, roll, 20);
		return { hit: created[0].flags.trpg.targetResults.results[0].hit, n, pub: JSON.stringify(created[0]), gm: JSON.stringify(sent[0].data) };
	};
	const won = await run([[14, 12]]);
	assert.equal(won.hit, true, "CA 30 não importa");
	assert.ok(won.gm.includes("contra Reflexos 14") && !/Reflexos|14/.test(won.pub.replace(/"timestamp.*/, "")));
	assert.equal((await run([[16, 12]])).hit, false);
	assert.equal((await run([[15, 12]])).hit, true, "empate: maior bônus (+5 contra +3)");
	// bônus iguais: os DOIS rolam de novo (p. 79); quem atacou tira 10 (total 15)
	const dice = foundry.dice; foundry.dice = { Roll: class { async evaluate() { this.total = 10; return this; } } };
	assert.deepEqual([(await run([[15, 10], [9, 4]])).n, (await run([[15, 10], [9, 4]])).hit, (await run([[15, 10], [19, 14]])).hit], [2, true, false]);
	foundry.dice = dice;
	assert.equal((await run([], { actionType: "mwak" })).hit, false, "arma comum continua contra a CA");
	assert.equal((await run([[2, 1]], { actionType: "mwak" }, { forged: { sel: { poderes: ["energiaBrilhante"] } } })).hit, true);
	assert.equal(isTouchAttack({ system: { actionType: "rwak" }, flags: { trpg: { touch: true } } }), true);
	assert.equal(opposedWinner({ total: 5, d20: 1 }, { total: 4, d20: 1 }), "a");
});

test("situações do ataque: cada tipo mostra as suas, e camuflagem pode anular o acerto", async () => {
	const { attackSituations } = await import("../module/combat-rules.js");
	const ids = (o) => attackSituations(o).map((c) => c.id.slice(4));
	assert.deepEqual(ids({ melee: true }), ["investida", "flanco", "alto", "invisivel", "naoletal", "cobertura", "camuflagem", "camuflagem-total"]);
	assert.deepEqual(ids({ melee: false }), ["alto", "invisivel", "corpo", "naoletal", "cobertura", "camuflagem", "camuflagem-total"]);
	assert.ok(!ids({ melee: false, preciseShot: true }).includes("corpo"));
	assert.deepEqual(attackSituations({ melee: true, invisible: true }).filter((c) => c.active).map((c) => c.id), ["sit-invisivel"]);
	assert.deepEqual(attackSituations({ melee: false }).map((c) => c.value), ["+1", "+4", "-4", "-4", "-4", "20% de falha", "50% de falha"]);
	const hit = async (total, d100, missChance = 20) => {
		created.length = 0; sent.length = 0;
		let rolls = 0;
		foundry.dice = { Roll: class { async evaluate() { rolls++; return { total: d100 }; } } };
		game.user.targets = new Set([token("Alvo", actor("Actor.c", 15))]);
		await postAttackTargets({ name: "Espada", id: "i", actor: {}, system: { actionType: "mwak" } }, { total, dice: [{ results: [{ result: 12, active: true }] }], options: { missChance } }, 20);
		return [created[0].flags.trpg.targetResults.results[0].hit, rolls, /camuflagem/.test(JSON.stringify(created[0]))];
	};
	assert.deepEqual(await hit(20, 20), [false, 1, true]);
	assert.deepEqual(await hit(20, 21), [true, 1, false]);
	assert.deepEqual(await hit(10, 1), [false, 0, false], "errou a CA: nem rola");
	assert.deepEqual(await hit(20, 1, 0), [true, 0, false]);
});

// ── Defesas dos alvos (Básico p. 227, 228, 239 e 277) ─────────────────────
const dmg = (parts, extra = {}) => ({ rolls: [{ total: parts.reduce((s, p) => s + p.total, 0) }], flags: { trpg: { roll: { type: "damage", itemId: "i" }, damageParts: parts, ...extra } }, speaker: {} });
const d100 = (n) => { foundry.dice = { Roll: class { async evaluate() { return { total: n }; } } }; };
const foe = (over = {}) => { const a = actor("Actor.foe"); Object.assign(a, { statuses: new Set(), hasPlayerOwner: false, flagsSet: {}, setFlag: async (_s, k, v) => { a.flagsSet[k] = v; } }, over); a.system = { ...a.system, traits: {}, details: {}, ...(over.system ?? {}) }; game.user.targets = new Set([token("Alvo", a)]); return a; };
const pubText = () => created.map((c) => c.content).join("\n");

test("vulnerável a frio leva 1,5×; o jogador vê só que aumentou, o mestre vê o porquê", async () => {
	created.length = 0; sent.length = 0;
	const a = foe({ system: { traits: { dv: { value: ["cold"] } } } });
	await applyDamageMessage(dmg([{ type: "cold", total: 20 }]), 1);
	assert.deepEqual(a.taken, [30]);
	assert.match(pubText(), /aumentado/); assert.doesNotMatch(pubText(), /vulner/i);
	assert.match(JSON.stringify(sent[0].data), /vulnerável a frio/);
});
test("imune a fogo: sem efeito", async () => {
	created.length = 0; sent.length = 0;
	const a = foe({ system: { traits: { di: { value: ["fire"] } } } });
	await applyDamageMessage(dmg([{ type: "fire", total: 12 }]), 1);
	assert.deepEqual(a.taken, [0]);
	assert.match(pubText(), /Sem efeito/); assert.doesNotMatch(pubText(), /imune/i);
});
test("morto-vivo: Curar Ferimentos fere e Infligir cura", async () => {
	created.length = 0;
	const a = foe({ system: { details: { type: { value: "mortoVivo" } } } });
	await applyDamageMessage(dmg([{ type: "healing", total: 9 }]), -1);
	await applyDamageMessage(dmg([{ type: "necrotic", total: 7 }]), 1);
	assert.deepEqual(a.taken, [9, -7]);
	const b = foe();
	await applyDamageMessage(dmg([{ type: "healing", total: 9 }]), -1);
	assert.deepEqual(b.taken, [-9]);
});
test("incorpóreo: arma comum não fere; mágica rola os 50% uma vez", async () => {
	const a = foe({ statuses: new Set(["incorporeo"]) });
	d100(80);
	await applyDamageMessage(dmg([{ type: "slashing", total: 8 }], { attackInfo: { fromWeapon: true } }), 1);
	await applyDamageMessage(dmg([{ type: "slashing", total: 8 }], { attackInfo: { fromWeapon: true, magic: true } }), 1);
	d100(20);
	await applyDamageMessage(dmg([{ type: "slashing", total: 8 }], { attackInfo: { fromWeapon: true, magic: true } }), 1);
	assert.deepEqual(a.taken, [0, 8, 0]);
});
test("cura acelerada 5/fogo: guarda o fogo que não volta", async () => {
	const a = foe({ getFastHealing: () => "5/ácido ou fogo" });
	await applyDamageMessage(dmg([{ type: "slashing", total: 8 }, { type: "fire", total: 6 }]), 1);
	assert.equal(a.flagsSet.noFastHeal, 6);
});
test("golpe de misericórdia: acerta e vira crítico em alvo indefeso; depois do dano pede Fortitude CD 10 + dano", async () => {
	created.length = 0; sent.length = 0;
	const a = foe({ statuses: new Set(["paralisado"]) });
	const roll = { total: 5, dice: [{ results: [{ result: 2, active: true }] }], options: { situations: ["sit-misericordia"] } };
	await postAttackTargets({ name: "Adaga", id: "i", actor: {}, system: { actionType: "mwak" } }, roll, 19);
	assert.deepEqual(created[0].flags.trpg.targetResults.results.map((r) => [r.hit, r.crit, r.coup]), [[true, true, true]]);
	game.messages.contents = [created[0]];
	foundry.utils = { escapeHTML: (s) => s };
	await applyDamageMessage(dmg([{ type: "piercing", total: 14 }], { attackInfo: { fromWeapon: true } }), 1);
	const ask = created.find((c) => /data-trpg-coup/.test(c.content));
	assert.match(ask.content, /CD 24/);
	assert.deepEqual(ask.whisper, ["gm"], "alvo NPC: só o mestre");
	a.statuses.clear(); created.length = 0;
	await postAttackTargets({ name: "Adaga", id: "i", actor: {}, system: { actionType: "mwak" } }, roll, 19);
	assert.equal(created[0].flags.trpg.targetResults.results[0].hit, false, "alvo que não está indefeso: ataque normal");
	game.messages.contents = [];
});
test("imune a crítico: acerta sem crítico e só o mestre sabe o motivo", async () => {
	created.length = 0; sent.length = 0;
	foe({ system: { attributes: { ac: { value: 10, vsMelee: 10 } }, traits: { ci: { custom: "acertos críticos" } } } });
	await postAttackTargets({ name: "Espada", id: "i", actor: {}, system: { actionType: "mwak" } }, { total: 25, dice: [{ results: [{ result: 20, active: true }] }], options: {} }, 19);
	assert.equal(created[0].flags.trpg.targetResults.results[0].crit, false);
	assert.doesNotMatch(pubText(), /[Ii]mune/); assert.match(JSON.stringify(sent[0].data), /Imune a acerto crítico/);
});

// ── Manobras contra alvos (Básico p. 226–227) ─────────────────────────────
const { maneuverEffect, postManeuverTargets } = await import("../module/target-results.js");
globalThis.CONFIG ??= {}; CONFIG.TRPG = { ...CONFIG.TRPG, maneuvers: { derrubar: "Derrubar", fintar: "Fintar", empurrar: "Empurrar" } };
const mroll = (total, d20) => ({ total, dice: [{ results: [{ result: d20, active: true }] }], options: {} });
test("manobra: alvo testa sem o bônus de FAZER a manobra; o jogador não vê o número dele", async () => {
	created.length = 0; sent.length = 0; d100(10);
	foe({ getManeuver: () => ({ total: 9, bonus: 4 }) });
	await postManeuverTargets({}, "derrubar", mroll(16, 10));
	assert.equal(created[0].flags.trpg.targetResults.results[0].won, true, "16 contra 10 + 5");
	assert.doesNotMatch(pubText(), /contra manobra/); assert.match(pubText(), /"condition":"caido"/);
	assert.match(JSON.stringify(sent[0].data), /contra manobra 15/);
	created.length = 0; d100(12);
	await postManeuverTargets({}, "derrubar", mroll(16, 10));
	assert.equal(created[0].flags.trpg.targetResults.results[0].won, false);
	assert.doesNotMatch(pubText(), /"condition"/);
});
test("fintar é contra Iniciativa; empurrar anda 1,5 m a mais a cada 5; incorpóreo é imune", async () => {
	created.length = 0; sent.length = 0; d100(10);
	foe({ system: { skills: { init: { total: 7 } } } });
	await postManeuverTargets({}, "fintar", mroll(18, 10));
	assert.match(JSON.stringify(sent[0].data), /contra Iniciativa 17/); assert.match(pubText(), /desprevenido/);
	assert.match(maneuverEffect("empurrar", 4).note, /1,5 m/); assert.match(maneuverEffect("empurrar", 10).note, /4,5 m/);
	created.length = 0; foe({ statuses: new Set(["incorporeo"]) });
	await postManeuverTargets({}, "derrubar", mroll(30, 20));
	assert.match(pubText(), /imune a manobras/);
});
