// Flanco, distância e corpo a corpo pela posição dos tokens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gap, opposite, readPosition, reaches } from "../module/posicao.js";
const b = (x, y, side = 1) => ({ x, y, side });
const t = b(5, 5);
test("lados opostos: frente e costas, cantos, e quase opostos não", () => {
	assert.ok(opposite(b(4, 5), b(6, 5), t)); assert.ok(opposite(b(5, 4), b(5, 6), t)); assert.ok(opposite(b(4, 4), b(6, 6), t));
	assert.ok(!opposite(b(4, 5), b(5, 4), t)); assert.ok(!opposite(b(4, 5), b(4, 6), t));
	const big = b(5, 5, 2); assert.ok(opposite(b(4, 5), b(7, 5), big)); assert.ok(opposite(b(4, 5), b(7, 6), big)); assert.ok(!opposite(b(4, 4), b(5, 7), big));
});
test("flanqueia só com aliado capaz e encostado, nunca com inimigo, nem quem não pode ser flanqueado", () => {
	const me = { box: b(4, 5), side: 1 }, foe = { box: t, side: -1 };
	const f = (o, target = foe) => readPosition(me, target, [o]).flanking;
	assert.equal(f({ box: b(6, 5), side: 1 }), true); assert.equal(f({ box: b(6, 5), side: -1 }), false); assert.equal(f({ box: b(6, 5), side: 1, able: false }), false);
	assert.equal(f({ box: b(8, 5), side: 1 }), false); assert.equal(f({ box: b(7, 5), side: 1, reach: 2 }), true, "lança comprida alcança");
	assert.equal(f({ box: b(6, 5), side: 1 }, { ...foe, noFlank: true }), false);
	assert.equal(readPosition({ box: b(0, 5), side: 1 }, foe, [{ box: b(6, 5), side: 1 }]).flanking, false, "de longe não flanqueia");
});
test("alvo em corpo a corpo e distância com diagonal em dobro", () => {
	const p = readPosition({ box: b(0, 0), side: 1 }, { box: b(3, 0), side: -1 }, [{ box: b(4, 1), side: 1 }]);
	assert.deepEqual([p.engaged, p.squares], [true, 3]);
	assert.equal(gap(b(0, 0), b(2, 2)), 2); assert.ok(reaches(b(4, 4), t)); assert.ok(!reaches(b(3, 5), t)); assert.ok(reaches(b(3, 5), t, 2));
});
