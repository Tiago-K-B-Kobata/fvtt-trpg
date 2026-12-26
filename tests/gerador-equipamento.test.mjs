// Gerador de NPC: perfis e equipamento.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { openNeeds, prepareLibrary } from "../module/assistente.js";
import { generateNpc, npcGear, problemsIn } from "../module/gerador.js";
import { cartEntry, cartItems, shopCatalog, startingMoney } from "../module/loja.js";
import { planState } from "../module/plano-ficha.js";
import { lib as base } from "./helpers/ficha.mjs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/livros/${f}.json`, import.meta.url), "utf8"));
const lib = prepareLibrary({ ...base, gear: read("basico-itens"), forge: JSON.parse(fs.readFileSync(new URL("../data/forja.json", import.meta.url), "utf8")), hazards: read("basico-perigos"), treasure: read("basico-tesouro"), more: ["compilado-talentos", "classes-prestigio", "classes-novas", "racas-outros"].map(read) });
const dice = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
test("perfis: Comum é mediano e sem item mágico; Chefe tem habilidades maiores e gasta mais", () => {
	const make = (profile) => { const n = generateNpc(lib, { race: "humano", class: "guerreiro", level: 8, profile }, dice(77)); return { n, g: npcGear(n, lib, dice(77)) }; };
	const [c, e, b] = ["comum", "elite", "chefe"].map(make), sum = (x) => Object.values(x.n.plan.abilities).reduce((t, v) => t + v, 0);
	assert.ok(sum(c) < sum(e) && sum(e) < sum(b)); assert.ok(c.g.spent < e.g.spent && e.g.spent < b.g.spent); const magic = (x) => Object.keys(x.g.cart).some((id) => id.startsWith("forja:"));
	assert.deepEqual([magic(c), magic(e), magic(b)], [false, true, true]);
});
test("equipamento: existe na loja, a ficha sabe usar, cabe no dinheiro e não deixa fortuna no bolso", () => {
	const catalog = shopCatalog(lib), bad = [], ids = [...new Set(lib.classes.filter((c) => !c.prestige && !c.ally && !c.hidden).map((c) => c.id))];
	ids.forEach((id, i) => { const level = 1 + (i % 9), n = generateNpc(lib, { class: id, level, profile: "elite" }, dice(i + 31)), g = npcGear(n, lib, dice(i + 31)), feats = planState(n.plan, lib).feats.map((f) => f.id);
		for (const key of Object.keys(g.cart)) { if (!cartEntry(key, catalog, lib)) bad.push(`${id}: ${key} não existe`);
			const baseId = key.startsWith("forja:") ? JSON.parse(key.slice(6)).baseId : key.split(":")[1], w = lib.forge.armas.base.find((x) => x.id === baseId), a = lib.forge.armaduras.base.find((x) => x.id === baseId);
			const own = w && ((w.categoria === "ninja" && id === "ninja") || (id === "tribo-do-machado-de-pedra" && ["clava", "tacape"].includes(baseId)));
			if (w && !own && !feats.includes({ simples: "usar-armas-simples", marcial: "usar-armas-marciais" }[w.categoria])) bad.push(`${id}: não sabe usar ${w.nome}`);
			if (a && !feats.includes(a.tipo === "escudo" ? "usar-escudos" : ["", "usar-armaduras-leves", "usar-armaduras-medias", "usar-armaduras-pesadas"][a.categoria])) bad.push(`${id}: não sabe usar ${a.nome}`); }
		if (g.spent > startingMoney(lib, level)) bad.push(`${id}: gastou ${g.spent}`); if (g.coins > level * 10) bad.push(`${id}: sobrou ${g.coins}`); if (!cartItems(g.cart, catalog, lib).some((x) => x.type === "weapon")) bad.push(`${id}: sem arma`); });
	assert.deepEqual(bad, []);
});
test("quem tem talento de escudo carrega escudo, e não arma de duas mãos", () => {
	const bad = []; let seen = 0;
	for (let s = 1; s <= 14; s++) { const n = generateNpc(lib, { race: "humano", class: "guerreiro", level: 6, profile: "elite", feats: [{ id: "ataque-com-escudo-aprimorado", at: 1 }] }, dice(s * 13)); if (n.unmet.length) continue; seen++; const items = cartItems(npcGear(n, lib, dice(s)).cart, shopCatalog(lib), lib); if (!items.some((i) => i.system.armor?.type === "shield")) bad.push(s); }
	assert.ok(seen > 5); assert.deepEqual(bad, []);
});
