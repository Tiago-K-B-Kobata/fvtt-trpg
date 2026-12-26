// Forja: a armadura com resistência a energia pede qual energia; a loja da criação guarda a escolha.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "./helpers/fake-foundry.mjs";
const { ENERGY, forgeItem, needsEnergy } = await import("../module/forja.js");
const { cartItems, forgedId } = await import("../module/loja.js");
const { powerFx } = await import("../module/efeitos.js");
const forge = JSON.parse(fs.readFileSync(new URL("../data/forja.json", import.meta.url), "utf8"));
const id = forge.armaduras.poderes.find((p) => /^resistenciaAEnergia/.test(p.id)).id;
const sel = { kind: "armadura", baseId: "couraca", bonus: 1, poderes: [id], aprimoramentos: [], materialId: "" };

test("sem escolher a energia a Forja não fecha; com ela, o nome diz qual", () => {
	assert.equal(needsEnergy(sel), true);
	assert.equal(needsEnergy({ ...sel, poderes: [] }), false);
	const r = forgeItem(forge, sel);
	assert.equal(r.ok, false); assert.match(r.errors.join(), /energia/i);
	const f = forgeItem(forge, { ...sel, energia: "fire" });
	assert.equal(f.ok, true); assert.match(f.nome, /\(fogo\)/);
	assert.equal(Object.keys(ENERGY).length, 6);
});
test("na loja da criação a energia vai junto para a ficha", () => {
	const code = forgedId({ ...sel, energia: "cold" });
	const [item] = cartItems({ [code]: 1 }, [], { forge, gear: { items: [] } });
	assert.equal(item.flags.trpg.forged.sel.energia, "cold");
	assert.equal(powerFx([id], "cold")[0].target, "re.cold");
	assert.ok(!forgedId({ ...sel, poderes: [], energia: "cold" }).includes("cold"), "sem o poder, a energia não vira outro item no carrinho");
});
