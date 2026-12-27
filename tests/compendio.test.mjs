// Compêndios: tudo o que está nos livros vira documento, igual ao que o assistente cria.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lib, draft } from "./helpers/livros.mjs";
const K = await import("../module/compendio.js");
const all = K.compendiumDocs(lib, { draft });
test("nada fica de fora", () => {
	const n = (l) => l.filter((x) => !x.ally && !x.hidden).length, kind = (p, k) => all[p].filter((x) => x.data.flags.trpg.compendio.kind === k).length;
	assert.equal(kind("classes", "class"), n(lib.classes)); assert.equal(kind("racas", "race"), n(lib.races)); assert.equal(all.talentos.length, lib.feats.filter((x) => !x.hidden).length); assert.equal(all.magias.length, lib.spells.length); assert.equal(all.criaturas.length, n(lib.creatures));
	const without = lib.classes.filter((c) => !c.ally && !c.hidden && !all["habilidades-de-classe"].some((x) => x.data.flags.trpg.compendio.id === c.id)).map((c) => c.name); assert.deepEqual(without, []);
});
test("texto inteiro, nome e fonte em tudo; nenhum resto do plano", () => {
	const bad = []; for (const [p, l] of Object.entries(all)) for (const { folder, data: d } of l) { const s = JSON.stringify(d); if (!d.name || !folder || /undefined|NaN|\[object|\.nenhuma"/.test(s) || /"plan":/.test(s)) bad.push(`${p}: ${d.name}`); }
	assert.deepEqual(bad.slice(0, 12), []);
});
test("talento com escolha: sem ela não soma nada errado, com ela soma na certa", () => {
	const feat = lib.feats.find((f) => f.choice === "skill" && f.fx?.some((e) => e.target === "skill.choice")); const raw = K.featItem(feat, lib), done = K.featItem(feat, lib, "ath");
	assert.ok(!raw.flags.trpg.fx.some((e) => /choice|nenhuma/.test(e.target))); assert.ok(done.flags.trpg.fx.some((e) => e.target === "skill.ath")); assert.match(done.name, /Atletismo/);
});
test("soltar na ficha: raça e classe abrem o assistente com a escolha feita; talento pergunta; ficha à mão segue à mão", async () => {
	const { withPick, wizardState } = await import("../module/assistente-ui.js"), { newPlan } = await import("../module/plano-ficha.js");
	const fresh = withPick(withPick(wizardState({ mode: "create", lib }), lib, { race: "anao" }), lib, { class: "mago" }); assert.deepEqual([fresh.plan.race.id, fresh.plan.levels.at(-1).class, fresh.classSet], ["anao", "mago", true]);
	const plan = { ...newPlan({ race: { id: "anao" }, abilities: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 } }), levels: [{ class: "guerreiro" }, { class: "guerreiro" }] }, up = withPick(wizardState({ mode: "levelup", plan, lib }), lib, { class: "ladino", race: "elfo" });
	assert.deepEqual(up.plan.levels.map((l) => l.class), ["guerreiro", "guerreiro", "ladino"]); assert.equal(up.plan.race.id, "anao", "subir de nível não troca a raça"); assert.equal(withPick(wizardState({ mode: "create", lib }), lib, { race: "nada" }).plan.race.id, "");
});
test("classe de prestígio: requisitos no texto e só até o nível que ela tem", () => {
	for (const c of lib.classes.filter((x) => x.prestige)) { const d = all.classes.find((x) => x.data.flags.trpg.compendio.id === c.id).data.system.description.value; if (c.requires?.length) assert.match(d, /Pré-requisitos/, c.name); assert.ok(!d.includes(`<td>${(c.max ?? 10) + 1}º</td>`), c.name); }
	const long = all["habilidades-de-classe"].filter((x) => { const c = lib.classes.find((k) => k.id === x.data.flags.trpg.compendio.id); return x.data.flags.trpg.compendio.level > (c.max ?? 20); }); assert.deepEqual(long, []);
});
