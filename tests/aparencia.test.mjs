// Aparência e RP: qualquer cor fica legível, retratos por estado, falas, blocos; e o plano das animações.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as A from "../module/aparencia.js";
import { kindOf, planFx } from "../module/animacoes.js";
test("toda cor, até amarelo-claro e preto, lê bem no claro e no escuro", () => {
	for (const c of ["#ffff66", "#000000", "#ffffff", "#00ff00", "#ff00ff", ...Object.values(A.CLASS_COLORS), ...Object.values(A.GOD_COLORS)]) {
		const v = A.accentVars(c);
		assert.ok(A.contrast(v["--look-l-accent"], "#f4efe4") >= 4.5, `${c} claro`); assert.ok(A.contrast(v["--look-d-accent"], "#161820") >= 4.5, `${c} escuro`);
		for (const k of ["l", "d"]) assert.ok(A.contrast(v[`--look-${k}-accent`], v[`--look-${k}-on`]) >= 4.5, `${c} texto no botão ${k}`);
	}
	assert.deepEqual(A.accentVars("vermelho; } body { display:none"), {});
});
test("retrato muda com os PV e volta; sem retrato do estado, usa o anterior", () => {
	const look = { faces: { normal: "n.webp", ferido: "f.webp", caido: "" } };
	const at = (value, now) => A.faceFor(look, { value, max: 40 }, now);
	assert.deepEqual([at(40, "n.webp"), at(20, "n.webp"), at(-3, "f.webp"), at(30, "f.webp")], ["", "f.webp", "", "n.webp"]);
	assert.equal(A.faceFor({ faces: { normal: "n.webp" } }, { value: 0, max: 9 }, "x"), "", "só um retrato: nunca troca"); assert.ok(A.isVideo("a/b.webm?1")); assert.ok(!A.isVideo("a.gif"));
});
test("falas: uma por linha, não repete a última; vazio não fala", () => {
	assert.equal(A.pickLine("Um\n\n Dois ", "Um"), "Dois"); assert.equal(A.pickLine("Só", "Só"), "Só"); assert.equal(A.pickLine(" \n"), "");
});
test("modo simples esconde o avançado; quem não conjura também não vê o Grimório; bloco desconhecido é ignorado", () => {
	assert.deepEqual(A.hiddenBlocks({ simple: true }, false).includes("grimorio"), true); assert.ok(!A.hiddenBlocks({ simple: true }, true).includes("grimorio")); assert.deepEqual(A.hiddenBlocks({ hide: ["historia", "xx"] }), ["historia"]); assert.deepEqual(A.hiddenBlocks(undefined), []);
});
test("cores sugeridas: classe e divindade primeiro, sem repetir", () => {
	const s = A.swatches({ classes: [{ name: "Paladino" }, { name: "Bardo" }], deity: "Khalmyr" }).map(([n]) => n);
	assert.deepEqual(s.slice(0, 4), ["Padrão", "Paladino", "Bardo", "Khalmyr"]); assert.equal(new Set(s).size, s.length);
});
test("animação: flecha voa, espada não, cura não voa, Leve não mostra nada, Equilibrado não voa", () => {
	const from = { x: 0, y: 0 }, to = [{ x: 400, y: 0, size: 100 }];
	const types = (o) => planFx({ kind: "furo", ranged: true, from, to, ...o }).map((f) => f.type);
	assert.deepEqual(types(), ["voo", "impacto"]); assert.deepEqual(types({ kind: "corte", ranged: false }), ["impacto"]); assert.deepEqual(types({ kind: "cura" }), ["impacto"]);
	assert.deepEqual(types({ level: "leve" }), []); assert.deepEqual(types({ level: "equilibrado" }), ["impacto"]); assert.equal(kindOf(["", "cold"]), "frio");
	assert.ok(planFx({ kind: "fogo", ranged: false, from, to: Array(30).fill(to[0]) }).length <= 24);
});
