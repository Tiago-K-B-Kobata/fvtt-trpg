// Todo campo escrito nos dados dos livros tem de ser lido por algum módulo; senão é regra que parece existir e não faz nada.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const repo = new URL("../", import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(`data/livros/${p}.json`, repo), "utf8"));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, d)) : e.name.endsWith(".js") ? [fs.readFileSync(new URL(e.name, d), "utf8")] : []));
const code = walk(new URL("module/", repo)).join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const used = (k) => new RegExp(`(\\.|\\?\\.|["'{,\\s])${k}\\b`).test(code);
/** Só informação para quem lê o arquivo (não é regra). */
const NOTES = new Set(["page", "from", "note", "sub", "source", "nota",
	// Ditos no texto e resolvidos na mesa: ataque a mais da Rajada, sucesso automático da Autoperfeição, um ataque só do Destruir o Mal,
	// as duas espadas do samurai (compradas na loja) e a que talento o outro melhora
	"extraAttack", "autoSave", "oneAttack", "gives", "improves"]);
const keysOf = (list) => { const seen = new Map(); for (const x of list) for (const k of Object.keys(x)) seen.has(k) || seen.set(k, x.name ?? x.id); return seen; };
const books = { racas: read("basico-racas").races, tracos: read("basico-racas").races.flatMap((r) => r.traits) };
for (const f of ["basico-classes", "classes-prestigio"]) { const c = read(f).classes; books[`${f}`] = c; books[`${f} habilidades`] = c.flatMap((x) => (x.features ?? []).flatMap((y) => [y, ...(y.steps ?? []), ...(y.choice?.options ?? [])])); }
for (const f of ["basico-talentos", "compilado-talentos"]) books[f] = read(f).feats;
books.criaturas = read("basico-criaturas").creatures; books["ataques"] = books.criaturas.flatMap((c) => c.attacks); books["especiais"] = books.criaturas.flatMap((c) => c.specials);
test("nenhum campo dos livros fica sem leitor", () => {
	const lost = Object.entries(books).flatMap(([b, l]) => [...keysOf(l)].filter(([k]) => !NOTES.has(k) && !used(k)).map(([k, who]) => `${b}: ${k} (${who})`));
	assert.deepEqual(lost, []);
});
