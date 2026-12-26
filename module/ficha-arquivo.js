/**
 * Exportar e importar ficha em arquivo (.json), com os aliados ligados a ela.
 * Aceita também o "Exportar dados" do próprio Foundry. Sem dono, pasta nem permissões: isso é de cada mundo.
 */
import { allyLink, linkedAllies } from "./aliados-mesa.js";
import { plain } from "./filtros.js";
import { readRoll20 } from "./roll20.js";

const FORMAT = "trpg-ficha";
const VERSION = 1;
const LOCAL = ["folder", "sort", "ownership", "_stats"];
const MAX_BYTES = 20 * 1024 * 1024;
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NOT_A_SHEET = "Este não é um arquivo de ficha do Tormenta RPG.";

/* ---- Regras (sem Foundry) ---- */

function portable(source) {
	const data = structuredClone(source);
	const strip = (d) => { const from = d._stats?.compendiumSource; for (const k of LOCAL) delete d[k]; if (from) d._stats = { compendiumSource: from }; };
	strip(data);
	for (const d of [...(data.items ?? []), ...(data.effects ?? [])]) strip(d);
	return data;
}

/** O conteúdo do arquivo. */
export const packSheet = (actor, allies = [], { version = "", world = "", date = "" } = {}) => ({ format: FORMAT, version: VERSION, systemVersion: version, world, date, actor: portable(actor.toObject()), allies: allies.map((a) => portable(a.toObject())) });

export const fileName = (name) => `ficha-${plain(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "personagem"}.json`;

const isPlain = (o) => o !== null && typeof o === "object" && !Array.isArray(o);
const isSheet = (d) => Boolean(d) && ["character", "npc"].includes(d.type) && isPlain(d.system) && Array.isArray(d.items) && d.items.every(isPlain) && typeof d.name === "string";

/** @returns {{problem: string} | {file: object, summary: object} | {roll20: object, summary: object}} */
export function readSheet(text) {
	let raw;
	try { raw = JSON.parse(text); } catch { return { problem: NOT_A_SHEET }; }
	if (raw?.character?.attribs || raw?.schema_version) {
		const roll20 = readRoll20(raw);
		return roll20.problem ? roll20 : { roll20, summary: { name: roll20.name, type: "Ficha do Roll20", classes: roll20.get("Classe"), allies: [], date: "" } };
	}
	if (raw?.format === FORMAT && Number(raw.version) > VERSION) return { problem: "Este arquivo foi feito por uma versão mais nova do sistema. Atualize o sistema e tente de novo." };
	if (raw?.format !== FORMAT && raw?._stats?.systemId && raw._stats.systemId !== "trpg") return { problem: "Esta ficha é de outro sistema de jogo." };
	const file = raw?.format === FORMAT ? raw : { format: FORMAT, version: VERSION, actor: isSheet(raw) ? portable(raw) : null, allies: [] };
	if (!isSheet(file.actor) || !Array.isArray(file.allies ?? []) || !(file.allies ?? []).every(isSheet)) return { problem: NOT_A_SHEET };
	if ((file.allies ?? []).some((a) => !a._id)) return { problem: "Um aliado deste arquivo está sem código. Exporte a ficha de novo." };
	const own = [file.actor, ...(file.allies ?? [])].map((a) => a._id).filter(Boolean);
	if (new Set(own).size !== own.length) return { problem: "O arquivo tem duas fichas com o mesmo código. Exporte a ficha de novo." };
	const { actor } = file;
	const classes = actor.items.filter((i) => i.type === "class").map((c) => `${c.name} ${Number(c.system?.levels) || 1}`).join(" / ");
	return { file, summary: { name: actor.name, type: actor.type === "npc" ? "NPC" : "Personagem", classes, items: actor.items.filter((i) => !["class", "feat", "spell"].includes(i.type)).length, allies: (file.allies ?? []).map((a) => a.name), date: file.date ?? "" } };
}

