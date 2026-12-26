// Builds the rulebook compendiums (LevelDB) from data/. Needs classic-level: npm install --no-save classic-level@3
//   node tools/build-packs.mjs --check       compare packs/ with the data (exit code 1 when out of date)
//   node tools/build-packs.mjs <new folder>  write the packs there; replace the matching folders in packs/ with them
// Ids are stable: building again gives the same documents. legacy-packs.json keeps the ids, images and texts of the older packs.
import crypto from "node:crypto"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { isDeepStrictEqual } from "node:util";
import { TRPG, deepMerge, systemFor, template } from "../tests/helpers/fake-foundry.mjs";
import { lib, draft } from "../tests/helpers/livros.mjs";
const K = await import("../module/compendio.js"), PACKS = fileURLToPath(new URL("../packs/", import.meta.url));
const STATS = { coreVersion: "14", systemId: "trpg", systemVersion: null, createdTime: null, modifiedTime: null, lastModifiedBy: null, compendiumSource: null, duplicateSource: null, exportSource: null };
const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const idOf = (key) => [...crypto.createHash("sha256").update(key).digest()].slice(0, 16).map((b) => AZ[b % 62]).join("");
const norm = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const OLD = JSON.parse(fs.readFileSync(new URL("legacy-packs.json", import.meta.url), "utf8")), old = (p) => OLD[p] ?? [];
export function build() {
	const all = K.compendiumDocs(lib, { draft, sizes: TRPG.tokenSizes }), out = {}, report = {};
	for (const [pack, rows] of Object.entries(all)) {
		const type = pack === "criaturas" ? "Actor" : "Item", folders = new Map(), docs = [], used = new Set(), had = old(pack), kept = new Set();
		for (const { folder, data } of rows) {
			if (!folders.has(folder)) folders.set(folder, { _id: idOf(`${pack}/pasta/${folder}`), name: folder, type, sorting: "a", sort: folders.size * 1000, folder: null, color: null, description: "", flags: {} });
			const t = data.flags.trpg, c = t.compendio ?? t.creature, prev = had.find((d) => !kept.has(d._id) && (!d.classes || (d.classes.length === 1 && d.classes[0] === folder)) && (norm(d.name) === norm(data.name) || (pack === "talentos" && norm(d.name) === "usar armas exoticas" && norm(data.name) === "usar arma exotica"))); // o item antigo continua com o código dele: links não quebram
			let _id = prev?._id ?? idOf(`${pack}/${c?.kind ?? "actor"}/${c?.book}/${c?.id}/${folder}/${data.name}`); for (let n = 2; used.has(_id); n++) _id = idOf(`${pack}/${c?.id}/${data.name}/${n}`);
			if (prev) kept.add(prev._id); used.add(_id);
			const items = data.items?.map((i, n) => ({ ...i, _id: idOf(`${_id}/${n}/${i.name}`), effects: [], sort: n * 1000, ownership: { default: 0 } }));
			if (prev?.img && !/^(icons\/svg|systems\/trpg\/icons)\//.test(prev.img) && data.img?.startsWith("icons/svg/")) data.img = prev.img; // keep the hand-picked image
			docs.push({ ...data, ...(items ? { items } : {}), _id, effects: (data.effects ?? []).map((e, n) => ({ ...e, _id: idOf(`${_id}/effect/${n}`) })), folder: folders.get(folder)._id, sort: docs.length * 1000, ownership: { default: 0 } });
		}
		const lost = had.filter((d) => !kept.has(d._id));
		// Texto antigo sem par nos livros: fica guardado, nada some
		if (lost.length) { const f = { _id: idOf(`${pack}/pasta/anterior`), name: "Texto anterior", type, sorting: "a", sort: folders.size * 1000, folder: null, color: null, description: "", flags: {} }; folders.set(f.name, f); for (const d of lost) docs.push({ _id: d._id, name: d.name, type: d.type, img: d.img?.startsWith("systems/trpg/icons/") ? "icons/svg/aura.svg" : d.img, // that folder is no longer in the system
				 system: d.system ?? d.data, flags: {}, effects: d.effects ?? [], folder: f._id, sort: docs.length * 1000, ownership: { default: 0 } }); }
		out[pack] = { type, folders: [...folders.values()], docs, lost }; report[pack] = `${docs.length} itens, ${folders.size} pastas, ${kept.size} códigos antigos mantidos, ${lost.length} antigos sem par${lost.length ? `: ${lost.slice(0, 60).map((d) => d.name).join(", ")}` : ""}`;
	}
	return { out, report };
}
let ClassicLevel;
const open = async (dir, create) => { const db = new ClassicLevel(dir, { keyEncoding: "utf8", valueEncoding: "json", createIfMissing: create, errorIfExists: create }); await db.open(); return db; };
/** Every field of template.json, so no document depends on defaults filled in later. */
const whole = (d, kind) => ({ ...d, system: deepMerge(systemFor(d.type, template[kind]), structuredClone(d.system ?? {})) });
/** Documentos → pares chave/valor do Foundry: itens de ficha vão em chave própria e a ficha guarda só os códigos. */
export function pairs({ type, folders, docs }) {
	const out = [], coll = type === "Actor" ? "actors" : "items";
	for (const f of folders) out.push([`!folders!${f._id}`, { ...f, _stats: STATS }]);
	for (const d of docs) { const { items, ...doc } = d; if (items) { for (const i of items) out.push([`!actors.items!${d._id}.${i._id}`, { ...whole(i, "Item"), _stats: STATS }]); doc.items = items.map((i) => i._id); } if (doc.effects?.length) { for (const e of doc.effects) if (e?._id) out.push([`!${coll}.effects!${d._id}.${e._id}`, e]); doc.effects = doc.effects.map((e) => e._id ?? e); } out.push([`!${coll}!${d._id}`, { ...whole(doc, type), _stats: STATS }]); }
	return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	({ ClassicLevel } = await import("classic-level")); // only needed to read or write packs, so the tests run without it
	const target = process.argv[2]; if (!target) { console.error("Use --check or a new folder."); process.exit(2); }
	let stale = 0;
	for (const [name, src] of Object.entries(build().out)) {
		const list = pairs(src).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]);
		if (target === "--check") {
			const copy = fs.mkdtempSync(path.join(os.tmpdir(), "trpg-pack-")); fs.cpSync(PACKS + name, copy, { recursive: true }); // LevelDB writes when it opens: read a copy
			const db = await open(copy, false), back = new Map(await db.iterator().all()); await db.close();
			const wrong = list.filter(([k, v]) => !isDeepStrictEqual(back.get(k), v)).length + Math.max(0, back.size - list.length); stale += wrong; console.log(`${name}: ${list.length} records, ${wrong} out of date`);
		} else {
			const dir = path.join(target, name); fs.mkdirSync(dir, { recursive: true }); const db = await open(dir, true); await db.batch(list.map(([key, value]) => ({ type: "put", key, value }))); await db.compactRange("!", "~"); await db.close(); const again = await open(dir, false); await again.close(); console.log(`${name}: ${list.length} records`);
		}
	}
	process.exitCode = stale ? 1 : 0;
}
