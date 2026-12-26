/**
 * Forma selvagem do druida (Básico p. 54–55): escolhe as habilidades, vira a criatura e volta com um clique.
 * Tudo que a forma muda fica num efeito ativo (flags.trpg.form); apagar o efeito, por qualquer caminho, devolve
 * equipamento, imagem e tamanho do token. As listas vêm dos livros (wildShapes). Testado em trpg-preview/test/forma.test.mjs.
 */
import { sizeIndex, stepDamage, stepSize } from "./rules.js";

const TIERS = { aprimorada: "aprimorada", maior: "maior" };
const DAMAGE = { Mordida: "piercing", Garra: "slashing", Pancada: "bludgeoning" };
const ICON = "icons/magic/nature/wolf-paw-glow-large-green.webp";
const isSize = (id) => id.startsWith("tamanho-");
const isElemental = (id) => id.startsWith("elemental");
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* ---- Regras ---- */

/** Habilidades disponíveis no nível: { pick, list: [{ key, id, name, … }] }; key = "aprimorada:nadar". */
export function formOptions(wildShapes, { pick = 1, tiers = ["basica"] } = {}) {
	const seen = new Set();
	const list = tiers.flatMap((tier) => (wildShapes[tier] ?? []).map((o) => { const twice = seen.has(o.id); seen.add(o.id); return { ...o, key: `${tier}:${o.id}`, tier, name: twice && TIERS[tier] ? `${o.name} (${TIERS[tier]})` : o.name }; }));
	return { pick, list };
}

/** Por que não dá para marcar esta agora ("" = dá). */
export function blockedForm({ pick, list }, picks, key) {
	if (picks.includes(key)) return "";
	const get = (k) => list.find((o) => o.key === k);
	const o = get(key);
	const have = picks.map(get).filter(Boolean);
	if (!o) return "Ainda não disponível";
	const goes = (e, x) => (e.only ?? []).some((p) => x.id === p || (p.endsWith("-") && x.id.startsWith(p)));
	if (have.some((x) => x.id === o.id)) return "A mesma habilidade só entra uma vez";
	if (isSize(o.id) && have.some((x) => isSize(x.id))) return "Escolha um tamanho só";
	if (have.some((x) => isElemental(x.id) && !goes(x, o)) || (isElemental(o.id) && have.some((x) => !goes(o, x)))) return "Elemental só combina com agilidade, brutalidade e tamanhos";
	if (have.length >= pick) return `Você pode escolher ${pick}`;
	return "";
}

/** Tira de uma lista (forma salva) o que não vale mais. */
export const validForms = (options, picks = []) => picks.reduce((out, k) => (options.list.some((o) => o.key === k) && !blockedForm(options, out, k) ? [...out, k] : out), []);

/** Efeitos, ataques e poderes da forma. `size` = tamanho de quem se transforma. */
export function formData(options, picks, size = "med") {
	const chosen = picks.map((k) => options.list.find((o) => o.key === k)).filter(Boolean);
	const to = chosen.find((o) => o.size)?.size;
	const steps = to ? sizeIndex(to) - Math.max(0, sizeIndex(size)) : 0;
	return {
		chosen, steps,
		fx: [...chosen.flatMap((o) => o.fx ?? []), ...(steps ? [{ target: "size", value: steps }] : []), { target: "skill.eng", value: 10, when: "para parecer um animal comum" }],
		attacks: chosen.flatMap((o) => o.attacks ?? []),
		actions: chosen.filter((o) => o.save),
	};
}

/* ---- Na mesa ---- */

/** Efeito da forma em que o personagem está, ou null. */
export const currentShape = (actor) => [...(actor?.effects ?? [])].find((e) => e.flags?.trpg?.form) ?? null;

/** Motivo de não poder lançar magia agora ("" = pode). Magia Natural libera (p. 107). */
export function shapeStopsSpell(actor) {
	return currentShape(actor) && ![...(actor.items ?? [])].some((i) => i.type === "feat" && /^magia natural/i.test(i.name)) ? "Na forma selvagem não dá para lançar magias (o talento Magia Natural libera). Volte ao normal primeiro." : "";
}

