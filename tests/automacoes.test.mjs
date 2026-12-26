// Tela Automações: qual modo está em uso, o que cada um muda, e nenhum ajuste citado que não exista.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GROUPS, MODES, currentMode, modeChanges } from "../module/automacoes-ui.js";
const src = fs.readFileSync(new URL("../module/settings.js", import.meta.url), "utf8");
const defs = () => Object.fromEntries(Object.entries({ autoWeaponDamage: true, autoVersus: true, trackActions: true, castFlatFooted: true, autoVitals: true, bleeding: "all", dotAutoApply: false, fastHealing: true, autoDiary: true, criticalMode: "book" }).map(([k, v]) => [k, { default: k === "criticalMode" ? "all" : v, value: v }]));
test("todo ajuste da tela e dos modos existe no sistema", () => {
	for (const k of new Set([...GROUPS.flatMap(([, l]) => l), ...Object.values(MODES).flatMap((m) => Object.keys(m.set ?? {}))])) assert.ok(src.includes(`"${k}"`), k);
});
test("começa em Assistido; trocar de modo e voltar devolve tudo; regra da casa não muda", () => {
	const d = defs();
	assert.equal(currentMode(d), "assistido");
	const go = (m) => { for (const [k, v] of modeChanges(m, d)) d[k].value = v; };
	go("manual"); assert.equal(currentMode(d), "manual"); assert.equal(d.autoVitals.value, false); assert.equal(d.bleeding.value, "off");
	go("automatico"); assert.equal(currentMode(d), "automatico"); assert.equal(d.dotAutoApply.value, true);
	go("assistido"); assert.equal(currentMode(d), "assistido"); assert.deepEqual(modeChanges("assistido", d), []);
	assert.equal(d.criticalMode.value, "book");
	d.trackActions.value = false; assert.equal(currentMode(d), "", "personalizado");
});
