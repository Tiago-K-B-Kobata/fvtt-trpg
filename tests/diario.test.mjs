import assert from "node:assert/strict";
import test from "node:test";
import { settings } from "./helpers/fake-foundry.mjs";
const D = await import("../module/diario.js");
const U = await import("../module/diario-ui.js");

const T = Date.UTC(2026, 11, 26, 20, 0);
const MIN = 60000;
let n = 0;
const id = () => `e${++n}`;
/** Aplica eventos em sequência, como a ficha faria. */
const run = (steps, diary = {}) => steps.reduce((d, [ev, t = T]) => { const c = D.place(d, ev, t, id); const out = { ...d }; for (const [k, v] of Object.entries(c)) { if (v) out[k] = v; else delete out[k]; } return out; }, diary);
const texts = (d) => D.entries(d).map((e) => D.textOf(e));

test("mudança na ficha vira evento: XP, dinheiro, queda, morte, volta e nível", () => {
	const b = { xp: 100, cp: 1000, hp: 20, dead: false, lv: 3 };
	assert.deepEqual(D.diff(b, { ...b, xp: 400, cp: 250 }), [{ k: "xp", n: 300 }, { k: "money", n: -750 }]);
	assert.deepEqual(D.diff(b, { ...b, hp: -3 }), [{ k: "fall", n: -3 }]);
	assert.deepEqual(D.diff(b, { ...b, hp: 0 }), [{ k: "fall", n: 0 }], "0 PV já cai");
	assert.deepEqual(D.diff(b, { ...b, hp: -30, dead: true }), [{ k: "dead", n: -30 }], "morte não repete a queda");
	assert.deepEqual(D.diff({ ...b, hp: -2 }, { ...b, hp: 5 }), [{ k: "up", n: 5 }]);
	assert.deepEqual(D.diff(b, { ...b, lv: 4 }), [{ k: "level", from: 3, to: 4 }]);
	assert.deepEqual(D.diff(b, { ...b, hp: 7 }), [], "dano comum não entra");
	assert.deepEqual(D.diff({ ...b, lv: 0 }, { ...b, lv: 5, adopted: 5 }), [], "preparar a ficha pronta não é ganhar nível");
	assert.deepEqual(D.diff({ ...b, lv: 5, adopted: 5 }, { ...b, lv: 0 }), [], "nem desfazer a preparação");
});

test("junta o que vem seguido e apaga o que se anula", () => {
	assert.deepEqual(texts(run([[{ k: "xp", n: 300 }], [{ k: "xp", n: 150 }, T + 2 * MIN]])), ["Ganhou 450 XP"]);
	assert.equal(D.entries(run([[{ k: "xp", n: 300 }], [{ k: "xp", n: 150 }, T + 20 * MIN]])).length, 2, "depois de 10 min é outra coisa");
	assert.deepEqual(texts(run([[{ k: "money", n: 5000 }], [{ k: "money", n: -5000 }, T + MIN]])), [], "digitou errado e voltou");
	assert.equal(D.entries(run([[{ k: "money", n: 5000 }], [{ k: "money", n: -200 }, T + MIN]])).length, 2, "ganho e gasto não se misturam");
	assert.deepEqual(texts(run([[{ k: "level", from: 1, to: 2, name: "Mago 2" }], [{ k: "level", from: 2, to: 3, name: "Mago 3" }, T + MIN]])), ["Subiu para o 3º nível (Mago 3)"]);
	assert.deepEqual(texts(run([[{ k: "level", from: 1, to: 2 }], [{ k: "level", from: 2, to: 1 }, T + MIN]])), []);
	assert.equal(D.entries(run([[{ k: "item", n: 1, name: "Corda" }], [{ k: "item", n: 1, name: "Tocha" }]])).length, 2);
	assert.deepEqual(texts(run([[{ k: "fall", n: -3 }], [{ k: "undo" }, T + MIN]])), [], "dano desfeito tira a queda");
});

