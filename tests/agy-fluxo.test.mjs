// Achados do agy no combate (rodada 9): segredo do NPC na resistência, desfazer completo e dois mestres ao mesmo tempo.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const created = [], sent = [], opts = [];
const gm = { id: "gm", isGM: true, isSelf: true };
const player = { id: "p", isGM: false };
let mode = "public";
globalThis.game = { user: { ...gm, targets: new Set() }, users: Object.assign([gm, player], { activeGM: gm }), socket: { emit: (_c, m, o) => sent.push([m, o]) }, settings: { get: (_s, k) => (/mode/i.test(k) ? mode : undefined) }, messages: { contents: [], get: (id) => game.messages.contents.find((m) => m.id === id) }, combat: null };
globalThis.ui = { notifications: { warn() {}, info() {} } };
globalThis.CONFIG = { TRPG: { saves: { reflex: "Reflexos" } }, statusEffects: [], ActiveEffect: {} };
globalThis.foundry = {
	utils: { escapeHTML: (s) => s, getProperty: (o, k) => k.split(".").reduce((x, p) => x?.[p], o) },
	applications: { handlebars: { renderTemplate: async (_t, d) => JSON.stringify(d) } },
	documents: { ChatMessage: { create: async (d) => (created.push(d), d), getSpeaker: () => ({}) } },
	dice: { Roll: class { async evaluate() { this.total = 3; return this; } } },
};
const T = await import("../module/target-results.js");
const { undoDamage, undoSpent } = await import("../module/desfazer.js");

const docs = new Map();
globalThis.fromUuid = async (id) => docs.get(id) ?? null;
let n = 0;
function hero(uuid, { hp = 40, npc = false, owner = true, rd = "" } = {}) {
	const a = { uuid, name: uuid, isOwner: owner, hasPlayerOwner: !npc, img: "", flags: { trpg: { rd } }, statuses: new Set(), effects: [], items: [] };
	a.system = { attributes: { hp: { value: hp, max: hp, temp: 0 }, ac: { value: 10 } }, traits: {}, details: { type: { value: "" } }, skills: {} };
	a.getFlag = (_s, k) => a.flags.trpg[k];
	a.setFlag = async (_s, k, v) => { a.flags.trpg[k] = v; };
	a.update = async (u) => { const h = a.system.attributes.hp; if ("system.attributes.hp.value" in u) h.value = u["system.attributes.hp.value"]; };
	a.applyDamage = async (d, m) => { a.system.attributes.hp.value = Math.min(hp, a.system.attributes.hp.value - d * m); };
	a.rollAbilitySave = async (_k, o) => { opts.push(o); return { total: 24, formula: "1d20 + 9 + 2", dice: [{ results: [{ result: 13, active: true }] }], options: {} }; };
	a.createEmbeddedDocuments = async (_t, list, o = {}) => list.map((d) => {
		const id = o.keepId ? d._id : `fx${++n}`;
		const fx = { ...structuredClone(d), _id: id, id, uuid: `${uuid}.${id}`, isOwner: owner, statuses: new Set(d.statuses), toObject: () => ({ _id: id, name: d.name, flags: structuredClone(fx.flags) }), delete: async () => { a.effects.splice(a.effects.indexOf(fx), 1); docs.delete(fx.uuid); }, update: async (u) => { fx.flags.trpg.pool = u["flags.trpg.pool"]; } };
		a.effects.push(fx); docs.set(fx.uuid, fx);
		return fx;
	});
	docs.set(uuid, a);
	return a;
}
const aim = (...l) => { game.user.targets = new Set(l.map((a) => ({ name: a.name, actor: a, document: { uuid: `T.${a.uuid}`, texture: {} } }))); };
const dmg = (total, extra = {}) => ({ rolls: [{ total }], speaker: {}, flags: { trpg: { roll: { type: "damage", itemId: "i" }, damageParts: [{ type: extra.type ?? "slashing", total }], attackInfo: { fromWeapon: true }, ...extra } } });
const asMessage = (d, id = "m1") => { const m = { ...d, id, isAuthor: true, author: { id: "p" }, async setFlag(_s, k, v) { const p = k.split("."), last = p.pop(); p.reduce((x, q) => (x[q] ??= {}), this.flags.trpg)[last] = v; } }; game.messages.contents = [m]; return m; };
const spell = { id: "s", name: "Bola de Fogo", isSpellLike: true, actor: { id: "mago" }, flags: { trpg: { saveEffect: "half" } }, system: { save: { dc: 18 } } };
beforeEach(() => { created.length = sent.length = opts.length = 0; Object.assign(game.user, { ...gm }); gm.isSelf = true; mode = "public"; });

