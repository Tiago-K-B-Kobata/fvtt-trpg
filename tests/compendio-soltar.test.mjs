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
	answer = "Espada Longa"; const got = await dropFromBook(actor(), book("feat", "foco-em-arma")); assert.match(got.name, /Espada Longa/); assert.match(asked.content, /Machado/); answer = null; assert.equal(await dropFromBook(actor(), book("feat", "foco-em-arma")), true);
	assert.equal(await dropFromBook(actor(), book("feat", "vontade-de-ferro")), null); assert.equal(await dropFromBook(actor(), { name: "x", flags: {} }), null);
});
test("system.json aponta para pastas que existem, e o compêndio de criaturas é só do mestre", () => {
	const s = JSON.parse(fs.readFileSync(new URL("system.json", root), "utf8")); for (const p of s.packs) { assert.match(fs.readFileSync(new URL(`${p.path}/CURRENT`, root), "utf8"), /^MANIFEST-\d+\n$/, `${p.name}: a CRLF here keeps LevelDB from opening`); }
	const listed = (l) => l.flatMap((f) => [...f.packs, ...listed(f.folders ?? [])]); assert.deepEqual(listed(s.packFolders).sort(), s.packs.map((p) => p.name).sort()); assert.equal(s.packs.find((p) => p.name === "criaturas").ownership.PLAYER, "NONE");
});