test("o que a pessoa escreveu ou mudou nunca é juntado nem apagado", () => {
	const d = run([[{ k: "xp", n: 300 }]]);
	const [e] = D.entries(d);
	d[e.id] = { ...d[e.id], text: "XP do dragão" };
	const after = run([[{ k: "xp", n: -300 }, T + MIN]], d);
	assert.deepEqual(texts(after), ["Perdeu 300 XP", "XP do dragão"]);
	const big = Object.fromEntries(Array.from({ length: D.LIMIT }, (_, i) => [`k${i}`, i === 0 ? { t: i, k: "note", text: "minha nota" } : { t: i, k: "xp", n: 1 }]));
	const c = D.place(big, { k: "rest" }, T, id);
	assert.deepEqual(Object.keys(c).filter((k) => c[k] === null), ["k1"], "passou do limite: sai o automático mais velho, não a nota");
});

test("textos claros", () => {
	const one = (ev) => D.textOf({ t: T, ...ev });
	assert.equal(one({ k: "money", n: 1250 }), "Ganhou 12 TO e 5 TP");
	assert.equal(one({ k: "money", n: -3 }), "Gastou 3 T$");
	assert.equal(one({ k: "item", n: 1, name: "Espada longa" }), "Recebeu Espada longa");
	assert.equal(one({ k: "item", n: 3, name: "Poção" }), "Recebeu 3 × Poção");
	assert.equal(one({ k: "item", n: -1, name: "Poção", used: true }), "Gastou Poção");
	assert.equal(one({ k: "item", n: -1, name: "Escudo" }), "Saiu do inventário: Escudo");
	assert.equal(one({ k: "level", from: 0, to: 1, name: "Mago 1" }), "Personagem criado (Mago 1)");
	assert.equal(one({ k: "level", from: 4, to: 3 }), "Voltou ao 3º nível");
	assert.equal(one({ k: "fight", n: 1, name: "Ogro" }), "Lutou contra Ogro (1 rodada)");
});

test("inimigos do combate: junta iguais e nunca conta o que está escondido", () => {
	const c = (name, o = {}) => ({ name, hidden: false, actor: { type: "npc" }, token: { disposition: -1 }, ...o });
	assert.equal(D.foesOf([c("Goblin (1)"), c("Goblin (2)"), c("Ogro"), c("Assassino", { hidden: true }), c("Guarda", { token: { disposition: 1 } }), c("Valen", { actor: { type: "character" }, token: { disposition: 1 } })]), "2 × Goblin e Ogro");
	assert.equal(D.foesOf([]), "");
	assert.match(D.foesOf(["A", "B", "C", "D", "E", "F", "G"].map((x) => c(x))), /A, B, C, D, E e mais 2/);
});

/* ---- ligação com a ficha ---- */
function sheet(o = {}) {
	const a = { uuid: "Actor.a", type: "character", isOwner: true, name: "Valen", flags: { trpg: {} }, items: [], itemTypes: { class: [{ name: "Mago", system: { levels: 1 } }] },
		system: { details: { xp: { value: 0 }, level: 1 }, currency: { pp: 0, gp: 0, sp: 0, cp: 0 }, attributes: { hp: { value: 10, max: 10, state: "ok" } } }, saved: [], ...o };
	a.update = async (u, opt) => { a.saved.push([u, opt]); for (const [k, v] of Object.entries(u)) { const id = k.replace("flags.trpg.diary.", ""); const d = (a.flags.trpg.diary ??= {}); if (id.startsWith("-=")) delete d[id.slice(2)]; else d[id] = v; } };
	return a;
}
const change = (a, changed, fn, options = {}, user = "me") => { D.beforeUpdate(a, changed, options); fn(); D.afterUpdate(a, changed, options, user); };
const me = () => { settings.set("trpg.autoDiary", true); globalThis.game.user = { id: "me" }; foundry.utils.randomID = id; };

test("ganhar XP e ouro na mesma gravação dá uma só gravação no diário", async () => {
	me();
	const a = sheet();
	change(a, { system: { details: { xp: { value: 300 } }, currency: { gp: 5 } } }, () => { a.system.details.xp.value = 300; a.system.currency.gp = 5; });
	await D.flushDiary(a);
	assert.equal(a.saved.length, 1);
	assert.deepEqual(texts(a.flags.trpg.diary).sort(), ["Ganhou 300 XP", "Ganhou 5 TO"]);
});

