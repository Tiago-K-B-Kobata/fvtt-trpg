// Defeitos da revisão final (Codex, 26/12): cada um com a situação que quebrava.
import { test } from "node:test";
import assert from "node:assert/strict";
import { planChanges } from "../module/ficha-itens.js";
import { readSheet, replaceSheet } from "../module/ficha-arquivo.js";
import { stepIssues } from "../module/assistente-ui.js";
import { lib, P, F, hero, lv, add } from "./helpers/ficha.mjs";
test("subir de nível que parou no meio: repetir não soma o nível duas vezes", () => {
	const one = add(hero(), lv("barbaro")), two = add(hero(), lv("barbaro"), lv("barbaro"));
	const items = F.planItems(one, lib).map((i, n) => ({ ...structuredClone(i), _id: `i${n}` }));
	const actor = { items, flags: { trpg: { plano: JSON.stringify(one) } }, system: {} };
	const cls = items.find((i) => i.type === "class");
	const first = planChanges(actor, two, lib).update.find((u) => u._id === cls._id); assert.equal(first["system.levels"], 2);
	cls.system.levels = 2; // o item gravou, a ficha não
	assert.ok(!("system.levels" in (planChanges(actor, two, lib).update.find((u) => u._id === cls._id) ?? {})));
});
test("arquivo com aliados que não são lista é recusado", () => {
	assert.ok(readSheet(JSON.stringify({ format: "trpg-ficha", version: 1, actor: { name: "A", type: "character", system: {}, items: [] }, allies: {} })).problem);
});
test("trocar ficha: as ligações entre a principal e os aliados apontam para as fichas daqui", async () => {
	const got = []; const target = (id, key) => ({ id, type: "character", flags: { trpg: { ally: key ? { key, of: "Actor.X" } : undefined } }, getFlag: (_s, k) => (k === "ally" && key ? { key } : undefined), importFromJSON: async (t) => { got.push(JSON.parse(t)); } });
	const file = { actor: { _id: "AAAAAAAAAAAAAAAA", type: "character", name: "A", items: [], system: { nota: "Actor.BBBBBBBBBBBBBBBB" }, flags: {} }, allies: [{ _id: "BBBBBBBBBBBBBBBB", type: "npc", name: "B", items: [], system: { dono: "Actor.AAAAAAAAAAAAAAAA" }, flags: { trpg: { ally: { key: "k" } } } }] };
	await replaceSheet(target("CCCCCCCCCCCCCCCC"), file, { allies: [target("DDDDDDDDDDDDDDDD", "k")], create: async () => {}, taken: () => true, newId: () => "EEEEEEEEEEEEEEEE" });
	assert.equal(got[0].system.nota, "Actor.DDDDDDDDDDDDDDDD"); assert.equal(got[1].system.dono, "Actor.CCCCCCCCCCCCCCCC");
});
test("classe de prestígio acima do máximo impede concluir", () => {
	const L = { ...lib, classes: [...lib.classes, { id: "z", name: "Zê", prestige: true, max: 2, hp: [4, 4], bab: "med", features: [] }] };
	const ui = { mode: "levelup", plan: add(hero(), lv("guerreiro"), lv("z"), lv("z"), lv("z")), name: "x", cart: {} };
	assert.ok(stepIssues(ui, L).class.some((t) => /Zê só vai até o 2º/.test(t)));
});
void P;

test("bônus que melhora com o nível troca o antigo, em todas as classes de todos os livros", async () => {
	const fs = await import("node:fs"); const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8")).classes;
	const bad = [];
	for (const c of ["classes-prestigio", "classes-novas", "basico-classes"].flatMap(read)) for (const f of c.features ?? c.add ?? []) for (const s of f.steps ?? []) {
		const keys = (s.fx ?? []).filter((e) => !String(e.value).includes("@")).map((e) => `${e.target}|${(e.when ?? "").replace(/[;,]? *substitu.*$/, "")}|${e.with ?? ""}|${JSON.stringify(e.vs ?? "")}|${e.armor ?? ""}|${JSON.stringify(e.mine ?? "")}`);
		if (new Set(keys).size !== keys.length) bad.push(`${c.name}: ${f.name} (${s.at}º)`);
	}
	assert.deepEqual(bad, []);
});
test("Ptero voa sem armadura e não voa com ela", async () => {
	const fs = await import("node:fs"); const { collectEffects } = await import("../module/efeitos.js"); const armor = { id: "arm", type: "equipment", name: "Cota", system: { equipped: true, armor: { type: "medium", value: 5 } }, flags: {} }; const { prepareLibrary } = await import("../module/assistente.js");
	const more = JSON.parse(fs.readFileSync(new URL("../data/livros/racas-outros.json", import.meta.url), "utf8")); const L = prepareLibrary({ ...lib, more: [more] });
	const r = L.races.find((x) => x.id === "ptero"); const nat = r.traits.find((t) => t.options);
	const items = F.planItems(add({ ...hero(), race: { id: "ptero", picks: [], choices: { [nat.id]: nat.options[0].id } } }, lv("guerreiro")), L).map((d, n) => ({ ...d, id: `i${n}` }));
	const wing = items.find((d) => d.flags?.trpg?.fx?.some((e) => e.target === "speed.fly")); assert.ok(wing, "voo na ficha"); assert.equal(wing.flags.trpg.req, "sem-armadura-com-escudo");
	const fly = (list) => collectEffects({ system: { abilities: {}, details: {}, attributes: {}, skills: {} }, flags: {}, effects: [], statuses: new Set(), items: structuredClone(list) }).sum(["speed.fly"]).total;
	assert.equal(fly(items), 15); assert.equal(fly([...items, armor]), 0);
});

test("RE de várias energias com um valor só, e arma sagrada contra RD/Bondosa", async () => {
	const R = await import("../module/combat-rules.js");
	assert.deepEqual(R.parseRE("resistência a fogo e frio 10"), { fire: 10, cold: 10 }); assert.deepEqual(R.parseRE("fogo, frio e ácido 10"), { fire: 10, cold: 10, acid: 10 });
	assert.deepEqual(R.parseRE("Fogo 10 / Frio 5"), { fire: 10, cold: 5 }); assert.deepEqual(R.parseRE("fogo 10 e frio 5"), { fire: 10, cold: 5 }); assert.deepEqual(R.parseRE("Resistência a eletricidade 10"), { lightning: 10 });
	const hit = (powers, rd) => R.reduceDamage({ parts: [{ type: "slashing", total: 12 }], rd, re: "", attack: { powers } });
	assert.deepEqual([hit(["sagrada"], "5/Bondosa"), hit([], "5/Bondosa"), hit(["profana"], "5/Bondosa"), hit(["anarquica"], "5/Caótica")].map((x) => x.final), [12, 7, 7, 12]);
});
