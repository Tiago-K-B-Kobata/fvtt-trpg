// The packs against the books, not against the generator: numbers read back through real NPC and character preparation.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { TRPG, makeActor, systemFor, template } from "./helpers/fake-foundry.mjs";
import { draft, lib } from "./helpers/livros.mjs";
import { build, pairs } from "../tools/build-packs.mjs";
const R = await import("../module/roll20.js"), { out } = build(), all = new Map(pairs(out.criaturas)), actors = [...all].filter(([k]) => k.startsWith("!actors!")).map(([, v]) => v);
const whole = (v) => ({ ...v, items: v.items.map((i) => all.get(`!actors.items!${v._id}.${i}`)), effects: v.effects.map((e) => all.get(`!actors.effects!${v._id}.${e}`)) }), book = (v) => lib.creatures.find((c) => c.id === v.flags.trpg.creature.id && (c.book ?? "basico") === v.flags.trpg.creature.book);
test("every creature record has the numbers printed in the book", () => {
	const wrong = []; assert.equal(actors.length, 226);
	for (const v of actors) { const c = book(v), a = draft(whole(v)), y = a.system, eq = (l, want, got) => { if (want !== got) wrong.push(`${c.name} ${l}: ${want} → ${got}`); };
		assert.equal(a.type, "npc"); eq("AC", c.ac, y.attributes.ac.value); eq("HP", c.hp, y.attributes.hp.max); eq("level", c.level, y.details.level); eq("init", c.init, y.skills.init.total); eq("perception", c.perception, y.skills.prc.total);
		for (const s of ["fortitude", "reflex", "will"]) eq(s, c.saves[s], y.saves[s].save); for (const [s, n] of Object.entries(c.skills)) eq(s, n, y.skills[s].total);
		c.attacks.forEach((x, i) => { eq(`attack ${x.name}`, x.bonus, R.attackOf(a.items[i])); if (x.dice) eq(`damage ${x.name}`, x.flat ?? 0, R.damageOf(a.items[i])); }); }
	assert.deepEqual(wrong.slice(0, 8), [], `${wrong.length} wrong numbers`);
});
test("tokens have the creature's size and incorporeal creatures keep the condition", () => {
	const size = [], ghost = []; for (const v of actors) { const c = book(v), side = TRPG.tokenSizes[c.size] ?? 1; if (v.prototypeToken.width !== side || v.prototypeToken.height !== side) size.push(c.name); const has = whole(v).effects.some((e) => e?._id && e.statuses?.includes("incorporeo")); if (has !== Boolean(c.incorporeal)) ghost.push(c.name); }
	assert.deepEqual([size, ghost], [[], []]); assert.ok(actors.some((v) => v.prototypeToken.width > 1)); assert.equal(actors.filter((v) => v.effects.length).length, 3);
});
test("legacy ids still open the feature of the class that linked to them", () => {
	const old = JSON.parse(fs.readFileSync(new URL("../tools/legacy-packs.json", import.meta.url), "utf8"))["habilidades-de-classe"], pack = out["habilidades-de-classe"], folder = new Map(pack.folders.map((f) => [f._id, f.name])), wrong = [];
	for (const d of old) { const now = pack.docs.find((x) => x._id === d._id), where = folder.get(now?.folder); if (!now || (where !== "Texto anterior" && (d.classes.length !== 1 || d.classes[0] !== where))) wrong.push(`${d.name} (${d.classes}) → ${where}`); }
	assert.deepEqual(wrong, []); assert.ok(old.filter((d) => folder.get(pack.docs.find((x) => x._id === d._id).folder) !== "Texto anterior").length > 60);
});
test("feats dropped alone change the sheet: Vitalidade, Poder Mágico, Fundamentalista only when it applies", () => {
	const max = (...ids) => { const system = systemFor("character", template.Actor); Object.assign(system.attributes.hp, { value: 40, max: 40 }); Object.assign(system.attributes.mp, { value: 10, max: 10 }); // a caster: feats give no MP to who has none
		const a = makeActor({ level: 5, system, items: ids.map((id, n) => { const d = structuredClone(out.talentos.docs.find((x) => x.flags.trpg.compendio?.id === id)); return { ...d, id: `f${n}`, _id: `f${n}`, flags: { trpg: d.flags.trpg } }; }) }); return a.system.attributes; }, base = max();
	assert.equal(max("vitalidade").hp.max - base.hp.max, 5); assert.equal(max("poder-magico").mp.max - base.mp.max, 1); assert.equal(max("fundamentalista").mp.max - base.mp.max, 0);
});
test("every shop entry has its own record, with the quantity and folder of the single item", async () => {
	const { shopCatalog } = await import("../module/loja.js"), folder = new Map(out.itens.folders.map((f) => [f._id, f.name])), byId = new Map(out.itens.docs.map((d) => [d.flags.trpg.compendio.id, d])), wrong = [];
	for (const c of shopCatalog(lib)) { const kit = lib.gear.items.find((x) => `item:${x.id}` === c.id && x.contains); if (kit) continue; const d = byId.get(c.id), gear = lib.gear.items.find((x) => `item:${x.id}` === c.id); if (!d || folder.get(d.folder) !== c.group || (gear && d.system.quantity !== (gear.ammo ?? 1))) wrong.push(`${c.name}: ${d ? `${folder.get(d.folder)} ×${d.system.quantity}` : "missing"}`); }
	assert.deepEqual(wrong, []); const names = out.itens.docs.map((d) => d.name); assert.equal(new Set(names).size, names.length, "no two records look the same"); assert.ok(out.itens.docs.some((d) => d.flags.trpg.compendio.book === "itens"));
});
test("race traits list their options", () => { for (const n of ["Deformidade", "Descendência"]) assert.match(out.racas.docs.find((d) => d.name === n).system.description.value, /Opções/); });
