import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { applyViewer } from "../module/modo-ficha.js";

const page = () => {
	const cls = new Set(), btns = []; let asked = "";
	const root = { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) }, querySelectorAll: (q) => { asked = q; const b = { disabled: false, tabIndex: 0 }; btns.push(b); return [b]; } };
	return { html: { querySelector: () => root }, cls, btns, asked: () => asked };
};
test("observador: rolagens e condições ficam só para ler", () => {
	const p = page(); applyViewer(p.html, { owner: false, editable: false });
	assert.deepEqual([...p.cls], ["is-viewer", "is-readonly"]); assert.ok(p.btns[0].disabled); assert.match(p.asked(), /maneuver-roll.*custom-roll.*condition-toggle/);
});
test("dono de ficha travada ainda rola; dono comum não perde nada", () => {
	const a = page(); applyViewer(a.html, { owner: true, editable: false }); assert.doesNotMatch(a.asked(), /qroll|maneuver/);
	const b = page(); applyViewer(b.html, { owner: true, editable: true }); assert.equal(b.btns.length + b.cls.size, 0);
});
test("manobra e rolagem própria conferem o dono antes de rolar", () => {
	const src = fs.readFileSync(new URL("../module/actor/sheets/base.js", import.meta.url), "utf8");
	for (const k of ["maneuver", "custom"]) assert.match(src, new RegExp(`on\\("\\[data-${k}-roll\\]", \\(el, ev\\) => this\\.actor\\.isOwner &&`));
});
