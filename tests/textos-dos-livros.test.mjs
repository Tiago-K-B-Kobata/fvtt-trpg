// Nenhum recado de quem leu o livro ("ausente no arquivo", "texto cortado") pode chegar ao jogador; nem letra trocada de OCR.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const dir = new URL("../data/", import.meta.url);
const files = [...fs.readdirSync(new URL("livros/", dir)).map((f) => `livros/${f}`), "acervo-magias.json"];
const NOTE = /(no|do|neste|este|deste) arquivo|arquivo (termina|n[ãa]o)|texto (termina|cortad|n[ãa]o (informa|esclarece|especifica|traz|descreve))|(descri[çc][ãa]o|trecho) (ausente|cortad)|\bOCR\b|ileg[íi]vel|schema|consta na tabela|a tabela (indica|informa|registra)|sem descri[çc][ãa]o|(est[áa]|est[ãa]o|parcialmente|parte) [^.;]{0,30}cortad[oa]s?|cortad[oa]s? *(\.|;|$)|CD (parcialmente )?cortada|(dura[çc][ãa]o|a[çc][ãa]o|usos) cortad|voc6|nmvel|undefined|\[object/i;
test("textos dos livros sem recado interno, sem resto de OCR e sem campo vazio", () => {
	const bad = [];
	const walk = (v, path) => {
		if (typeof v === "string") { if (NOTE.test(v)) bad.push(`${path}: ${v.match(NOTE)[0]}`); }
		else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (k === "summary" && x === "" && v.name) bad.push(`${path} ${v.name}: resumo vazio`); walk(x, `${path}/${v.name ?? k}`); }
	};
	for (const f of files) walk(JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")), f);
	assert.deepEqual(bad, []);
});