/** Vira a criatura. @returns {Promise<boolean>} false = não virou */
export async function takeShape(item, wildShapes, { picks, name = "", img = "" }) {
	const actor = item.actor;
	const uses = item.system.uses ?? {};
	if (Number(uses.max) > 0 && !(Number(uses.value) > 0)) return void ui.notifications.warn(`${item.name}: sem usos restantes hoje.`) ?? false;
	const options = formOptions(wildShapes, item.flags.trpg.forms);
	picks = validForms(options, picks);
	if (!picks.length) return void ui.notifications.warn("Escolha pelo menos uma habilidade para a forma.") ?? false;
	const id = item.id ?? item._id;
	if (currentShape(actor)) await leaveShape(actor); // trocar de forma: devolve tudo antes
	const { fx, attacks, actions, steps, chosen } = formData(options, picks, actor.system.traits?.size);
	const label = name.trim() || "Fera";
	const absorbed = [...actor.items].filter((i) => ["equipment", "weapon"].includes(i.type) && i.system?.equipped && i.system.weaponType !== "natural").map((i) => i.id ?? i._id);
	const tokens = actor.getActiveTokens?.() ?? [];
	const always = globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS;
	// O efeito primeiro: se algo falhar no meio, apagá-lo desfaz o que já mudou
	await actor.createEmbeddedDocuments("ActiveEffect", [{
		name: `Forma selvagem: ${label}`, img: img || item.img || ICON, ...(always === undefined ? {} : { showIcon: always }),
		description: `<p>${esc(chosen.map((o) => o.name).join(", "))}. Retire este efeito para voltar ao normal.</p>`,
		flags: { trpg: { fx, form: { item: id, name: label, absorbed, tokens: Object.fromEntries(tokens.map(({ document: d }) => [d.id, { src: d.texture.src, width: d.width, height: d.height }])), token: tokens[0] ? { src: tokens[0].document.texture.src, width: tokens[0].document.width, height: tokens[0].document.height } : null } } },
	}]);
	const flags = { form: true };
	// Lança animalesca em uso: o bônus dela passa para os ataques naturais e o dado sobe uma categoria (p. 255)
	const beast = [...actor.items].find((i) => i.type === "weapon" && i.system?.equipped && i.flags?.trpg?.beast)?.flags.trpg;
	const plus = Number(beast?.forged?.sel?.bonus) || 0;
	// Veneno: vai junto com o ataque natural (p. 55); sem ataque natural, fica como ação
	const venom = attacks.length ? actions.find((o) => o.id === "veneno") : null;
	if (venom) actions.splice(actions.indexOf(venom), 1);
	const hazard = venom ? { hazard: { kind: "veneno", id: "forma-selvagem", name: venom.name, route: "ferimento", save: "fortitude", dc: 10 + Math.floor((Number(actor.system.details?.level) || 0) / 2) + (Number(actor.system.abilities.con.mod) || 0), fail: { damage: venom.dice } } } : {};
	const act = { type: "action", cost: 1, condition: "" };
	const made = [
		...attacks.map((a) => ({ name: `${a.name} (${label})`, type: "weapon", img: ICON, system: { description: { value: a.count > 1 ? `<p>${a.count} ataques.</p>` : "", chat: "", unidentified: "" }, weaponType: "natural", proficient: true, equipped: true, actionType: "mwak", ...(plus ? { attackBonus: plus } : {}), damage: { parts: [[beast ? `${stepDamage(a.dice, 1)} + ${plus}` : a.dice, DAMAGE[a.name] ?? "slashing"]], versatile: "" }, critical: { threshold: 20, multiplier: 2 }, activation: act }, flags: { trpg: { ...flags, ...hazard, ...(beast ? { magic: { kind: "poder" } } : {}) } } })),
		...actions.map((o) => ({ name: `${o.name} (${label})`, type: "feat", img: ICON, system: { description: { value: `<p>${esc(o.summary)}</p>`, chat: "", unidentified: "" }, actionType: "save", activation: act, damage: { parts: o.dice ? [[o.dice, o.damageType ?? ""]] : [], versatile: "" }, save: { ability: o.save.ability, dc: null, scaling: o.save.key } }, flags: { trpg: { ...flags, saveEffect: o.save.effect ?? "" } } })),
	];
	if (made.length) await actor.createEmbeddedDocuments("Item", made);
	const saved = [{ name: label, img, picks }, ...(item.flags.trpg.savedForms ?? []).filter((f) => f.name !== label)].slice(0, 12);
	await actor.updateEmbeddedDocuments("Item", [
		...absorbed.map((_id) => ({ _id, "system.equipped": false })),
		{ _id: id, "flags.trpg.active": true, "flags.trpg.savedForms": saved, ...(Number(uses.max) > 0 ? { "system.uses.value": Number(uses.value) - 1 } : {}) },
	]);
	const side = steps ? CONFIG.TRPG.tokenSizes?.[stepSize(actor.system.traits?.size, steps)] : null;
	for (const t of tokens) if (img || side) await t.document.update({ ...(img ? { "texture.src": img } : {}), ...(side ? { width: side, height: side } : {}) });
	return true;
}

