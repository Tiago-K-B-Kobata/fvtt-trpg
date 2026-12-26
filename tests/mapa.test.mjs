// Auras pela distância, cores do movimento e visão do token.
import { test } from "node:test";
import assert from "node:assert/strict";
import { auraEffects, aurasOf, moveStep, sightFor } from "../module/mapa.js";
import { lib, F, hero, lv, add } from "./helpers/ficha.mjs";
const brave = { id: "a", name: "Aura de coragem", range: 3, targets: "allies", fx: [{ target: "save", value: 4, when: "contra medo" }] };
const t = (id, x, side = 1, o = {}) => ({ id, box: { x, y: 0, side: 1 }, side, owner: id, able: true, auras: [], ...o });
test("aliado a até 3 m recebe, inimigo e quem está longe não, e quem emite não recebe de si", () => {
	const m = auraEffects([t("pal", 0, 1, { auras: [brave] }), t("perto", 2), t("longe", 3), t("orc", 1, -1)]);
	assert.deepEqual([...m].map(([k, l]) => `${k}:${l.length}`), ["pal:0", "perto:1", "longe:0", "orc:0"]);
	assert.equal(m.get("perto")[0].source, "Aura de coragem (pal)");
});
test("dois paladinos não somam; caído não emite; aura contra inimigos", () => {
	const two = auraEffects([t("p1", 0, 1, { auras: [brave] }), t("p2", 2, 1, { auras: [brave] }), t("ladino", 1)]);
	assert.equal(two.get("ladino").length, 1);
	assert.equal(auraEffects([t("p", 0, 1, { auras: [brave], able: false }), t("l", 1)]).get("l").length, 0);
	const fear = { ...brave, name: "Pavor", targets: "foes" };
	const m = auraEffects([t("rei", 0, -1, { auras: [fear] }), t("heroi", 1), t("servo", 1, -1)]);
	assert.deepEqual([m.get("heroi").length, m.get("servo").length], [1, 0]);
});
test("o paladino de 3º nível criado no assistente já emite a aura", () => {
	const items = F.planItems(add(hero(), lv("paladino"), lv("paladino"), lv("paladino")), lib);
	assert.deepEqual(aurasOf({ items }).map((a) => [a.name, a.range, a.targets]), [["Aura de coragem", 3, "allies"]]);
	assert.equal(aurasOf({ items: F.planItems(add(hero(), lv("paladino")), lib) }).length, 0);
});
test("cores do movimento e visão no escuro", () => {
	assert.deepEqual([9, 9.5, 18, 36, 40].map((c) => moveStep(c, 9)), ["andar", "dobro", "dobro", "correr", "longe"]); assert.equal(moveStep(3, 0), "");
	assert.deepEqual(sightFor({ darkvision: 18 }), { enabled: true, range: 18, visionMode: "darkvision" }); assert.equal(sightFor({}).range, 0);
});
