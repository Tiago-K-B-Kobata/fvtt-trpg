// Soltar um item do compêndio na ficha, com o sistema inteiro carregado; e os compêndios gravados conferem com os livros.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fire } from "./helpers/mundo.mjs";
await import("../trpg.js"); for (const h of ["init", "i18nInit", "setup", "ready"]) await fire(h);
const root = new URL("../", import.meta.url), warned = []; let asked = null, answer = null;
globalThis.fetch = async (u) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(new URL(String(u).replace(/^systems\/[^/]+\//, ""), root), "utf8")) });
ui.notifications.warn = (t) => warned.push(t); foundry.utils.escapeHTML ??= (t) => t; foundry.applications.api.DialogV2 = { prompt: async (o) => { asked = o; return answer; } };
const { dropFromBook } = await import("../module/apps/compendio.js"), W = (await import("../module/apps/wizard.js")).default, opened = []; W.prototype.render = function () { opened.push([this.mode, this.pick]); return this; };
const actor = (o = {}) => ({ uuid: "Actor.x", name: "Ana", type: "character", items: [], flags: { trpg: {} }, system: { details: { level: 0, xp: { value: 0 } }, skills: { ath: { value: 1 }, acr: { value: 0 } } }, ...o }), book = (kind, id) => ({ name: id, type: "feat", flags: { trpg: { compendio: { kind, id, book: "basico" } } } });
test("ficha vazia: raça e classe abrem o assistente; prestígio avisa", async () => {
	assert.equal(await dropFromBook(actor(), book("race", "anao")), true); assert.equal(await dropFromBook(actor(), book("class", "mago")), true); assert.deepEqual(opened, [["create", { race: "anao" }], ["create", { class: "mago" }]]);
	const { loadLibrary } = await import("../module/apps/wizard.js"), p = (await loadLibrary()).classes.find((c) => c.prestige); assert.equal(await dropFromBook(actor(), book("class", p.id)), true); assert.match(warned.at(-1), /prestígio/); assert.equal(opened.length, 2);
});
test("ficha à mão recebe a classe direto; raça em ficha com níveis e em NPC só avisa", async () => {
	const made = actor({ items: [{ type: "class" }], system: { details: { level: 3, xp: { value: 0 } }, skills: {} } }); assert.equal(await dropFromBook(made, book("class", "mago")), null); assert.equal(await dropFromBook(made, book("race", "anao")), true); assert.match(warned.at(-1), /já tem níveis/); assert.equal(await dropFromBook(actor({ type: "npc" }), book("race", "anao")), true); assert.equal(opened.length, 2);
});
test("talento com escolha pergunta; fechar a janela não põe nada; sem escolha e item comum entram direto", async () => {
	answer = "Espada Longa"; const got = await dropFromBook(actor({ items: [{ type: "class", system: {}, flags: {} }], }), book("feat", "foco-em-arma")); assert.match(got.item.name, /Espada Longa/); assert.match(asked.content, /Machado/); answer = null; assert.equal(await dropFromBook(actor({ items: [{ type: "class", system: {}, flags: {} }], }), book("feat", "foco-em-arma")), true);
	assert.equal((await dropFromBook(actor({ items: [{ type: "class", system: {}, flags: {} }], }), book("feat", "vontade-de-ferro"))).item.name, "Vontade de Ferro"); assert.equal(await dropFromBook(actor(), { name: "x", flags: {} }), null);
	const n = warned.length; assert.equal(await dropFromBook(actor(), book("feat", "vontade-de-ferro")), true); assert.match(warned.at(-1), /Crie o personagem primeiro/); assert.equal(warned.length, n + 1);
});
test("system.json aponta para pastas que existem, e o compêndio de criaturas é só do mestre", () => {
	const s = JSON.parse(fs.readFileSync(new URL("system.json", root), "utf8")); for (const p of s.packs) { assert.match(fs.readFileSync(new URL(`${p.path}/CURRENT`, root), "utf8"), /^MANIFEST-\d+\n$/, `${p.name}: a CRLF here keeps LevelDB from opening`); }
	const listed = (l) => l.flatMap((f) => [...f.packs, ...listed(f.folders ?? [])]); assert.deepEqual(listed(s.packFolders).sort(), s.packs.map((p) => p.name).sort()); assert.equal(s.packs.find((p) => p.name === "criaturas").ownership.PLAYER, "NONE");
});
test("a feat dropped alone gives what it promises: training, proficiency, and more each time it repeats", async () => {
	const log = [], a = actor({ items: [{ type: "class", system: {}, flags: {} }], update: async (u) => log.push(u) }); a.system.traits = { armorProf: { value: ["lgt"], custom: "" }, weaponProf: { value: [], custom: "Katana" } }; answer = "acr";
	const skill = await dropFromBook(a, book("feat", "treino-em-pericia")); await skill.after(); assert.deepEqual(log.pop(), { "system.skills.acr.value": 1 }); assert.ok(!asked.content.includes('value="ath"'), "only untrained skills are offered");
	await (await dropFromBook(a, book("feat", "usar-armaduras-medias"))).after(); assert.deepEqual(log.pop(), { "system.traits.armorProf.value": ["lgt", "med"] }); await (await dropFromBook(a, book("feat", "usar-armaduras-leves"))).after(); assert.equal(log.length, 0, "already had it");
	answer = "Chicote"; await (await dropFromBook(a, book("feat", "usar-arma-exotica"))).after(); assert.deepEqual(log.pop(), { "system.traits.weaponProf.custom": "Katana; Chicote" });
	const made = []; a.createEmbeddedDocuments = async (_t, l) => made.push(...l); const { loadLibrary } = await import("../module/apps/wizard.js"), trick = (await loadLibrary()).spells.find((x) => x.lists?.arcana === 0); answer = trick.id; await (await dropFromBook(a, book("feat", "estudioso-arcano"))).after(); assert.deepEqual(made.map((x) => [x.name, x.type, x.system.level]), [[trick.name, "spell", 0]]);
	const first = await dropFromBook(a, book("feat", "poder-magico")); a.items.push(first.item); const second = await dropFromBook(a, book("feat", "poder-magico")); assert.deepEqual([first.item.flags.trpg.vez, second.item.flags.trpg.vez], [1, 2]); answer = null;
});
test("dropping again with the builder open adds to it instead of being ignored", async () => {
	const { openWizard } = await import("../module/apps/wizard.js"), taken = [], win = { bringToFront() {}, wizard: { take: (p) => taken.push(p) } }, was = foundry.applications.instances; foundry.applications.instances = { get: () => win };
	try { await openWizard(actor(), "create", { class: "mago" }); win.wizard = null; win.pick = { race: "anao" }; await openWizard(actor(), "create", { class: "mago" }); } finally { foundry.applications.instances = was; }
	assert.deepEqual([taken, win.pick], [[{ class: "mago" }], { race: "anao", class: "mago" }]);
});
test("a book the GM turned off stays off, and allies take no player race or class", async () => {
	const { loadLibrary } = await import("../module/apps/wizard.js"), { withPick, wizardState } = await import("../module/assistente-ui.js"), lib = await loadLibrary(), extra = lib.races.find((r) => r.book && !r.ally), off = { ...lib, off: new Set([extra.book]) }, n = opened.length;
	assert.equal(withPick(wizardState({ mode: "create", lib }), lib, { race: extra.id }).plan.race.id, extra.id); assert.equal(withPick(wizardState({ mode: "create", lib }), off, { race: extra.id }).plan.race.id, "");
	const get = game.settings.get, { BOOKS } = await import("../module/apps/wizard.js"), key = BOOKS.find((b) => b.id === extra.book).setting; game.settings.get = (s, k) => (k === key ? false : get.call(game.settings, s, k)); try { assert.equal(await dropFromBook(actor(), book("race", extra.id)), true); } finally { game.settings.get = get; } assert.match(warned.at(-1), /desligou o livro/);
	const pet = actor({ items: [{ type: "class" }], flags: { trpg: { ally: { of: "Actor.dono" } } } }); for (const x of [book("class", "mago"), book("race", "anao")]) assert.equal(await dropFromBook(pet, x), true); assert.match(warned.at(-1), /sobem com o dono/); assert.equal(opened.length, n);
	const plan = { ally: "companheiro", race: { id: "companheiro-animal", picks: [], choices: {} }, abilities: {}, levels: [{ class: "companheiro-animal" }] }, ui = { mode: "levelup", plan }; assert.equal(withPick(ui, lib, { class: "mago" }), ui);
});
test("traits ask for their option and darkvision reaches the sheet", async () => {
	const log = [], a = actor({ update: async (u) => log.push(u) }); a.system.attributes = { senses: { darkvision: 0 } }; const trait = (race, id) => ({ name: id, type: "feat", flags: { trpg: { compendio: { kind: "trait", id: race, book: "basico", trait: id } } } });
	answer = "agua"; const q = await dropFromBook(a, trait("qareen", "descendencia")); assert.match(asked.content, /água/); assert.ok(q.item.flags.trpg.fx.length > 0 && /água/i.test(JSON.stringify(q.item))); answer = null; assert.equal(await dropFromBook(a, trait("qareen", "descendencia")), true);
	await (await dropFromBook(a, trait("anao", "escuro"))).after(); assert.deepEqual(log, [{ "system.attributes.senses.darkvision": 18 }]); a.system.attributes.senses.darkvision = 36; await (await dropFromBook(a, trait("anao", "escuro")))?.after(); assert.equal(log.length, 1, "never lowers it");
});
test("a book turned off blocks every kind for players; the GM may still hand out single entries", async () => {
	const get = game.settings.get, { BOOKS } = await import("../module/apps/wizard.js"), key = BOOKS.find((b) => b.id === "racas").setting, gm = game.user, x = (kind) => ({ name: "Coisa", flags: { trpg: { compendio: { kind, id: "nada", book: "racas" } } } }); game.settings.get = (s, k) => (k === key ? false : get.call(game.settings, s, k));
	try { game.user = { ...gm, isGM: false }; for (const k of ["item", "feature", "trait", "spell", "feat"]) assert.equal(await dropFromBook(actor(), x(k)), true, k); game.user = { ...gm, isGM: true }; assert.equal(await dropFromBook(actor(), x("item")), null); } finally { game.settings.get = get; game.user = gm; }
});
test("a class dropped while the builder is completing choices is refused, not sent to a step that does not exist", async () => {
	const { withPick } = await import("../module/assistente-ui.js"), { loadLibrary } = await import("../module/apps/wizard.js"), ui = { mode: "complete", plan: { race: { id: "anao" }, levels: [{ class: "guerreiro" }] }, step: "picks" }; assert.equal(withPick(ui, await loadLibrary(), { class: "mago" }), ui);
	const { openWizard } = await import("../module/apps/wizard.js"), was = foundry.applications.instances, n = warned.length; foundry.applications.instances = { get: () => ({ bringToFront() {}, wizard: { take: () => false } }) }; try { await openWizard(actor(), "levelup", { class: "mago" }); } finally { foundry.applications.instances = was; } assert.equal(warned.length, n + 1);
});
test("deleting a dropped feat takes back what it gave, and nothing else", async () => {
	const { takeBack } = await import("../module/apps/compendio.js"), set = (o, path, v) => { const k = path.split("."), l = k.pop(); k.reduce((a, p) => (a[p] ??= {}), o)[l] = v; }; let id = 0;
	const a = actor({ items: [{ type: "class", system: {}, flags: {} }], documentName: "Actor" }); a.update = async (u) => { for (const [k, v] of Object.entries(u)) set(a, k, v); }; a.createEmbeddedDocuments = async (_t, l) => l.map((d) => { const i = { ...d, id: `n${++id}`, parent: a }; a.items.push(i); return i; }); a.deleteEmbeddedDocuments = async (_t, ids) => { a.items = a.items.filter((i) => !ids.includes(i.id)); }; a.system.traits = { armorProf: { value: ["lgt"], custom: "" }, weaponProf: { value: [], custom: "Katana" } };
	const drop = async (feat, pick = null) => { answer = pick; const got = await dropFromBook(a, book("feat", feat)), [made] = await a.createEmbeddedDocuments("Item", [got.item]); await got.after(made); return made; }, erase = async (i) => { a.items = a.items.filter((x) => x !== i); await takeBack(i, game.user.id); };
	const train = await drop("treino-em-pericia", "acr"); assert.equal(a.system.skills.acr.value, 1); await takeBack({ ...train }, "outra pessoa"); assert.equal(a.system.skills.acr.value, 1, "only the client that deleted acts"); await erase(train); assert.deepEqual([a.system.skills.acr.value, a.system.skills.ath.value], [0, 1]);
	const own = await drop("usar-armaduras-leves"); await erase(own); assert.deepEqual(a.system.traits.armorProf.value, ["lgt"], "had it before the feat");
	const one = await drop("usar-armaduras-medias"), two = await drop("usar-armaduras-medias"); await erase(one); assert.ok(a.system.traits.armorProf.value.includes("med"), "the other copy still gives it"); await erase(two); assert.deepEqual(a.system.traits.armorProf.value, ["lgt"]);
	const whip = await drop("usar-arma-exotica", "Chicote"); assert.equal(a.system.traits.weaponProf.custom, "Katana; Chicote"); await erase(whip); assert.equal(a.system.traits.weaponProf.custom, "Katana");
	const { loadLibrary } = await import("../module/apps/wizard.js"), trick = (await loadLibrary()).spells.find((x) => x.lists?.arcana === 0), scholar = await drop("estudioso-arcano", trick.id); assert.ok(a.items.some((i) => i.type === "spell")); await erase(scholar); assert.ok(!a.items.some((i) => i.type === "spell")); answer = null;
});
test("a class dropped on a generated NPC goes through its plan", async () => {
	const npc = actor({ items: [{ type: "class" }], flags: { trpg: { npc: { cr: 5 }, plano: JSON.stringify({ v: 1, race: { id: "humano", picks: [], choices: {} }, abilities: {}, levels: [{ class: "guerreiro" }] }) } }, system: { details: { level: 1, xp: { value: 0 } }, skills: {} } }); opened.length = 0; assert.equal(await dropFromBook(npc, book("class", "ladino")), true); assert.deepEqual(opened, [["levelup", { class: "ladino" }]]);
});
