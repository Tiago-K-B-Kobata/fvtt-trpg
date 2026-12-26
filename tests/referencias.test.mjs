// Tudo que um dado de livro cita precisa existir: alvo de bônus, talento, classe, raça, perícia, aliado, arma e magia
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isKnownTarget, SKILL_NAMES } from "../module/livros.js";

const D = new URL("../data/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, D), "utf8"));
const books = fs.readdirSync(new URL("livros/", D)).map((f) => [f.replace(".json", ""), read(`livros/${f}`)]);
const all = (k) => books.flatMap(([, b]) => [...(b[k] ?? []), ...(b.allies?.[k] ?? [])]);
const ids = (l) => new Set(l.map((x) => x.id));
const feats = ids(all("feats")), feat = new Set([...feats, ...all("feats").map((f) => f.name)]), classes = ids(all("classes")), races = ids(all("races")), creatures = ids(all("creatures")), spells = ids(read("acervo-magias.json").spells);
const list = (v) => (v == null ? [] : [v].flat());

export function broken(root, where) {
	const out = [];
	const walk = (v, path) => {
		if (Array.isArray(v)) return v.forEach((x) => walk(x, path));
		if (!v || typeof v !== "object") return;
		const at = v.name ? `${path} > ${v.name}` : path;
		if (v.target && "value" in v && !isKnownTarget(v.target)) out.push(`${at}: alvo ${v.target}`);
		for (const r of list(v.requires)) {
			for (const [k, set] of [["feat", feats], ["class", classes], ["race", races]]) for (const x of list(r?.[k])) if (!set.has(x)) out.push(`${at}: exige ${k} ${x}`);
			for (const x of list(r?.skill)) if (typeof x === "string" && x !== "choice" && !(x in SKILL_NAMES)) out.push(`${at}: exige perícia ${x}`);
		}
		if (v.options) for (const o of v.options) for (const f of list(o.feats)) if (f?.name && !feat.has(f.name)) out.push(`${at}: talento ${f.name}`);
		if (v.companion || v.ally?.species) for (const x of [...list(v.species), ...list(v.ally?.species)]) if (!races.has(x)) out.push(`${at}: aliado ${x}`);
		if (typeof v.spell === "string" && !spells.has(v.spell)) out.push(`${at}: magia ${v.spell}`);
		for (const o of v.summon?.options ?? []) if (!creatures.has(o.id)) out.push(`${at}: criatura ${o.id}`);
		for (const k in v) walk(v[k], at);
	};
	walk(root, where);
	return out;
}

test("nenhum dado de livro cita algo que não existe", () => {
	assert.deepEqual([...books.flatMap(([f, b]) => broken(b, f)), ...broken(read("acervo-magias.json").spells, "acervo")], []);
	assert.equal(broken({ features: [{ name: "x", choice: { options: [{ name: "y", fx: [{ target: "skill.con*", value: 2 }] }] } }] }, "prova").length, 1, "a checagem enxerga opção aninhada");
});
test("arma preferida de cada divindade existe na Forja", () => {
	const plain = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
	const names = new Set(read("forja.json").armas.base.map((b) => plain(b.nome ?? b.name)));
	assert.deepEqual(all("deities").filter((d) => d.weapon && d.weapon !== "*" && !names.has(plain(d.weapon))).map((d) => `${d.name}: ${d.weapon}`), []);
});