/** Volta ao normal. */
export async function leaveShape(actor) {
	const fx = currentShape(actor);
	if (!fx) return false;
	await fx.delete();
	await restoring; // o hook não segura o delete: espera devolver o equipamento antes de seguir
	return true;
}
let restoring = null;

/** Hook deleteActiveEffect: a forma acabou (botão, efeito apagado, desmaio) → devolve tudo. Só no computador de quem apagou. */
export function shapeGone(fx, _options, userId) {
	const f = fx.flags?.trpg?.form;
	if (f && userId === game.user.id) return (restoring = restore(fx.parent, f).catch((err) => console.error("TRPG | forma selvagem", err)));
}
async function restore(actor, f) {
	const idOf = (i) => i.id ?? i._id;
	const extra = [...actor.items].filter((i) => i.flags?.trpg?.form).map(idOf);
	if (extra.length) await actor.deleteEmbeddedDocuments("Item", extra);
	const have = new Set([...actor.items].map(idOf));
	const updates = [...(f.absorbed ?? []).filter((id) => have.has(id)).map((_id) => ({ _id, "system.equipped": true })), ...(have.has(f.item) ? [{ _id: f.item, "flags.trpg.active": false }] : [])];
	if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
	if (f.token) for (const t of actor.getActiveTokens?.() ?? []) { const was = f.tokens?.[t.document.id] ?? f.token; await t.document.update({ "texture.src": was.src, width: was.width, height: was.height }); }
}

/** Hook createActiveEffect: inconsciente reverte à forma normal (p. 54). */
export async function shapeOnStatus(fx, _options, userId) {
	if (userId === game.user.id && ["inconsciente", "dead"].some((s) => fx.statuses?.has?.(s)) && currentShape(fx.parent)) await leaveShape(fx.parent);
}

/* ---- Janela ---- */

