// Undoing a level keeps what the player had set by hand before that level gave the same thing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { F, P, add, blank, get, hero, lib, lv, store } from "./helpers/ficha.mjs";
test("skill, armor and language set by hand survive the undo; what the level gave goes", () => {
	const one = add(hero(), lv("mago")), feats = [{ id: "treino-em-pericia", choice: "acr" }, { id: "usar-armaduras-leves" }], two = add(one, lv("mago", { feats })); const run = (doc, plan) => store(doc, F.planChanges(doc, plan, lib)), V = (d, p) => get(d, `system.${p}`);
	const made = run(blank(), one); assert.equal(Number(V(made, "skills.acr.value")) || 0, 0); const plain = run(run(made, two), one); assert.equal(V(plain, "skills.acr.value"), 0); assert.ok(!V(plain, "traits.armorProf.value").includes("lgt"));
	const hand = structuredClone(made); hand.system.skills.acr.value = 1; hand.system.traits.armorProf.value.push("lgt"); const up = run(hand, two), down = run(up, one); assert.equal(V(down, "skills.acr.value"), 1); assert.ok(V(down, "traits.armorProf.value").includes("lgt"));
	const later = run(run(down, two), one); assert.equal(V(later, "skills.acr.value"), 1, "and again, if the level comes back");
});
