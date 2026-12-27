/** Aba "Gerar NPC" do Bestiário: só HTML e DOM (a janela real e o preview usam as mesmas funções). */
import { ALIGNMENTS } from "./ficha-itens.js";
import { generateNpc, npcGear, npcSheet, pools, PROFILES } from "./gerador.js";
import { SKILL_NAMES } from "./livros.js";
import { cartEntry, shopCatalog } from "./loja.js";
import { modelById, npcModels, raceModelId } from "./modelos.js";
import { npcName, npcTraits } from "./personalidade.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const cap = (t) => esc(t[0].toUpperCase() + t.slice(1));
const AB = { str: "For", dex: "Des", con: "Con", int: "Int", wis: "Sab", cha: "Car" };
const AL = Array.isArray(ALIGNMENTS) ? Object.fromEntries(ALIGNMENTS) : ALIGNMENTS;
export const MAX_GROUP = 12;
export const newGen = () => ({ preset: "", force: false, level: "3", profile: "comum", race: "", class: "", second: "", secondAt: "2", prestige: "", prestigeAt: "5", feat: "", featAt: "1", alignment: "", deity: "", model: "", surprise: false, side: "-1", count: "1", fight: true, made: [], pick: 0, model: "" });
/** O que um modelo guarda: só as escolhas do formulário. */
const BASE = Object.keys(newGen()).filter((k) => !["made", "pick", "preset", "force", "fight"].includes(k));

const int = (v, min, max, def) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && String(v).trim() !== "" ? Math.max(min, Math.min(max, n)) : def; };
/** O formulário vira o pedido do gerador. */
export function requestOf(s, lib) {
	const feat = s.feat.trim() ? lib.feats.find((f) => f.name.toLowerCase() === s.feat.trim().toLowerCase()) : null, level = int(s.level, 1, 20, 1), at = (v) => int(v, 1, level, 1);
	return { level, profile: s.profile, surprise: s.surprise, ...(s.race ? { race: s.race } : {}), ...(s.class ? { class: s.class } : {}), ...(s.alignment ? { alignment: s.alignment } : {}), ...(s.deity ? { deity: s.deity } : {}), ...(s.model ? { model: s.model } : {}),
		...(s.second ? { second: { id: s.second, at: Math.max(2, at(s.secondAt)) } } : {}), ...(s.prestige ? { prestige: { id: s.prestige, at: at(s.prestigeAt) } } : {}), ...(feat ? { feats: [{ id: feat.id, at: at(s.featAt) }] } : {}) };
}
export function makeNpc(s, lib, rnd = Math.random, taken = []) {
	const n = generateNpc(lib, requestOf(s, lib), rnd);
	return { ...n, gear: npcGear(n, lib, rnd), name: npcName(n.plan.race.id, rnd, taken), traits: npcTraits(rnd), side: Number(s.side) };
}