test("só anota no computador de quem mudou; ajuste desligado e gravação silenciosa não anotam", async () => {
	me();
	const a = sheet();
	const up = () => { a.system.details.xp.value += 10; };
	const ch = { system: { details: { xp: { value: 1 } } } };
	change(a, ch, up, {}, "outro");
	change(a, ch, up, { trpgDiary: false });
	settings.set("trpg.autoDiary", false);
	change(a, ch, up);
	await D.flushDiary(a);
	assert.equal(a.saved.length, 0);
	settings.set("trpg.autoDiary", true);
	change({ ...a, type: "npc" }, ch, up);
	await D.flushDiary(a);
	assert.equal(a.saved.length, 0, "NPC não tem diário automático");
});

test("itens: recebe, gasta e perde; o que vem do nível, da forma e a munição gasta ficam de fora", async () => {
	me();
	const a = sheet();
	const it = (name, o = {}) => ({ name, type: "loot", parent: a, flags: {}, system: { quantity: 1 }, ...o });
	D.itemCreated(it("Rubi"), {}, "me");
	D.itemCreated(it("Fúria", { type: "feat" }), {}, "me");
	D.itemCreated(it("Garras", { type: "weapon", flags: { trpg: { form: true } } }), {}, "me");
	D.itemCreated(it("Adaga", { type: "weapon", flags: { trpg: { plan: "x" } } }), {}, "me");
	const potion = it("Poção", { type: "consumable", system: { quantity: 3, consumableType: "potion" } });
	const arrows = it("Flechas", { type: "consumable", system: { quantity: 20, consumableType: "ammo" } });
	for (const p of [potion, arrows]) { const opt = {}; D.beforeItem(p, { system: { quantity: 1 } }, opt); p.system.quantity -= 1; D.itemUpdated(p, { system: { quantity: 1 } }, opt, "me"); }
	D.itemDeleted(it("Escudo"), {}, "me");
	await D.flushDiary(a);
	assert.deepEqual(texts(a.flags.trpg.diary).sort(), ["Gastou Poção", "Recebeu Rubi", "Saiu do inventário: Escudo"]);
});

test("fim do combate anota em cada personagem, uma vez", async () => {
	me();
	const a = sheet();
	const combat = { round: 3, combatants: [{ name: "Valen", actor: a, token: { disposition: 1 } }, { name: "Ogro", actor: { type: "npc" }, token: { disposition: -1 } }] };
	D.combatEnded({ ...combat, round: 0 }, {}, "me");
	D.combatEnded(combat, {}, "outro");
	D.combatEnded(combat, {}, "me");
	await D.flushDiary(a);
	assert.deepEqual(texts(a.flags.trpg.diary), ["Lutou contra Ogro (3 rodadas)"]);
});

test("a tela agrupa por dia, mostra o mais novo primeiro e escapa o texto", () => {
	const now = new Date(2026, 11, 26, 21, 0).getTime();
	const day = 86400000;
	const list = [{ id: "a", t: now - MIN, k: "note", text: "<b>oi</b>" }, { id: "b", t: now - day, k: "xp", n: 100 }, { id: "c", t: now - 9 * day, k: "rest" }];
	const html = U.diaryHTML({ entries: list, now, editable: true });
	assert.ok(html.indexOf("Hoje") < html.indexOf("Ontem") && html.indexOf("Ontem") < html.indexOf("17 de dezembro"));
	assert.ok(html.includes("&#60;b&#62;oi") && !html.includes("<b>oi"));
	const many = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, t: now - i * MIN, k: i % 2 ? "xp" : "note", n: 1, text: i % 2 ? undefined : "nota" }));
	const few = U.diaryHTML({ entries: many, now, editable: true, shown: 6 });
	assert.equal(few.match(/data-diary-id/g).length, 6);
	assert.match(few, /Mostrar mais antigos \(24\)/);
	assert.equal(U.diaryHTML({ entries: many, now, kind: "note", shown: 99 }).match(/data-diary-id/g).length, 15);
	assert.ok(!U.diaryHTML({ entries: list, now, editable: false }).includes("textarea"), "quem só vê não escreve");
	assert.equal(U.diaryHTML({ entries: [], now, editable: false }), "");
});