test("resistência de NPC: o cartão aberto só diz passou ou falhou; número, dado e bônus vão para o mestre", async () => {
	aim(hero("Orc", { npc: true }), hero("Ana"));
	await T.postSaveTargets(spell, "reflex", { cardId: "c" });
	const pub = created.find((c) => !c.whisper), secret = created.find((c) => c.whisper);
	const [orc, ana] = JSON.parse(pub.content).rows;
	assert.deepEqual([orc.outcome, orc.rollText, orc.vsText ?? "", orc.note], ["Passou", "Reflexos", "", ""]);
	assert.match(ana.rollText, /24 \(1d20 \+ 9 \+ 2; d20: 13\)/, "o do personagem continua aberto");
	assert.deepEqual(pub.flags.trpg.targetResults.results[0], { tokenUuid: "T.Orc", actorUuid: "Orc", success: true }, "nem escondido nos dados da mensagem");
	assert.equal(pub.flags.trpg.targetResults.results[1].total, 24);
	const rows = JSON.parse(secret.content).rows;
	assert.equal(rows.length, 1); assert.match(rows[0].rollText, /24 \(1d20 \+ 9 \+ 2; d20: 13\)/); assert.match(rows[0].vsText, /CD 18/);
});
test("resistência em modo só para o mestre: um cartão só, completo", async () => {
	aim(hero("Orc", { npc: true })); 
	const o = [...game.user.targets][0].actor; const old = o.rollAbilitySave;
	o.rollAbilitySave = async (...a) => ({ ...(await old(...a)), options: { messageMode: "gm" } });
	await T.postSaveTargets(spell, "reflex", { cardId: "c" });
	assert.equal(created.length, 1); assert.match(JSON.parse(created[0].content).rows[0].rollText, /d20: 13/);
});
test("jogador que testa um NPC não vê a janela com os bônus dele, e o detalhe vai pelo mestre", async () => {
	Object.assign(game.user, player); gm.isSelf = false;
	aim(hero("Orc", { npc: true, owner: false }));
	await T.postSaveTargets(spell, "reflex", { cardId: "c" });
	assert.equal(opts[0].fastForward, true);
	assert.equal(created.length, 1); assert.doesNotMatch(JSON.stringify(created[0]), /d20: 13|24/);
	assert.equal(sent[0][0].type, "gmCard"); assert.match(sent[0][0].data.rows[0].rollText, /24/);
});

