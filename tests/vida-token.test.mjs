// Barra e palavra de vida no token: o que cada um enxerga.
import test from "node:test";
import assert from "node:assert/strict";
import { healthWord, hpView } from "../module/vida-token.js";

test("a palavra acompanha os PV, e PV temporários não curam o ferimento", () => {
	const w = (value, max = 40, extra = {}) => healthWord({ value, max, ...extra });
	assert.deepEqual([w(40), w(39), w(20), w(10), w(1), w(0), w(-5)], ["Ileso", "Ferido", "Muito ferido", "Quase caindo", "Quase caindo", "Caído", "Caído"]);
	assert.equal(w(-20, 40, { state: "morto" }), "Morto");
	assert.equal(w(20, 40, { temp: 30 }), "Muito ferido");
	assert.equal(w(40, 40, { tempmax: 10 }), "Ferido", "o máximo ajustado conta");
	assert.equal(w(0, 0), "", "sem PV máximo não inventa estado");
});
test("inimigo: cada opção do mestre mostra ao jogador só o que promete", () => {
	const v = (mode, o = {}) => hpView({ mode, full: false, hero: false, hidden: false, ...o });
	assert.deepEqual(v("bar"), { bar: true, word: true, number: false });
	assert.deepEqual(v("word"), { bar: false, word: true, number: false });
	assert.deepEqual(v("exact"), { bar: true, word: false, number: true });
	assert.deepEqual(v("none"), { bar: false, word: false, number: false });
	assert.deepEqual(v("qualquer"), v("bar"), "valor desconhecido cai no padrão, nunca no número");
	assert.deepEqual(v("exact", { hidden: true }), v("none"), "criatura escondida vence a opção");
});
test("herói tem barra para todos sem número; mestre e dono veem sempre, com número", () => {
	assert.deepEqual(hpView({ mode: "none", full: false, hero: true, hidden: false }), { bar: true, word: false, number: false });
	assert.deepEqual(hpView({ mode: "none", full: true, hero: false, hidden: true }), { bar: true, word: false, number: true });
});

test("token: nasce com barra, o jogador lê a palavra sem número e os PM do inimigo não vazam", async () => {
	const conf = { autoBars: true, enemyHp: "bar" }; let drewBase = 0;
	class Label { constructor() { this.style = {}; this.anchor = { set() {} }; this.position = { set() {} }; } }
	class Bar { clear() { this.cleared = true; this.drawn = false; return this; } beginFill() { this.drawn = true; return this; } lineStyle() { return this; } drawRoundedRect() { return this; } position = { set() {} }; addChild(c) { return c; } }
	Object.assign(globalThis, {
		CONST: { TOKEN_DISPLAY_MODES: { NONE: 0, HOVER: 30, ALWAYS: 50 } }, CONFIG: { TRPG: { tokenHPColors: {} }, canvasTextStyle: { clone: () => ({}) } }, canvas: { dimensions: { size: 100 } },
		game: { user: { isGM: false }, settings: { get: (_s, k) => conf[k] } },
		foundry: { documents: { TokenDocument: class { prepareBaseData() {} } }, canvas: { placeables: { Token: class { _drawBar() { drewBase++; } } }, containers: { PreciseText: Label } } },
	});
	Math.clamp ??= (n, a, b) => Math.min(b, Math.max(a, n));
	const { Token5e, TokenDocument5e } = await import("../module/token.js");
	const doc = (displayBars) => { const d = new TokenDocument5e(); d.displayBars = displayBars; d.prepareBaseData(); return d.displayBars; };
	assert.deepEqual([doc(0), doc(30)], [50, 30], "só liga onde ninguém escolheu"); conf.autoBars = false; assert.equal(doc(0), 0); conf.autoBars = true;
	const ogre = { type: "npc", hasPlayerOwner: false, flags: {}, testUserPermission: () => false, system: { attributes: { hp: { value: 12, max: 40, temp: 3 } } } };
	const token = Object.assign(new Token5e(), { w: 100, h: 100, document: { height: 1, actor: ogre } });
	const see = () => { const bar = new Bar(); token._drawBar(0, bar, { attribute: "attributes.hp" }); return [Boolean(bar.drawn), bar.trpgLabel?.visible ? bar.trpgLabel.text : ""]; };
	assert.deepEqual(see(), [true, "Muito ferido"]);
	conf.enemyHp = "word"; assert.deepEqual(see(), [false, "Muito ferido"]);
	conf.enemyHp = "exact"; assert.deepEqual(see(), [true, "15/40"]);
	ogre.flags = { trpg: { hideHp: true } }; assert.deepEqual(see(), [false, ""]);
	const mp = new Bar(); token._drawBar(1, mp, { attribute: "attributes.mp" }); assert.ok(mp.cleared && drewBase === 0, "PM do inimigo escondidos");
	game.user.isGM = true; assert.deepEqual(see(), [true, "15/40"]); token._drawBar(1, new Bar(), { attribute: "attributes.mp" }); assert.equal(drewBase, 1);
});