export function npcHTML(n, lib, s) {
	const p = npcSheet(n, lib), cat = shopCatalog(lib), st = p.state, named = (l, id) => l.find((x) => x.id === id)?.name ?? id;
	const fact = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : "");
	const choiceName = (f) => SKILL_NAMES[f.choice] ?? [...(lib.spells ?? []), ...(lib.deities ?? []), ...(lib.feats.find((x) => x.id === f.id)?.options ?? [])].find((x) => x.id === f.choice)?.name ?? f.choice;
	const feats = [...new Set(st.feats.filter((f) => !/^usar-/.test(f.id)).map((f) => named(lib.feats, f.id) + (f.choice ? ` (${choiceName(f)})` : "")))];
	const spells = [...new Set(st.spells ?? [])].map((id) => named(lib.spells ?? [], id)).sort((a, b) => a.localeCompare(b));
	const gear = Object.entries(n.gear.cart).map(([id, q]) => `${q > 1 ? `${q}× ` : ""}${cartEntry(id, cat, lib)?.name ?? id}`);
	const keep = [["race", n.plan.race.id, p.race], ["class", n.plan.levels[0].class, named(lib.classes, n.plan.levels[0].class)], ["alignment", n.plan.alignment, AL[n.plan.alignment]]];
	return `<label class="trpg-gn-name"><span>Nome</span><input type="text" data-gn-name value="${esc(n.name)}" maxlength="80"><button type="button" class="is-icon" data-gn-rename title="Sortear outro nome" aria-label="Sortear outro nome">${icon("fa-dice")}</button></label>
		<p class="trpg-bt-line">${esc(p.race)}, ${esc(p.classes.map((c) => `${c.name} ${c.n}`).join(" / "))}, ${esc(AL[n.plan.alignment] ?? "")}${n.plan.deity ? `, devoto de ${esc(named(lib.deities, n.plan.deity))}` : ""}. ${PROFILES[n.profile].name}, ND ${n.cr}</p>${n.model ? `<p class="trpg-gn-hint">Modelo ${esc(modelById(n.model).name)}: ${esc(modelById(n.model).src)}, p. ${modelById(n.model).page}</p>` : ""}
		<div class="trpg-gn-keep"><span>Manter no próximo sorteio</span>${keep.map(([k, v, t]) => `<button type="button" data-gn-keep="${k}" data-v="${esc(v)}" aria-pressed="${s[k] === v}">${icon(s[k] === v ? "fa-lock" : "fa-lock-open")} ${esc(t)}</button>`).join("")}</div>
		${n.unmet.length ? `<p class="trpg-gn-warn">${icon("fa-triangle-exclamation")} <span>Não coube: ${esc(n.unmet.join(", "))}. Suba o nível, solte outra escolha ou sorteie de novo.</span></p>` : ""}
		${n.problems?.length ? `<div class="trpg-gn-check is-bad"><b>Fora da regra</b><ul>${n.problems.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>${n.uuid ? "" : `<label class="trpg-gn-c"><input type="checkbox" data-gn-force${s.force ? " checked" : ""}> <span>Criar mesmo assim</span></label>`}</div>` : ""}
		${n.checks.length ? `<div class="trpg-gn-check"><b>Confirme com a mesa</b><ul>${n.checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div>` : ""}
		<div class="trpg-bt-nums">${[["CA", p.ac], ["PV", p.hp], ["PM", p.mp.reduce((t, m) => t + m.value, 0)], ["Fort", signed(p.saves.Fortitude)], ["Ref", signed(p.saves.Reflexos)], ["Von", signed(p.saves.Vontade)], ["Ataque", signed(p.bab)]].map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join("")}</div>
		<dl class="trpg-hz-facts">${fact("Modelo", n.model ? esc((lib.models.find((m) => m.id === raceModelId(n.model))?.traits ?? []).map((t, i) => (i || n.model === "meio-dragao" ? t.name : t.summary.replace(/\.$/, ""))).join(". ")) : "")}${fact("Habilidades", Object.entries(AB).map(([k, t]) => `${t} ${st.abilities[k]}`).join(", "))}${fact("Perícias", esc(st.skills.map((k) => SKILL_NAMES[k]).join(", ")))}${fact("Talentos", esc(feats.join(", ")))}${fact("Magias", esc(spells.join(", ")))}${fact("Equipamento", esc([...gear, n.gear.coins ? `${n.gear.coins} TO` : ""].filter(Boolean).join(", ")))}
			${fact("Aparência", cap(n.traits.look))}${fact("Jeito", cap(n.traits.manner))}${fact("Quer", cap(n.traits.goal))}${fact("Segredo", `${cap(n.traits.secret)} <small>(só nas notas do mestre)</small>`)}</dl>`;
}

/** on: { create(npcs, { place, fight }), open(uuid), models() → [{name, base}], saveModels(list) } · ctx(): { scene } */
export function bindGenerator(root, lib, s, ctx, on, rnd = Math.random) {
	const $ = (q) => root.querySelector(q), all = pools(lib), byName = (a, b) => a.name.localeCompare(b.name);
	const opts = (l, v, none) => `<option value="">${none}</option>${l.toSorted(byName).map((x) => `<option value="${esc(x.id)}"${x.id === v ? " selected" : ""}>${esc(x.name)}</option>`).join("")}`;
	const sel = (k, label, html, wide = false) => `<label class="trpg-gn-f${wide ? " is-wide" : ""}"><span>${label}</span><select data-gn="${k}">${html}</select></label>`;
	const num = (k, label, max = 20, min = 1) => `<label class="trpg-gn-f"><span>${label}</span><input type="number" min="${min}" max="${max}" data-gn="${k}" value="${esc(s[k])}"></label>`;
	const plain = (l, v) => l.map(([id, t]) => `<option value="${id}"${id === v ? " selected" : ""}>${t}</option>`).join("");
	let busy = false, naming = false;
	const models = () => on.models?.() ?? [];
	const modelBar = () => !on.saveModels ? "" : `<div class="trpg-gn-models">${naming ? `<label class="trpg-gn-f"><span>Nome para estas escolhas</span><input type="text" data-gn-modelname maxlength="60" value="${esc(s.preset)}" placeholder="Ex.: Guarda de Valkaria"></label><div><button type="button" data-gn-modelok>${icon("fa-check")} Salvar</button><button type="button" data-gn-modelno>Cancelar</button></div>`
		: `${models().length ? `<label class="trpg-gn-f"><span>Escolhas salvas</span><select data-gn-model><option value="">Nenhum</option>${models().map((m) => m.name).sort((a, b) => a.localeCompare(b)).map((n) => `<option${n === s.preset ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>` : ""}<div><button type="button" data-gn-modelnew title="Guardar as escolhas abaixo para usar outra vez">${icon("fa-bookmark")} Salvar escolhas</button>${s.preset ? `<button type="button" data-gn-modeldel>${icon("fa-trash")} Apagar</button>` : ""}</div>`}</div>`;
	const saveModel = async (name) => { const rest = models().filter((m) => m.name.toLowerCase() !== name.toLowerCase()); await on.saveModels([...rest, { name, base: Object.fromEntries(BASE.map((k) => [k, s[k]])) }]); s.preset = name; naming = false; form(); $("[data-gn-model]")?.focus(); };
	const form = () => {
		const more = root.querySelector("details")?.open ?? Boolean(s.second || s.prestige || s.feat || s.alignment || s.deity || s.model || s.surprise);
		$(".trpg-gn-form").innerHTML = `${modelBar()}<div class="trpg-gn-fields">${sel("profile", "Perfil", plain(Object.entries(PROFILES).map(([k, p]) => [k, p.name]), s.profile), true)}<p class="trpg-gn-hint">${PROFILES[s.profile].hint}</p>
			${num("level", "Nível")}${num("count", "Quantos", MAX_GROUP)}${sel("race", "Raça", opts(all.races, s.race, "Sortear"), true)}${sel("class", "Classe", opts(all.classes, s.class, "Sortear"), true)}${sel("side", "No mapa", plain([["-1", "Inimigo"], ["0", "Neutro"], ["1", "Aliado do grupo"]], s.side), true)}</div>
			<details${more ? " open" : ""}><summary>Mais opções</summary><div class="trpg-gn-fields">${sel("second", "Segunda classe", opts(all.classes, s.second, "Nenhuma"), true)}${s.second ? num("secondAt", "A partir do nível", 20, 2) : ""}
				${sel("prestige", "Classe de prestígio", opts(all.prestige, s.prestige, "Nenhuma"), true)}${s.prestige ? num("prestigeAt", "A partir do nível", 20, 2) : ""}
				<label class="trpg-gn-f is-wide"><span>Talento</span><input type="text" list="trpg-gn-feats" data-gn="feat" value="${esc(s.feat)}" placeholder="Escreva o nome"></label><datalist id="trpg-gn-feats">${lib.feats.filter((f) => !f.hidden && !f.within && !lib.off?.has(f.book)).map((f) => `<option value="${esc(f.name)}"></option>`).join("")}</datalist>${s.feat ? num("featAt", "A partir do nível") : ""}
				${sel("model", "Modelo", opts(npcModels(), s.model, "Nenhum"), true)}${sel("alignment", "Tendência", `<option value="">A que servir</option>${plain(Object.entries(AL), s.alignment)}`, true)}${sel("deity", "Divindade", opts(lib.deities ?? [], s.deity, "A que servir"), true)}
				<label class="trpg-gn-c is-wide"><input type="checkbox" data-gn="surprise"${s.surprise ? " checked" : ""}> <span>Surpresa: talentos e magias ao acaso, sem combinar</span></label></div></details>`;
	};
	const panel = () => {
		const n = s.made[s.pick], many = s.made.length > 1, open = s.made.filter((x) => !x.uuid).length, scene = ctx().scene;
		$(".trpg-gn-panel").innerHTML = !n ? `<div class="trpg-bt-scroll"><h3>Gerar NPC</h3><p class="trpg-hz-text">Escolha só o que importa e clique em Sortear. O resto sai pronto: raça, classe, talentos, magias, equipamento, nome e personalidade, sempre com os pré-requisitos cumpridos.</p></div>`
			: `${many ? `<nav class="trpg-gn-group" aria-label="NPCs sorteados">${s.made.map((x, i) => `<button type="button" data-gn-pick="${i}"${i === s.pick ? ' aria-current="true"' : ""}>${x.uuid ? `${icon("fa-check")} ` : ""}${esc(x.name)}</button>`).join("")}</nav>` : ""}
			<div class="trpg-bt-scroll">${npcHTML(n, lib, s)}</div>
			<footer>${n.uuid ? `<button type="button" data-gn-open>${icon("fa-id-card")} Abrir ficha</button>` : ""}${open ? `<label class="trpg-gn-c"><input type="checkbox" data-gn="fight"${s.fight ? " checked" : ""}> <span>Somar no encontro</span></label><button type="button" data-gn-create>${icon("fa-id-card")} ${open > 1 ? `Criar ${open} fichas` : "Criar ficha"}</button><button type="button" class="is-main" data-gn-place${scene ? "" : ' disabled title="Abra uma cena primeiro"'}>${icon("fa-location-dot")} Criar e pôr no mapa</button>` : `<span class="trpg-gn-done">${icon("fa-check")} ${many ? "Fichas criadas" : "Ficha criada"} na pasta NPCs</span>`}</footer>`;
	};
	const paint = () => new Promise((r) => setTimeout(r, 30)); // deixa a tela mostrar o andamento antes do cálculo pesado
	const roll = async () => {
		if (busy) return; busy = true;
		const total = int(s.count, 1, MAX_GROUP, 1), b = $("[data-gn-roll]"), made = []; b.disabled = true; s.error = "";
		try {
			for (let i = 0; i < total; i++) { b.innerHTML = `${icon("fa-dice")} Montando${total > 1 ? ` ${i + 1} de ${total}` : ""}…`; await paint(); made.push(makeNpc(s, lib, rnd, made.map((x) => x.name))); }
			s.made = made; s.pick = 0; s.force = false;
		} catch (err) { console.error("TRPG | gerador", err); on.fail?.(); }
		finally { busy = false; b.disabled = false; b.innerHTML = `${icon("fa-dice")} ${s.made.length ? "Sortear de novo" : "Sortear"}`; }
		panel();
		const body = $(".trpg-hz-body"); if (body.scrollHeight > body.clientHeight + 4) body.scrollTop += $(".trpg-gn-panel").getBoundingClientRect().top - body.getBoundingClientRect().top; // janela estreita: mostra o resultado
	};
	const create = async (place) => {
		if (busy) return;
		const list = s.made.filter((x) => !x.uuid), bad = list.findIndex((x) => x.problems?.length);
		if (bad >= 0 && !s.force) { s.pick = bad; panel(); return void $("[data-gn-force]")?.focus(); } // mostra o que está fora da regra e espera a confirmação
		busy = true;
		for (const b of root.querySelectorAll("footer button")) b.disabled = true;
		try { await on.create(list, { place, fight: s.fight }); } catch (err) { console.error("TRPG | gerador", err); on.fail?.(); } finally { busy = false; }
		panel();
	};
	root.innerHTML = `<div class="trpg-hz-body"><div class="trpg-hz-side trpg-gn-side"><div class="trpg-gn-form"></div><div class="trpg-gn-go"><button type="button" class="is-main" data-gn-roll>${icon("fa-dice")} ${s.made.length ? "Sortear de novo" : "Sortear"}</button></div></div><section class="trpg-hz-panel trpg-gn-panel"></section></div>`;
	root.addEventListener("click", (ev) => {
		const b = ev.target.closest("button"); if (!b) return; const d = b.dataset, n = s.made[s.pick];
		if ("gnRoll" in d) void roll();
		else if (d.gnPick) { s.pick = Number(d.gnPick); panel(); $(`[data-gn-pick="${s.pick}"]`)?.focus(); }
		else if (d.gnKeep) { s[d.gnKeep] = s[d.gnKeep] === d.v ? "" : d.v; form(); panel(); $(`[data-gn-keep="${d.gnKeep}"]`)?.focus(); }
		else if ("gnRename" in d) { n.name = npcName(n.plan.race.id, rnd, s.made.map((x) => x.name)); panel(); $("[data-gn-rename]").focus(); }
		else if ("gnCreate" in d) void create(false); else if ("gnPlace" in d) void create(true);
		else if ("gnOpen" in d) void on.open(n.uuid);
		else if ("gnModelnew" in d) { naming = true; form(); $("[data-gn-modelname]").focus(); }
		else if ("gnModelno" in d) { naming = false; form(); $("[data-gn-modelnew]").focus(); }
		else if ("gnModelok" in d) { const f = $("[data-gn-modelname]"), v = f.value.trim(); if (v) void saveModel(v); else f.focus(); }
		else if ("gnModeldel" in d) void (async () => { await on.saveModels(models().filter((m) => m.name !== s.preset)); s.preset = ""; form(); $("[data-gn-modelnew]").focus(); })();
	});
	root.addEventListener("change", (ev) => { if ("gnForce" in ev.target.dataset) s.force = ev.target.checked; });
	root.addEventListener("input", (ev) => { if ("gnName" in ev.target.dataset) { s.made[s.pick].name = ev.target.value; const chip = root.querySelector('.trpg-gn-group [aria-current="true"]'); if (chip) chip.textContent = ev.target.value; } });
	root.addEventListener("keydown", (ev) => { if (!("gnModelname" in ev.target.dataset)) return; if (ev.key === "Enter") { ev.preventDefault(); $("[data-gn-modelok]").click(); } if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); $("[data-gn-modelno]").click(); } });
	root.addEventListener("change", (ev) => {
		if ("gnModel" in ev.target.dataset) { // livro desligado ou item da casa apagado: a escolha que sumiu volta para "Sortear"
			const m = models().find((x) => x.name === ev.target.value); s.preset = m?.name ?? ""; Object.assign(s, Object.fromEntries(BASE.map((k) => [k, (m?.base ?? newGen())[k] ?? newGen()[k]])));
			for (const [k, l] of [["race", all.races], ["class", all.classes], ["second", all.classes], ["prestige", all.prestige]]) if (s[k] && !l.some((x) => x.id === s[k])) s[k] = "";
			form(); if (s.made.length) panel(); $("[data-gn-model]")?.focus(); return;
		}
		const k = ev.target.dataset.gn; if (!k) return;
		s[k] = ev.target.type === "checkbox" ? ev.target.checked : ev.target.value;
		if (["second", "prestige", "feat", "profile"].includes(k)) { form(); $(`[data-gn="${k}"]`)?.focus(); }
		if (["race", "class", "alignment"].includes(k) && s.made.length) panel();
	});
	form(); panel();
	return { refresh: panel };
}
