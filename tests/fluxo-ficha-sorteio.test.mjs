import { test } from "node:test";
import assert from "node:assert/strict";
import { ELITE, P, apply, blank, check, dice, hero, lib, lv, view } from "./helpers/ficha.mjs";

test("FLUXO: 30 personagens de várias classes com níveis em branco sobem e desfazem na ficha real", { timeout: 600000 }, () => {
	const rnd = dice(11);
	for (let k = 0; k < 30; k++) {
		const pool = [rnd(13), rnd(13), rnd(13)].map((i) => lib.classes[i].id);
		let p = hero({ abilities: { ...ELITE, wis: 14, cha: 14 } });
		let doc = blank();
		const docs = [];
		for (let i = 0; i < 20; i++) {
			p = P.fillLevel(P.withLevel(p, lv(rnd(7) === 0 ? null : pool[rnd(3)])), lib);
			doc = apply(doc, p);
			docs.push([p, doc]);
			check(doc, p, `sorteio ${k} ${i + 1}º`);
		}
		for (let i = 18; i >= 0; i--) doc = apply(doc, docs[i][0]);
		assert.deepEqual(view(doc), view(docs[0][1]), `sorteio ${k}`);
	}
});

