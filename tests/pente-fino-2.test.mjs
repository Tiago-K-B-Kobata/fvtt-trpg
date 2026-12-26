// Segundo pente fino (26/12): no Foundry v14 o efeito vencido não é apagado sozinho, e entradas ruins nas ferramentas do mestre
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeActor } from "./helpers/fake-foundry.mjs";
import * as R from "../module/combat-rules.js";
import { encounter } from "../module/encontro.js";
import { rollTreasure } from "../module/tesouro.js";
import { readSheet } from "../module/ficha-arquivo.js";
const src = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const read = (f) => JSON.parse(src(`data/livros/${f}.json`));

test("efeito em rodadas vence pelo relógio do mundo (6 s cada), mesmo sem o Foundry apagar", () => {
	const fx = { duration: { value: 10, units: "rounds" }, start: { time: 1000 } };
	assert.equal(R.overdue(fx, 1059), null); assert.equal(R.overdue(fx, 1060), 0); assert.equal(R.overdue(fx, 1160), 100);
	assert.equal(R.overdue({ duration: { value: 1, units: "hours", expired: true }, start: {} }, 5), 0, "outras unidades: vale o que o Foundry diz");
	assert.equal(R.overdue({ duration: {}, start: { time: 0 } }, 9e9), null, "sem duração nunca vence");
});
test("varredura: apaga o vencido do sistema, poupa quem está em combate, o que não é nosso e o que ainda dura; não apaga duas vezes", async () => {
	const { sweepExpired } = await import("../module/condition-effects.js");
	const old = Object.fromEntries(["game", "foundry", "CONFIG"].map((k) => [k, globalThis[k]])), said = [], gone = [];
	const actor = (name, effects, o = {}) => { const a = { uuid: name, name, hasPlayerOwner: true, effects: [], ...o }; a.effects = effects.map((e, i) => ({ uuid: `${name}.${i}`, name: e.n, statuses: new Set(e.st ?? []), flags: e.f ? { trpg: e.f } : {}, duration: { value: e.r, units: "rounds" }, start: { time: 0 }, parent: a, delete: async (opt) => { gone.push([e.n, opt.trpgLate]); } })); return a; };
	const fighter = actor("Lutador", [{ n: "Na luta", r: 2, f: {} }]);
	globalThis.CONFIG = { ...old.CONFIG, time: { roundTime: 6 } };
	globalThis.game = { users: Object.assign([{ isGM: true, id: "g" }], { activeGM: { isSelf: true } }), time: { worldTime: 60 }, scenes: [], combats: [{ started: true, combatants: [{ actor: fighter }] }],
		actors: [actor("Valen", [{ n: "Fúria", r: 5, f: { toggleItem: "x" } }, { n: "Longa", r: 100, f: {} }, { n: "Cego", r: 1, st: ["cego"] }, { n: "De módulo", r: 1 }]), fighter] };
	globalThis.foundry = { ...old.foundry, utils: { ...old.foundry?.utils, escapeHTML: (x) => x }, documents: { ChatMessage: { create: async (m) => said.push(m), getSpeaker: () => ({}) } } };
	try {
		await Promise.all([sweepExpired(), sweepExpired()]);
		assert.deepEqual(gone, [["Fúria", 30], ["Cego", 54]]); assert.equal(said.length, 1); assert.match(said[0].content, /Fúria.*Cego/s);
		game.users.activeGM = { isSelf: false }; await sweepExpired(); assert.equal(gone.length, 2, "só o mestre ativo grava");
	} finally { Object.assign(globalThis, old); }
	assert.match(src("trpg.js"), /Hooks\.on\("updateWorldTime", sweepExpired\)/);
});
test("ND negativo não tira XP; quantidade absurda não trava o tesouro", () => {
	const e = encounter([{ name: "x", cr: "-2", count: 1 }], [{ level: 1 }]); assert.equal(e.each, 0); assert.equal(e.total, 0);
	const t0 = Date.now(), lib = { treasure: read("basico-tesouro") }; rollTreasure([{ kind: "padrao", nd: 1, count: 1e9 }], lib, (n) => 1 + (n >> 1)); assert.ok(Date.now() - t0 < 3000);
});
test("arquivo de ficha malformado é recusado com aviso, sem quebrar", () => {
	const ok = { type: "character", name: "X", system: {}, items: [] }, wrap = (o, allies = []) => JSON.stringify({ format: JSON.parse(JSON.stringify(readSheet(JSON.stringify(ok)).file)).format, version: 1, actor: { ...ok, ...o }, allies });
	assert.ok(readSheet(wrap({})).file);
	for (const o of [{ system: null }, { system: [] }, { items: [null] }, { items: ["a"] }]) assert.ok(readSheet(wrap(o)).problem, JSON.stringify(o));
	assert.ok(readSheet(wrap({ _id: "x" }, [{ ...ok, _id: "x" }])).problem, "dois com o mesmo código");
	assert.ok(readSheet(wrap({ _id: "x" }, [{ ...ok, _id: "y" }])).file);
});
test("metade do dano contínuo em habilidade, repetir reserva antes de rolar, e CA lê o formato novo dos efeitos", () => {
	assert.match(src("module/dot.js"), /Math\.floor\(.*mult\)/); const r = src("module/repetir.js"); assert.ok(r.indexOf('"flags.trpg.rerolled": true') < r.indexOf(".reroll()"));
	assert.match(src("module/actor/sheets/base.js"), /e\.system\?\.changes \?\? e\.changes/);
});
test("regra da mesa: nada temporário muda PV ou PM máximos (dano de habilidade, magia, amuleto); só a perda permanente de Constituição", () => {
	const pools = (flags, items = []) => { const a = makeActor({ level: 5, abilities: { con: 14, int: 16 }, flags, items }); a.system.attributes.hp.max = 40; a.system.attributes.mp.max = 20; a.prepareDerivedData(); return [a.system.attributes.hp.max, a.system.attributes.mp.max]; };
	const amulet = { id: "am", type: "equipment", name: "Amuleto da saúde +4", flags: { trpg: { fx: [{ target: "con", value: 4 }] } }, system: { equipped: true } };
	for (const f of [{}, { abilityTemp: { con: 4 } }, { abilityTemp: { con: -4, int: -6 } }, { abilityDamage: { con: 3 } }, { abilityDamage: { int: 4 } }]) assert.deepEqual(pools(f), [40, 20], JSON.stringify(f));
	assert.deepEqual(pools({}, [amulet]), [40, 20]);
	assert.deepEqual(pools({ abilityLoss: { con: 4 } }), [30, 20]);
	const gives = (name, value) => ({ id: name, type: "feat", name, flags: { trpg: { fx: [{ target: "mp", value }] } }, system: {} });
	assert.deepEqual(pools({}, [{ ...gives("Anel do arcano", 5), type: "equipment", system: { equipped: true } }]), [40, 25], "acessório que dá PM continua dando");
	assert.deepEqual([pools({}, [gives("Magia Poderosa", "@int")]), pools({ abilityTemp: { int: 6 } }, [gives("Magia Poderosa", "@int")]), pools({ abilityDamage: { int: 6 } }, [gives("Magia Poderosa", "@int")])].map((x) => x[1]), [23, 23, 23], "poder que soma o modificador usa o da ficha");
});
test("RE em pares seguidos, com o número antes ou depois", () => {
	assert.deepEqual(R.parseRE("fogo 10 frio 5"), { fire: 10, cold: 5 }); assert.deepEqual(R.parseRE("10 fogo e 5 frio"), { fire: 10, cold: 5 }); assert.deepEqual(R.parseRE("resistência a fogo e frio 10"), { fire: 10, cold: 10 });
});
test("Inspirar Grandeza não apaga PV temporários de outra fonte; cansaço desconta o tempo já passado", async () => {
	const { afterToggle } = await import("../module/habilidade-ativa.js");
	const run = async (temp, later) => { const a = { effects: [], system: { attributes: { hp: { temp } } }, update: async (u) => { a.system.attributes.hp.temp = u["system.attributes.hp.temp"]; } }; const it = { id: "i", actor: a, system: {}, flags: { trpg: { tempHp: 5 } }, update: async (u) => { it.flags.trpg.tempGiven = u["flags.trpg.tempGiven"]; } }; await afterToggle(it, true); const on = a.system.attributes.hp.temp; if (later !== undefined) a.system.attributes.hp.temp = later; await afterToggle(it, false); return [on, a.system.attributes.hp.temp]; };
	assert.deepEqual(await run(20), [20, 20]); assert.deepEqual(await run(0), [5, 0]); assert.deepEqual(await run(0, 2), [5, 0]); assert.deepEqual(await run(0, 12), [5, 12]);
	assert.match(src("module/habilidade-ativa.js"), /MINUTE - Math\.floor\(late \/ 6\)/);
});
test("trocar de classe pede de novo a perícia do Foco; de dois talentos iguais, um fica; treino mudado à mão fica ao desfazer", async () => {
	const { cleanPlan } = await import("../module/assistente.js"); const { lib, hero, lv, P, F, blank, store } = await import("./helpers/ficha.mjs");
	const two = cleanPlan({ ...hero(), levels: [{ ...lv("guerreiro"), feats: [{ id: "esquiva" }], raceFeats: { "race-feats": [{ id: "esquiva" }] } }] }, lib); assert.equal(JSON.stringify(two).split('"esquiva"').length - 1, 1);
	const focus = cleanPlan({ ...hero(), levels: [{ ...lv("mago"), feats: [{ id: "foco-em-pericia", choice: "inti" }] }] }, lib); assert.ok(!JSON.stringify(focus.levels).includes('"inti"'));
	const base = { ...hero(), levels: [{ ...lv("guerreiro"), skills: ["ath"] }] }, doc = store(blank(), F.planChanges(blank(), base, lib)); assert.equal(doc.system.skills.ath.value, 1);
	const less = { ...base, levels: [lv("guerreiro")] }; assert.equal(F.planChanges(doc, less, lib).actor["system.skills.ath.value"], 0); doc.system.skills.ath.value = 2; assert.equal(F.planChanges(doc, less, lib).actor["system.skills.ath.value"], undefined);
	assert.ok(P);
});
test("dissipar magia mantida usa o nível e a CD de quem lançou; cópia devolvida não apaga a preparada depois", async () => {
	const { activeMagic } = await import("../module/magia-ativa.js"); assert.deepEqual(activeMagic([{ name: "x", flags: { trpg: { active: { level: 3, dc: 17 } } } }]).map((m) => [m.level, m.dc]), [[3, 17]]);
	const { spentOf } = await import("../module/desfazer.js"); const old = globalThis.foundry; globalThis.foundry = { ...old, utils: { ...old?.utils, getProperty: (o, p) => p.split(".").reduce((a, k) => a?.[k], o) } };
	try { assert.deepEqual(spentOf({ uuid: "u", spellCostPM: 4, flags: { trpg: { preparedCount: 3, preparedCosts: [3, 3, 5] } } }, { "flags.trpg.preparedCosts": [3, 5] })[0].took, [3]); assert.deepEqual(spentOf({ uuid: "u", spellCostPM: 4, flags: { trpg: { preparedCount: 2 } } }, { "flags.trpg.preparedCosts": [4] })[0].took, [4], "magia antiga, sem registro"); } finally { globalThis.foundry = old; }
});
test("perder a concentração acaba com os efeitos daquela magia em todos, e só dela", async () => {
	const { concentrationGone } = await import("../module/magia-ativa.js"); const old = globalThis.game, gone = [];
	const fx = (n, by, extra = {}) => ({ flags: { trpg: { magic: { name: n, caster: by }, ...extra } }, delete: async () => gone.push(`${n}/${by}`) });
	globalThis.game = { users: { activeGM: { isSelf: true } }, scenes: [], actors: [{ effects: [fx("Bênção", "A"), fx("Bênção", "B"), fx("Escudo", "A")] }, { effects: [fx("Bênção", "A"), fx("Bênção", "A", { summon: {} })] }] };
	try { await concentrationGone({ parent: { uuid: "A" }, flags: { trpg: { concentration: { name: "Bênção" } } } }); } finally { globalThis.game = old; }
	assert.deepEqual(gone, ["Bênção/A", "Bênção/A"]);
});
test("Ataque Furtivo vem marcado contra desprevenido e ao flanquear corpo a corpo; sem isso, não", async () => {
	const { itemSituational } = await import("../module/efeitos.js"); const old = globalThis.game.user, was = globalThis.game.settings;
	const a = makeActor({ level: 5, items: [{ id: "w", type: "weapon", name: "Adaga", system: { equipped: true, actionType: "mwak" } }, { id: "s", type: "feat", name: "Ataque furtivo", flags: { trpg: { fx: [{ target: "damage", value: "3d6", when: "alvo desprevenido ou flanqueado (até 9m)", vs: { open: true } }] } }, system: {} }] });
	const on = (statuses, flanked) => { globalThis.game.user = { targets: new Set([{ actor: { statuses: new Set(statuses), effects: [], items: [], system: {} } }]) }; return itemSituational(a, a.items.get("w"), "damage", flanked).find((c) => /3d6/.test(c.value)).active; };
	try { globalThis.game.settings = { get: () => "automatico" }; assert.deepEqual([on([], false), on([], true), on(["desprevenido"], false)], [false, true, true]); } finally { globalThis.game.user = old; globalThis.game.settings = was; }
});
test("Destreza ainda em 0 mantém a paralisia quando só a Força volta", () => { assert.match(src("module/dano-habilidade.js"), /AT_ZERO\[x\] === AT_ZERO\[k\] && zero\(x\)/); });
test("Espada de Energia usa Inteligência, como no livro", () => { assert.match(JSON.stringify(JSON.parse(src("data/acervo-magias.json")).spells.find((s) => s.id === "espada-de-energia").effect), /4d8\+@abilities\.int\.mod\+4/); });
test("tokens neutros não flanqueiam entre si; aliados sim", async () => {
	const { readPosition } = await import("../module/posicao.js"); const at = (x, side) => ({ box: { x, y: 0, side: 1 }, side, able: true });
	assert.equal(readPosition(at(0, 0), at(1, 0), [at(2, 0)]).flanking, false); assert.equal(readPosition(at(0, 1), at(1, -1), [at(2, 1)]).flanking, true);
});
test("curar acima de 0 PV acorda de quem caiu pelos PV, não de magia nem de habilidade em 0", async () => {
	const { syncVitals } = await import("../module/defesas.js"); const gone = [], fx = (n, flags = {}, duration = {}) => ({ name: n, statuses: new Set(["inconsciente"]), flags: { trpg: flags }, duration, start: {}, delete: async () => gone.push(n) });
	await syncVitals({ statuses: new Set(["inconsciente"]), effects: [fx("pv"), fx("sono", { magic: { name: "Sono" } }), fx("sab", { abilityZero: "wis" }), fx("prazo", {}, { value: 3, units: "rounds" })], system: { attributes: { hp: { value: 1, state: "ok" } }, details: {} } }, -1);
	assert.deepEqual(gone, ["pv"]);
});
test("consumível sem período de usos gasta a quantidade; consumo negativo não cria munição", () => {
	const a = makeActor({ items: [{ id: "p", type: "consumable", name: "Poção", system: { quantity: 2, uses: { value: 0, max: 0, per: "", autoDestroy: true } } }] }), p = a.items.get("p");
	assert.equal(p._getUsageUpdates({ consumeQuantity: true }).itemUpdates["system.quantity"], 1); p.system.quantity = 0; assert.equal(p._getUsageUpdates({ consumeQuantity: true }), false);
	assert.match(src("module/item/entity.js"), /Math\.max\(0, Number\(consume\.amount/);
});
test("bastão metamágico: magia cancelada devolve a carga e continua armada", async () => {
	const { returnRod } = await import("../module/poderes.js"); const log = [], old = globalThis.foundry; globalThis.foundry = { ...old, utils: { ...old?.utils, getProperty: (o, p) => p.split(".").reduce((a, k) => a?.[k], o) } };
	const rod = { uuid: "R", power: "x" }, item = { uuid: "R", flags: { trpg: { used: 1 } }, update: async (u) => log.push(["item", u]) }, actor = { items: [item], update: async (u) => log.push(["ator", u]) }, spell = { actor, update: async (u) => log.push(["magia", u]) };
	try { await returnRod(spell, rod, [{ uuid: "R", path: "flags.trpg.used", delta: -1 }]); await returnRod(spell, rod, []); } finally { globalThis.foundry = old; }
	assert.deepEqual(log, [["item", { "flags.trpg.used": 0 }], ["magia", { "flags.trpg.rod": null }], ["ator", { "flags.trpg.rod": rod }]]);
});
test("morto que recebe cura e segue negativo fica inconsciente; quem o mestre acordou à mão, não volta a cair", async () => {
	const { vitalConditions } = await import("../module/defesas.js");
	assert.deepEqual(vitalConditions({ before: -30, now: -4, state: "negativo", wasDead: true }).add, ["inconsciente"]); assert.deepEqual(vitalConditions({ before: -2, now: -4, state: "negativo" }).add, []);
});
test("dano não letal derruba e não mata; desarmado sem o talento já é não letal, e a caixa inverte", async () => {
	const { isSoft, softDamage } = await import("../module/target-results.js");
	assert.equal(softDamage(12, { value: 2, deathAt: -10 }), 11); assert.equal(softDamage(5, { value: 20, deathAt: -10 }), 5); assert.equal(softDamage(50, { value: 2, temp: 4, deathAt: -10 }), 15); assert.equal(softDamage(9, { value: 3, deathAt: 0 }), 9); assert.equal(softDamage(9, { value: -9, deathAt: -10 }), 0);
	const w = (name, feats = []) => ({ type: "weapon", name, actor: { items: feats.map((n) => ({ type: "feat", name: n })) } });
	assert.deepEqual([isSoft(w("Espada longa")), isSoft(w("Espada longa"), ["sit-naoletal"]), isSoft(w("Ataque desarmado")), isSoft(w("Ataque desarmado"), ["sit-naoletal"]), isSoft(w("Ataque desarmado", ["Ataque Desarmado Aprimorado"]))], [false, true, true, false, false]);
});
test("devolver magia depois de descansar não passa do PM máximo; antes, volta tudo", async () => {
	const { undoSpent } = await import("../module/desfazer.js"); const old = [globalThis.fromUuid, globalThis.game.users, globalThis.foundry]; const get = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
	globalThis.foundry = { ...old[2], utils: { ...old[2]?.utils, getProperty: get } }; globalThis.game.users = { activeGM: { isSelf: true } };
	const back = async (value) => { const d = { isOwner: true, system: { attributes: { mp: { value, max: 31 } } }, update: async (u) => { d.system.attributes.mp.value = u["system.attributes.mp.value"]; } }; globalThis.fromUuid = async () => d; await undoSpent({ flags: { trpg: { spent: [{ uuid: "a", path: "system.attributes.mp.value", delta: 3 }] } }, setFlag: async () => {} }); return d.system.attributes.mp.value; };
	try { assert.deepEqual([await back(20), await back(30), await back(31)], [23, 31, 31]); } finally { [globalThis.fromUuid, globalThis.game.users, globalThis.foundry] = old; }
});
test("a passagem do tempo não apaga efeito de outro módulo; condição nossa e condição sem marca, sim", async () => {
	const { isOurs } = await import("../module/condition-effects.js"); const st = new Set(["cego"]);
	assert.deepEqual([isOurs({ flags: { outro: { x: 1 } }, statuses: st }), isOurs({ flags: { outro: {}, trpg: { timed: true } }, statuses: st }), isOurs({ flags: {}, statuses: st }), isOurs({ flags: { core: {} }, statuses: st }), isOurs({ flags: {}, statuses: new Set() })], [false, true, true, true, false]);
});
test("Inspirar Grandeza ligada antes da atualização ainda tira os PV temporários ao desligar", async () => {
	const { afterToggle } = await import("../module/habilidade-ativa.js"); const a = { effects: [], system: { attributes: { hp: { temp: 5 } } }, update: async (u) => { a.system.attributes.hp.temp = u["system.attributes.hp.temp"]; } };
	await afterToggle({ id: "i", actor: a, system: {}, flags: { trpg: { tempHp: 5 } }, update: async () => {} }, false); assert.equal(a.system.attributes.hp.temp, 0);
});