/** Imagens guardadas na pasta de outro mundo: não vêm no arquivo. */
export function lostImages(file, world) {
	const found = new Set();
	for (const a of [file.actor, ...(file.allies ?? [])]) for (const src of [a.img, a.prototypeToken?.texture?.src, ...a.items.map((i) => i.img)]) if (/^\/?worlds\//.test(src ?? "") && src.replace(/^\//, "").split("/")[1] !== world) found.add(src);
	return [...found];
}

/** Troca o código das fichas em tudo o que aponta para elas (efeitos, vínculo do aliado). */
function renamed(list, ids) {
	let text = JSON.stringify(list);
	for (const [from, to] of ids) if (from !== to) text = text.replaceAll(`Actor.${from}`, `Actor.${to}`);
	return JSON.parse(text).map((d) => ({ ...d, _id: ids.get(d._id) ?? d._id }));
}
function linkedTo(d, link) {
	const { ally, ...trpg } = d.flags?.trpg ?? {};
	return { ...d, flags: { ...d.flags, trpg: { ...trpg, ...(link ? { ally: link } : {}) } } };
}

/** Os dados para criar ficha nova: principal primeiro, depois os aliados. */
export function newSheets(file, { taken, newId }) {
	const all = [file.actor, ...(file.allies ?? [])].map((a) => ({ ...a, _id: a._id || newId() }));
	const ids = new Map(all.map((a) => [a._id, taken(a._id) ? newId() : a._id]));
	const [main, ...allies] = renamed(all, ids);
	return [linkedTo(main, null), ...allies];
}

/** Os dados para trocar uma ficha que já existe. `ally` = vínculo que ela tem hoje (não muda). */
export const replacement = (file, { id, ally }) => linkedTo(renamed([file.actor], new Map([[file.actor._id, id]]))[0], ally);

/** Troca a ficha e os aliados do mesmo lugar; o aliado que faltava é criado. */
export async function replaceSheet(actor, file, { allies, create, taken, newId }) {
	if (actor.type !== file.actor.type) throw new Error("O tipo da ficha do arquivo é diferente (personagem e NPC).");
	// Todos os endereços primeiro: a ficha principal e os aliados citam uns aos outros
	const places = (file.allies ?? []).map((data) => { const here = allies.find((a) => allyLink(a).key === data.flags?.trpg?.ally?.key); return { data, here, id: here?.id ?? (taken(data._id) ? newId() : data._id) }; });
	const ids = new Map([[file.actor._id, actor.id], ...places.map((p) => [p.data._id, p.id])]);
	await actor.importFromJSON(JSON.stringify(linkedTo(renamed([file.actor], ids)[0], allyLink(actor))));
	const missing = [];
	for (const { data, here } of places) {
		const [ready] = renamed([data], ids);
		if (here) await here.importFromJSON(JSON.stringify(ready));
		else missing.push(ready);
	}
	if (missing.length) await create(missing);
}

/* ---- Ligação com o Foundry ---- */

const world = () => ({ taken: (id) => game.actors.has(id), newId: () => foundry.utils.randomID(), create: (list) => CONFIG.Actor.documentClass.createDocuments(list, { keepId: true, trpgDiary: false }) });

/** Baixa a ficha (e os aliados) em um arquivo. */
export function exportSheet(actor, { quiet = false } = {}) {
	const allies = linkedAllies(actor).filter((a) => a.isOwner);
	const file = packSheet(actor, allies, { version: game.system.version, world: game.world.id, date: new Date().toISOString().slice(0, 10) });
	foundry.utils.saveDataToFile(JSON.stringify(file), "application/json", fileName(actor.name));
	if (!quiet) ui.notifications.info(`Arquivo de ${actor.name} baixado${allies.length ? `, com ${allies.map((a) => a.name).join(", ")}` : ""}.`);
}

/** O corpo da janela de importar, conforme o que foi escolhido. */
export function importHTML({ summary, problem, roll20, lost = [], target = null, name = "" } = {}) {
	const line = (label, v) => (v ? `<div><dt>${label}</dt><dd>${esc(v)}</dd></div>` : "");
	return `<label class="trpg-import-pick"><i class="fas fa-file-import" aria-hidden="true"></i><span><strong>${name ? esc(name) : "Escolher arquivo"}</strong><small>${name ? "Clique para escolher outro" : "Clique ou solte aqui o .json da ficha (daqui ou do Roll20)"}</small></span><input type="file" accept=".json,application/json"></label>
		${problem ? `<p class="trpg-import-problem" role="alert">${esc(problem)}</p>` : ""}
		${summary ? `<dl class="trpg-import-sum">${line("Nome", summary.name)}${line("Tipo", summary.type)}${line("Classes", summary.classes)}${line("Itens", summary.items === undefined ? "" : String(summary.items))}${line("Aliados", summary.allies.join(", "))}${line("Exportada em", summary.date && summary.date.split("-").reverse().join("/"))}</dl>` : ""}
		${lost.length ? `<p class="trpg-import-note">${lost.length === 1 ? "Uma imagem é" : `${lost.length} imagens são`} do outro mundo e não ${lost.length === 1 ? "vem" : "vêm"} no arquivo: copie para este ou troque depois.</p>` : ""}
		${summary && target ? `<p class="trpg-import-note">"Trocar esta ficha" apaga o que está em <strong>${esc(target)}</strong> e põe o do arquivo no lugar. Uma cópia da ficha de agora é baixada antes.</p>` : ""}
		${roll20 ? `<p class="trpg-import-note">Na próxima janela você confere os nomes e os números antes de gravar.</p>` : ""}`;
}

/** Janela de importar. Com `actor`, também oferece trocar a ficha aberta. */
export async function openImport(actor = null) {
	const canCreate = game.user.isGM || game.user.can("ACTOR_CREATE");
	const canSwap = Boolean(actor?.isOwner && !actor.isToken);
	if (!canCreate && !canSwap) return void ui.notifications.warn("Você não tem permissão para criar fichas. Abra a sua ficha e importe por ela.");
	let got = {};
	const act = await foundry.applications.api.DialogV2.wait({
		window: { title: "Importar ficha", icon: "fas fa-file-import" }, classes: ["dnd5e", "trpg-config-app", "trpg-import"], position: { width: 460 }, rejectClose: false,
		content: `<div data-import>${importHTML()}</div>`,
		buttons: [
			...(canSwap ? [{ action: "swap", label: "Trocar esta ficha", icon: "fas fa-right-left", disabled: true }] : []),
			...(canCreate ? [{ action: "new", label: "Criar ficha nova", icon: "fas fa-user-plus", disabled: true, default: true }] : []),
			{ action: "cancel", label: "Cancelar", icon: "fas fa-xmark" },
		],
		render: (_ev, d) => bindImport((d.element ?? d).querySelector("[data-import]"), { target: canSwap ? actor : null, onRead: (r) => { got = r; } }),
	});
	if (!["swap", "new"].includes(act)) return null;
	if (got.roll20) {
		const { openRoll20 } = await import("./apps/roll20.js");
		return openRoll20({ sheet: got.roll20, confirm: act === "new" ? "Criar ficha" : `Trocar ${actor.name}`, onData: (data) => importFile({ format: FORMAT, version: VERSION, actor: { effects: [], ...data, items: data.items.map((i) => ({ _id: foundry.utils.randomID(), ...i })) }, allies: [] }, act, actor, canCreate) });
	}
	if (!got.file) return null;
	try { return await importFile(got.file, act, actor, canCreate); } catch (err) {
		console.error("TRPG | importar ficha", err);
		ui.notifications.error("Não foi possível importar a ficha (detalhes no console, F12).");
		return null;
	}
}

/** Cria a ficha nova ou troca a aberta (baixando antes a de agora). */
async function importFile(file, act, actor, canCreate) {
	if (act === "new") {
		const [main] = await world().create(newSheets(file, world()));
		ui.notifications.info(`${main.name} foi importado.`);
		main.sheet.render({ force: true });
		return main;
	}
	exportSheet(actor, { quiet: true });
	await replaceSheet(actor, file, { ...world(), allies: linkedAllies(actor), create: canCreate ? world().create : async (l) => ui.notifications.warn(`Peça ao mestre para importar: ${l.map((a) => a.name).join(", ")}.`) });
	ui.notifications.info(`${actor.name} foi trocado pela ficha do arquivo.`);
	return actor;
}

/** Liga a escolha do arquivo (clique ou soltar) e libera os botões quando ele serve. */
export function bindImport(box, { target = null, onRead = () => {}, worldId = globalThis.game?.world?.id } = {}) {
	const buttons = () => box.closest("dialog, form, .application")?.querySelectorAll("button[data-action=swap], button[data-action=new]") ?? [];
	let turn = 0;
	const read = async (f) => {
		if (!f) return;
		const mine = ++turn;
		onRead({}); // enquanto lê, nada da escolha anterior vale
		for (const b of buttons()) b.disabled = true;
		const r = f.size > MAX_BYTES ? { problem: "O arquivo é grande demais para ser uma ficha." } : await f.text().then(readSheet).catch(() => ({ problem: NOT_A_SHEET }));
		if (!box.isConnected || mine !== turn) return; // escolheram outro arquivo no meio da leitura
		const sameType = !target || (r.roll20 ? "character" : r.file?.actor.type) === target.type;
		onRead(r.problem ? {} : r);
		box.innerHTML = importHTML({ ...r, name: f.name, lost: r.file ? lostImages(r.file, worldId) : [], target: target && sameType ? target.name : null });
		for (const b of buttons()) b.disabled = Boolean(r.problem) || (b.dataset.action === "swap" && !sameType);
		box.querySelector("input").focus();
	};
	for (const b of buttons()) b.disabled = true;
	box.addEventListener("change", (ev) => { ev.stopPropagation(); void read(ev.target.files?.[0]); });
	for (const t of ["dragover", "dragleave", "drop"]) box.addEventListener(t, (ev) => {
		ev.preventDefault(); ev.stopPropagation();
		box.classList.toggle("is-over", t === "dragover");
		if (t === "drop") void read(ev.dataTransfer?.files?.[0]);
	});
}
