import { test } from "node:test";
import assert from "node:assert/strict";
import { ELITE, P, apply, blank, check, lib, lv, view } from "./ficha.mjs";

export const raceByClass = (part) => test(`FLUXO ${part + 1}/3: cada raça × cada classe do 1º ao 20º na ficha real; subir aos poucos = criar pronto; desfazer volta`, { timeout: 600000 }, () => {
	for (const [r, race] of lib.races.entries()) for (const [c, cls] of lib.classes.entries()) {
		if ((r + c) % 3 !== part) continue;
		const free = Object.keys(ELITE).filter((k) => !race.abilityChoice?.except?.includes(k));
		let p = P.newPlan({ race: { id: race.id, picks: free.slice(0, race.abilityChoice?.count ?? 0) }, abilities: ELITE, alignment: "tn" });
		let doc = blank();
		const docs = [];
		for (let i = 0; i < 20; i++) {
			p = P.fillLevel(P.withLevel(p, lv(cls.id)), lib);
			doc = apply(doc, p);
			docs.push([p, doc]);
			check(doc, p, `${race.id}/${cls.id} ${i + 1}º`);
		}
		assert.deepEqual(view(doc), view(apply(blank(), p)), `${race.id}/${cls.id}: subir aos poucos dá o mesmo que criar no 20º`);
		for (let i = 18; i >= 0; i--) {
			doc = apply(doc, docs[i][0]);
			assert.deepEqual(view(doc), view(docs[i][1]), `${race.id}/${cls.id}: desfazer até o ${i + 1}º`);
		}
	}
});