/** HTML da escolha. `picks` já marcados; `saved` = formas usadas antes. */
export function shapeHTML(options, { picks = [], name = "", img = "", saved = [], uses = "" } = {}) {
	const names = (list) => validForms(options, list).map((k) => options.list.find((o) => o.key === k).name).join(", ");
	return `<div class="trpg-shape">
		${saved.length ? `<div class="trpg-shape-saved" role="group" aria-label="Formas já usadas">${saved.map((s, i) => `<button type="button" data-shape-load="${i}" title="${esc(names(s.picks))}">${s.img ? `<img src="${esc(s.img)}" alt="">` : `<i class="fas fa-paw" aria-hidden="true"></i>`} ${esc(s.name)}</button>`).join("")}</div>` : ""}
		<div class="trpg-shape-id"><label><span>Que criatura?</span><input type="text" name="name" value="${esc(name)}" placeholder="Lobo, urso, águia…"></label><label><span>Imagem do token (opcional)</span><span class="trpg-shape-img"><input type="text" name="img" value="${esc(img)}" placeholder="Deixe vazio para não trocar"><button type="button" data-shape-file title="Procurar imagem" aria-label="Procurar imagem"><i class="fas fa-file-image" aria-hidden="true"></i></button></span></label></div>
		<p class="trpg-shape-count" aria-live="polite"><b>Habilidades: ${picks.length} de ${options.pick}</b>${uses ? `<span>Usos hoje: ${esc(uses)}</span>` : ""}</p>
		<ul>${options.list.map((o) => { const on = picks.includes(o.key); const why = blockedForm(options, picks, o.key); return `<li class="${on ? "is-on" : why ? "is-off" : ""}"><label><input type="checkbox" name="${o.key}"${on ? " checked" : ""}${why ? " disabled" : ""}><span><strong>${esc(o.name)}</strong><small>${esc(o.summary)}</small>${why && !why.startsWith("Você pode") ? `<em>${esc(why)}</em>` : ""}</span></label></li>`; }).join("")}</ul></div>`;
}

/** Liga a janela: marcar redesenha a lista com o que ainda combina. `state()` devolve a escolha. */
export function bindShape(root, options, start, { browse } = {}) {
	let s = { picks: [], name: "", img: "", saved: [], ...start };
	const read = () => { s = { ...s, name: root.querySelector("[name=name]").value, img: root.querySelector("[name=img]").value }; };
	const draw = () => { const top = root.querySelector("ul")?.scrollTop ?? 0; root.innerHTML = shapeHTML(options, s); root.querySelector("ul").scrollTop = top; };
	root.addEventListener("change", (ev) => {
		if (ev.target.type !== "checkbox") return;
		read();
		const key = ev.target.name;
		s.picks = ev.target.checked ? [...s.picks, key] : s.picks.filter((k) => k !== key);
		draw(); root.querySelector(`[name="${key}"]`)?.focus();
	});
	root.addEventListener("click", (ev) => {
		const load = ev.target.closest("[data-shape-load]");
		if (load) { const f = s.saved[Number(load.dataset.shapeLoad)]; s = { ...s, name: f.name, img: f.img ?? "", picks: validForms(options, f.picks) }; return draw(); }
		if (ev.target.closest("[data-shape-file]")) { read(); browse?.(s.img, (path) => { s.img = path; draw(); }); }
	});
	draw();
	return { state: () => { read(); return s; } };
}

/** Botão da habilidade: transformado, volta ao normal; senão, abre a escolha. @returns {Promise<boolean>} ficou transformado? */
export async function toggleShape(item) {
	const actor = item.actor;
	const now = currentShape(actor);
	if (now) { await leaveShape(actor); return false; }
	const uses = item.system.uses ?? {};
	if (Number(uses.max) > 0 && !(Number(uses.value) > 0)) { ui.notifications.warn(`${item.name}: sem usos restantes hoje.`); return false; }
	const { loadLibrary } = await import("./apps/wizard.js");
	const { wildShapes } = await loadLibrary();
	const options = formOptions(wildShapes, item.flags.trpg.forms);
	const saved = item.flags.trpg.savedForms ?? [];
	let ctl;
	const got = await foundry.applications.api.DialogV2.prompt({
		window: { title: "Forma selvagem", icon: "fas fa-paw", resizable: true }, classes: ["dnd5e", "trpg-config-app", "trpg-shape-app"], position: { width: 560 }, rejectClose: false,
		content: `<div data-shape></div>`,
		render: (_ev, d) => { ctl = bindShape((d.element ?? d).querySelector("[data-shape]"), options, { saved, uses: uses.max ? `${uses.value} de ${uses.max}` : "" }, { browse: (current, callback) => new (foundry.applications.apps.FilePicker.implementation ?? foundry.applications.apps.FilePicker)({ type: "imagevideo", current, callback }).render(true) }); },
		ok: { label: "Transformar", icon: "fas fa-paw", callback: () => ctl.state() },
	});
	return got ? takeShape(item, wildShapes, got) : false;
}