const skin = (pool) => ({ name: "Pele Rochosa", flags: { trpg: { pool, magic: { name: "Pele Rochosa" }, fx: [{ target: "rd", value: 10 }] } } });
test("desfazer devolve a reserva que a Pele Rochosa gastou, mesmo se ela acabou ou segurou tudo", async () => {
	const a = hero("Ana", { rd: "10" }); await a.createEmbeddedDocuments("ActiveEffect", [skin(30)]); aim(a);
	const all = asMessage(await T.applyDamageMessage(dmg(8)));
	assert.deepEqual([a.system.attributes.hp.value, a.effects[0].flags.trpg.pool], [40, 22]);
	assert.equal(JSON.parse(created.at(-1).content ?? "{}").undo ?? JSON.parse(all.content).undo, true, "o botão aparece mesmo sem perder PV");
	assert.equal(await undoDamage(all), true);
	assert.equal(a.effects[0].flags.trpg.pool, 30);
	a.effects[0].flags.trpg.pool = 10;
	const id = a.effects[0]._id;
	const last = asMessage(await T.applyDamageMessage(dmg(15)));
	assert.deepEqual([a.system.attributes.hp.value, a.effects.length], [35, 0]);
	assert.equal(await undoDamage(last), true);
	assert.deepEqual([a.system.attributes.hp.value, a.effects.map((e) => [e._id, e.flags.trpg.pool])], [40, [[id, 10]]]);
});
test("desfazer tira o dano por turno que veio junto; se ele já acabou, devolve o resto", async () => {
	const a = hero("Ana"); aim(a);
	const dot = { formulas: ["2d4"], name: "Flecha Ácida", turns: "2", who: "alvo", type: "acid" };
	const card = asMessage(await T.applyDamageMessage(dmg(5, { dot })));
	assert.equal(a.effects.length, 1);
	await undoDamage(card);
	assert.deepEqual([a.system.attributes.hp.value, a.effects.length], [40, 0]);
	const again = asMessage(await T.applyDamageMessage(dmg(5, { dot })));
	await a.effects[0].delete();
	assert.equal(await undoDamage(again), true);
	assert.equal(a.system.attributes.hp.value, 40);
});
test("dois computadores clicam em Desfazer ou Devolver: só o mestre ativo grava, uma vez", async () => {
	const a = hero("Ana"); aim(a);
	const card = asMessage(await T.applyDamageMessage(dmg(15)));
	Object.assign(game.user, { id: "gm2" }); gm.isSelf = false;
	assert.equal(await undoDamage(card), true);
	assert.equal(a.system.attributes.hp.value, 25, "o segundo mestre só pede");
	assert.deepEqual(sent[0], [{ type: "undo", messageId: "m1", kind: "damage", userId: "gm2" }, { recipients: ["gm"] }]);
	game.user.id = "gm"; gm.isSelf = true;
	game.users.get = (id) => ({ gm, p: player, gm2: { id: "gm2", isGM: true }, x: { id: "x", isGM: false } })[id];
	await T.onSocket({ ...sent[0][0], userId: "x" });
	assert.equal(a.system.attributes.hp.value, 25, "quem não é autor nem mestre não desfaz");
	await Promise.all([T.onSocket(sent[0][0]), T.onSocket(sent[0][0]), undoDamage(card)]);
	assert.equal(a.system.attributes.hp.value, 40);
	await a.update({ "system.attributes.hp.value": 37 }); // devolver não passa do máximo
	const use = asMessage({ flags: { trpg: { spent: [{ uuid: "Ana", path: "system.attributes.hp.value", delta: 3 }] } } });
	Object.assign(game.user, player); gm.isSelf = false; sent.length = 0;
	assert.equal(await undoSpent(use), true);
	assert.equal(sent[0][0].kind, "spent");
	game.users.activeGM = null;
	assert.equal(await undoSpent(use), true, "sem mestre conectado, quem lançou devolve sozinho");
	assert.equal(a.system.attributes.hp.value, 40);
	game.users.activeGM = gm;
});
test("“Aplicar a RD” com dois mestres: o dano entra uma vez", async () => {
	const a = hero("Orc", { npc: true });
	const card = asMessage({ flags: { trpg: {} } });
	const ask = { type: "missedRd", messageId: "m1", key: "row0", uuid: "Orc", amount: 5 };
	Object.assign(game.user, { id: "gm2" }); gm.isSelf = false;
	await T.applyMissedRd(card, ask);
	assert.equal(a.system.attributes.hp.value, 40); assert.deepEqual(sent[0], [ask, { recipients: ["gm"] }]);
	game.user.id = "gm"; gm.isSelf = true;
	await Promise.all([T.onSocket(ask), T.applyMissedRd(card, ask)]); await T.onSocket(ask);
	assert.deepEqual([a.system.attributes.hp.value, card.flags.trpg.rdApplied.row0], [35, true]);
});
test("acerto com arma causa pelo menos 1 de dano (p. 226), mesmo com Força negativa; a RD ainda pode zerar", async () => {
	const a = hero("Ana"); aim(a);
	const msg = await T.applyDamageMessage(dmg(-2, { type: "piercing" }));
	assert.equal(a.system.attributes.hp.value, 39);
	assert.match(JSON.parse(msg.content).rows[0].rollText, /Dano 1: 1 perfuração/);
	const mixed = dmg(-1); mixed.flags.trpg.damageParts = [{ type: "slashing", total: -4 }, { type: "fire", total: 3 }];
	await T.applyDamageMessage(mixed);
	assert.equal(a.system.attributes.hp.value, 38);
	const spell = dmg(0, { type: "fire" }); spell.flags.trpg.attackInfo = {};
	await T.applyDamageMessage(spell);
	assert.equal(a.system.attributes.hp.value, 38, "magia de dano 0 continua 0");
	const o = hero("Orc", { rd: "5" }); aim(o);
	await T.applyDamageMessage(dmg(-2));
	assert.equal(o.system.attributes.hp.value, 40);
});
