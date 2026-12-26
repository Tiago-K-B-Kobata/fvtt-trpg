// Livro da casa: criar, copiar, validar, liberar, usar de ponta a ponta num personagem, exportar e importar.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "../module/casa.js";
import { needOptions } from "../module/assistente.js";
import { lib, P, F, hero, lv, add } from "./helpers/ficha.mjs";
const put = (h, kind, x) => { h[kind].push(x); return x; };
function house() {
	const h = H.emptyHouse();
	put(h, "feats", { ...H.create(h, "feats", "Sangue Frio"), summary: "+2 em Vontade.", fx: [{ target: "save.will", value: 2 }], open: true });
	put(h, "races", { ...H.create(h, "races", "Meio-gnomo"), abilities: { int: 4, con: 2, str: -2 }, traits: [{ id: "pele", name: "Pele dura", summary: "+1 na CA.", fx: [{ target: "ac", value: 1 }] }], open: true });
	put(h, "classes", { ...H.create(h, "classes", "Duelista"), hp: [20, 5], bab: "high", skills: { count: 2, list: ["prc", "init", "ath", "acr"] }, features: [{ id: "passo", name: "Passo leve", at: 1, summary: "+3m.", fx: [{ target: "speed", value: 3 }] }, { id: "golpe", name: "Golpe certeiro", at: 2, summary: "+1 no ataque.", fx: [{ target: "attack", value: 1 }] }], open: true });
	put(h, "prestige", { ...H.create(h, "prestige", "Lâmina da Casa"), requires: [{ bab: 2 }], features: [{ id: "aco", name: "Alma de aço", at: 1, summary: "+2 em Fortitude.", fx: [{ target: "save.fortitude", value: 2 }] }], open: true });
	return h;
}
test("aceitação: personagem só com conteúdo da casa sobe, entra no prestígio e desfaz", () => {
	const h = house(); const L = H.withHouse(lib, h);
	const [race, cls, pre, feat] = ["casa-meio-gnomo", "casa-duelista", "casa-lamina-da-casa", "casa-sangue-frio"];
	const start = { ...hero(), race: { id: race, picks: [], choices: {} } };
	const plan = add(start, { ...lv(cls), feats: [{ id: feat }] }, lv(cls), lv(pre));
	const s = P.planState(plan, L);
	assert.equal(s.level, 3); assert.ok(s.feats.some((f) => f.id === feat));
	const items = F.planItems(plan, L);
	const by = (n) => items.find((i) => i.name.startsWith(n)) ?? assert.fail(n);
	assert.equal(by("Duelista").system.levels, 2); assert.equal(by("Lâmina da Casa").system.levels, 1); assert.deepEqual(by("Sangue Frio").flags.trpg.fx.map((e) => [e.target, e.value]), [["save.will", 2]]);
	assert.equal(by("Sangue Frio").flags.trpg.livro.book, "casa"); by("Pele dura"); by("Golpe certeiro"); by("Alma de aço");
	assert.ok(!F.planItems({ ...plan, levels: plan.levels.slice(0, 2) }, L).some((i) => /Lâmina|Alma/.test(i.name)), "desfazer o nível tira o prestígio");
	assert.deepEqual(H.usedBy([{ name: "Kael", items }, { name: "Outro", items: [] }], "feats", feat), ["Kael"]);
});
test("o jogador só vê o que foi liberado; o mestre vê tudo", () => {
	const h = house(); h.feats[0].open = false;
	const opts = (gm) => needOptions(add(hero(), lv("guerreiro")), H.withHouse(lib, h, { gm }), 0, { kind: "feat", key: "feats", index: 0 }).some((o) => o.id === "casa-sangue-frio");
	assert.equal(opts(false), false); assert.equal(opts(true), true);
	const shut = H.withHouse(lib, h); const own = add(hero(), { ...lv("guerreiro"), feats: [{ id: "casa-sangue-frio" }] });
	assert.ok(P.planState(own, shut).feats.some((f) => f.id === "casa-sangue-frio"), "quem já tem não perde");
	assert.equal(H.withHouse(lib, H.emptyHouse()), lib, "sem nada da casa, a biblioteca é a mesma");
});
test("copiar do livro, nomes que não se repetem e o que falta para salvar", () => {
	const h = H.emptyHouse();
	const c = put(h, "feats", H.copyOf(h, "feats", lib.feats.find((f) => f.id === "ataque-poderoso")));
	assert.equal(c.name, "Ataque Poderoso (da casa)"); assert.equal(c.from, "ataque-poderoso"); assert.ok(c.toggle.fx.length);
	assert.notEqual(H.copyOf(h, "feats", lib.feats.find((f) => f.id === "ataque-poderoso")).id, c.id);
	assert.deepEqual(H.problemsOf("feats", c), []); assert.equal(H.problemsOf("feats", { name: "", fx: [{ target: "nada", value: 1 }] }).length, 2);
	assert.match(H.problemsOf("prestige", { ...H.create(h, "prestige", "X"), features: [{ name: "Y", at: 12 }] })[0], /1 a 10/);
	for (const k of Object.keys(H.KINDS)) assert.deepEqual(H.problemsOf(k, H.create(h, k, "Novo")), [], k);
});
test("exportar e importar: junta, não apaga, avisa o que veio quebrado", () => {
	const h = house(); const file = H.exportHouse(h);
	const r = H.importHouse(H.emptyHouse(), file); assert.equal(r.added, 4); assert.deepEqual(r.house, H.readHouse(h));
	assert.equal(H.importHouse(h, file).house.feats.length, 2, "repetido entra como cópia"); assert.equal(H.importHouse(h, file, { replace: true }).house.feats.length, 1);
	const evil = H.importHouse(H.emptyHouse(), JSON.stringify({ trpgHouse: 1, feats: [{ id: "x", name: "X<img src=x onerror=1>", summary: "<b>oi</b>" }] })); assert.deepEqual([evil.house.feats[0].name, evil.house.feats[0].summary], ["X", "oi"], "arquivo de fora entra sem HTML");
	assert.equal(H.importHouse(h, "oi").added, 0); assert.equal(H.importHouse(h, JSON.stringify({ trpgHouse: 1, feats: [{ id: "x", name: "" }, null] })).bad.length, 2);
});
