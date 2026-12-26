/** Oficina do mestre: criar e mudar o que é "da casa". Só HTML e DOM (a janela real e o preview usam as mesmas funções). */
import { KINDS, copyOf, create, problemsOf, readHouse } from "./casa.js";
import { ABILITY_NAMES, SKILL_NAMES } from "./livros.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const get = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);
const set = (o, path, v) => { const k = path.split("."); const last = k.pop(); k.reduce((a, p) => (a[p] ??= {}), o)[last] = v; };
const number = (v) => { const s = String(v).trim().replace(",", "."); return s !== "" && Number.isFinite(Number(s)) ? Number(s) : s; };

/** O que um bônus pode mudar, em português. */
export const TARGETS = [
	["Defesa", { ac: "Classe de armadura", hp: "Pontos de vida", "hp.level": "PV por nível", mp: "Pontos de magia", rd: "Redução de dano", "re.fire": "Resistência a fogo", "re.cold": "Resistência a frio", "re.acid": "Resistência a ácido", "re.lightning": "Resistência a eletricidade", "re.thunder": "Resistência a som", rm: "Resistência a magia", fastHeal: "Cura acelerada" }],
	["Combate", { attack: "Ataques (todos)", "attack.melee": "Ataques corpo a corpo", "attack.ranged": "Ataques à distância", damage: "Dano (todos)", "damage.melee": "Dano corpo a corpo", "damage.ranged": "Dano à distância", maneuver: "Manobras", "dc.ability": "CD das habilidades", "dc.spell": "CD das magias", speed: "Deslocamento (metros)" }],
	["Resistências", { save: "Todas as resistências", "save.fortitude": "Fortitude", "save.reflex": "Reflexos", "save.will": "Vontade" }],
	["Atributos", ABILITY_NAMES],
	["Perícias", { skill: "Todas as perícias", ...Object.fromEntries(Object.entries(SKILL_NAMES).filter(([k]) => !k.includes("*")).map(([k, v]) => [`skill.${k}`, v])) }],
];
const SIZES = { tiny: "Mínimo", sm: "Pequeno", med: "Médio", lg: "Grande", huge: "Enorme", grg: "Descomunal", colossal: "Colossal" };
const BABS = { low: "Baixo (mago)", med: "Médio (clérigo)", high: "Alto (guerreiro)" };
const FEAT_TYPES = { combate: "Combate", pericia: "Perícia", magia: "Magia", destino: "Destino", concedido: "Concedido", tormenta: "Tormenta", racial: "Racial", regional: "Regional" };
const CREATURE = { animal: "Animal", construto: "Construto", espirito: "Espírito", humanoid: "Humanoide", monstro: "Monstro", mortoVivo: "Morto-vivo" };
const TREASURE = { nenhum: "Nenhum", metade: "Metade", padrao: "Padrão", dobro: "Dobro", triplo: "Triplo" };
const DAMAGE = { slashing: "corte", piercing: "perfuração", bludgeoning: "esmagamento", fire: "fogo", cold: "frio", acid: "ácido", lightning: "eletricidade", thunder: "som", necrotic: "energia negativa" };

const SAVES = { "": "Sem teste", fortitude: "Fortitude", reflex: "Reflexos", will: "Vontade" };
const AREAS = { "": "Sem área", cone: "Cone", radius: "Raio", line: "Linha" };
const RECHARGE = { "": "À vontade", "1d4": "Volta em 1d4 rodadas", "1d6": "Volta em 1d6 rodadas" };
const opt = (l, v) => Object.entries(l).map(([k, t]) => `<option value="${esc(k)}"${String(v) === k ? " selected" : ""}>${esc(t)}</option>`).join("");
const field = (x, path, label, { type = "text", list = null, wide = false, min = "", hint = "" } = {}) => `<label class="trpg-ca-f${wide ? " is-wide" : ""}"${hint ? ` title="${esc(hint)}"` : ""}><span>${label}</span>${list ? `<select data-p="${path}">${opt(list, get(x, path))}</select>` : type === "area" ? `<textarea data-p="${path}" rows="3">${esc(get(x, path))}</textarea>` : `<input type="${type}" data-p="${path}" value="${esc(get(x, path))}"${min !== "" ? ` min="${min}"` : ""}>`}</label>`;
const block = (title, body, action = "") => `<fieldset class="trpg-ca-b"><legend>${title}</legend>${body}${action}</fieldset>`;
const more = (path, label) => `<button type="button" data-ca-more="${path}">${icon("fa-plus")} ${label}</button>`;
const del = (path) => `<button type="button" class="is-icon" data-ca-less="${path}" title="Tirar" aria-label="Tirar">${icon("fa-trash")}</button>`;

/** Linhas de bônus: o que muda, quanto, quando. */
const fxRows = (x, path) => (get(x, path) ?? []).map((e, i) => `<div class="trpg-ca-fx"><select data-p="${path}.${i}.target" aria-label="O que muda"><option value="">O que muda…</option>${TARGETS.map(([g, l]) => `<optgroup label="${g}">${opt(l, e.target)}</optgroup>`).join("")}${e.target && !TARGETS.some(([, l]) => l[e.target]) ? `<option value="${esc(e.target)}" selected>${esc(e.target)}</option>` : ""}</select>
	<input type="text" data-p="${path}.${i}.value" value="${esc(e.value)}" placeholder="+2 ou 1d6" aria-label="Quanto"><input type="text" data-p="${path}.${i}.when" value="${esc(e.when ?? "")}" placeholder="Sempre (ou: contra dragões)" title="${esc(e.when ?? "")}" aria-label="Quando">${del(`${path}.${i}`)}</div>`).join("") + more(path, "Bônus automático");
const power = (x, path, { levels = 0 } = {}) => (get(x, path) ?? []).map((f, i) => `<div class="trpg-ca-pw"><div class="trpg-ca-row">${field(x, `${path}.${i}.name`, "Nome")}${levels ? `<label class="trpg-ca-f ${[f.at].flat().length > 4 ? "is-mid" : "is-short"}"><span>Nível</span><input type="text" data-p="${path}.${i}.at" value="${esc([f.at].flat().join(", "))}" title="Em mais de um nível: 1, 4, 7"></label>` : ""}${del(`${path}.${i}`)}</div>${field(x, `${path}.${i}.summary`, "O que faz", { type: "area", wide: true })}${fxRows(x, `${path}.${i}.fx`)}</div>`).join("");
const requires = (x) => (x.requires ?? []).map((r, i) => { const k = ["ability", "bab", "level", "skill", "feat"].find((y) => y in r) ?? "text"; /* campo vazio ainda conta como o tipo escolhido */ return `<div class="trpg-ca-rq"><select data-ca-req="${i}" aria-label="Tipo de pré-requisito">${opt({ ability: "Atributo mínimo", bab: "Bônus base de ataque", level: "Nível", skill: "Perícia treinada", feat: "Talento", text: "Outro (texto)" }, k)}</select>${k === "ability" ? `<select data-p="requires.${i}.ability">${opt(ABILITY_NAMES, r.ability)}</select><input type="number" data-p="requires.${i}.min" value="${esc(r.min)}" aria-label="Mínimo">` : k === "skill" ? `<select data-p="requires.${i}.skill">${opt(SKILL_NAMES, r.skill)}</select>` : k === "feat" ? `<input type="text" list="trpg-ca-feats" data-ca-feat="${i}" value="${esc(r.name ?? r.feat)}" placeholder="Nome do talento" aria-label="Talento">` : `<input type="${k === "text" ? "text" : "number"}" data-p="requires.${i}.${k}" value="${esc(r[k])}" aria-label="Valor">`}${del(`requires.${i}`)}</div>`; }).join("") + more("requires", "Pré-requisito");

const FORMS = {
	feats: (x) => `<div class="trpg-ca-row">${field(x, "type", "Tipo", { list: FEAT_TYPES })}<label class="trpg-ca-c"><input type="checkbox" data-p="firstLevel"${x.firstLevel ? " checked" : ""}> Só no 1º nível</label></div>${field(x, "summary", "O que faz", { type: "area", wide: true })}${block("Pré-requisitos (só avisam)", requires(x))}${block("Entra sozinho na ficha", fxRows(x, "fx"))}`,
	races: (x) => `<div class="trpg-ca-row">${field(x, "size", "Tamanho", { list: SIZES })}${field(x, "speed", "Deslocamento (m)", { type: "number", min: 0 })}</div>${block("Atributos", `<div class="trpg-ca-abs">${Object.entries(ABILITY_NAMES).map(([k, l]) => `<label><span>${l.slice(0, 3)}</span><input type="number" data-p="abilities.${k}" value="${esc(x.abilities?.[k] ?? 0)}"></label>`).join("")}</div>`)}${block("Traços", power(x, "traits") + more("traits", "Traço"))}`,
	classes: (x) => `<div class="trpg-ca-row">${field(x, "hp.0", "PV no 1º nível", { type: "number", min: 1 })}${field(x, "hp.1", "PV por nível", { type: "number", min: 1 })}${field(x, "bab", "Ataque", { list: BABS })}${field(x, "skills.count", "Perícias", { type: "number", min: 0 })}</div>${block("Perícias de classe", `<div class="trpg-ca-sk">${Object.entries(SKILL_NAMES).filter(([k]) => !/^(con|ofi)[A-Z]/.test(k)).map(([k, l]) => `<label><input type="checkbox" data-ca-skill="${k}"${x.skills?.list?.includes(k) ? " checked" : ""}> ${l}</label>`).join("")}</div>`)}${block("Habilidades de classe", power(x, "features", { levels: 20 }) + more("features", "Habilidade"))}`,
	prestige: (x) => `<div class="trpg-ca-row">${field(x, "max", "Níveis", { type: "number", min: 1 })}${field(x, "hp.0", "PV por nível", { type: "number", min: 1 })}${field(x, "bab", "Ataque", { list: BABS })}<label class="trpg-ca-f"><span>Soma na magia</span><select data-ca-magic>${opt({ "": "Não soma", arcana: "Arcana", divina: "Divina", qualquer: "Qualquer uma" }, x.advances?.magic ?? "")}</select></label></div>${block("Pré-requisitos", requires(x))}${block("Habilidades", power(x, "features", { levels: 10 }) + more("features", "Habilidade"))}`,
	items: (x) => `<div class="trpg-ca-row">${field(x, "kind", "Tipo", { list: { acessorio: "Acessório mágico", artefato: "Artefato" } })}${field(x, "price", "Preço (TO)", { type: "number", min: 0 })}</div>${field(x, "summary", "O que faz", { type: "area", wide: true })}${block("Bônus enquanto em uso", fxRows(x, "fx"))}<p class="trpg-ca-tip">Armas e armaduras: use a Forja, que já calcula preço, material e poderes.</p>`,
	creatures: (x, ctx) => `<div class="trpg-ca-row">${field(x, "crLabel", "ND")}${field(x, "type", "Tipo", { list: CREATURE })}${field(x, "level", "Nível", { type: "number", min: 1 })}${field(x, "size", "Tamanho", { list: SIZES })}${field(x, "align", "Tendência")}${field(x, "treasure", "Tesouro", { list: TREASURE })}</div>
		<div class="trpg-ca-row is-nums">${field(x, "ac", "CA", { type: "number" })}${field(x, "hp", "PV", { type: "number" })}${field(x, "saves.fortitude", "Fort", { type: "number" })}${field(x, "saves.reflex", "Ref", { type: "number" })}${field(x, "saves.will", "Von", { type: "number" })}${field(x, "init", "Inic.", { type: "number" })}${field(x, "perception", "Perc.", { type: "number" })}</div>
		<div class="trpg-ca-row is-nums">${["for", "des", "con", "int", "sab", "car"].map((k) => field(x, `abilities.${k}`, k[0].toUpperCase() + k.slice(1), { type: "number" })).join("")}</div>
		<div class="trpg-ca-row is-nums">${field(x, "speed.walk", "Anda (m)", { type: "number" })}${field(x, "speed.fly", "Voa (m)", { type: "number" })}${field(x, "speed.swim", "Nada (m)", { type: "number" })}${field(x, "rd", "RD", { hint: "Ex.: 5/mágica" })}${field(x, "immune", "Imune a", { hint: "Ex.: fogo, medo" })}${field(x, "weak", "Vulnerável a")}</div>${field(x, "senses", "Sentidos", { wide: true, hint: "Ex.: faro, visão no escuro" })}
		${block("Perícias", Object.entries(x.skills ?? {}).map(([k, v]) => `<div class="trpg-ca-rq"><select data-ca-csk="${k}" aria-label="Perícia">${opt(SKILL_NAMES, k)}</select><input type="number" data-p="skills.${k}" value="${esc(v)}" aria-label="Bônus"><button type="button" class="is-icon" data-ca-cskdel="${k}" title="Tirar" aria-label="Tirar">${icon("fa-trash")}</button></div>`).join("") + `<button type="button" data-ca-cskadd>${icon("fa-plus")} Perícia</button>`)}
		${block("Ataques", (x.attacks ?? []).map((_a, i) => `<div class="trpg-ca-at">${field(x, `attacks.${i}.name`, "Nome")}${field(x, `attacks.${i}.bonus`, "Ataque", { type: "number" })}${field(x, `attacks.${i}.dice`, "Dado", { hint: "Ex.: 2d6" })}${field(x, `attacks.${i}.flat`, "Dano +", { type: "number" })}${_a.weapon ? `<span class="trpg-ca-f"><span>Tipo</span><em>da arma</em></span>` : field(x, `attacks.${i}.type`, "Tipo", { list: DAMAGE })}${del(`attacks.${i}`)}
			<div class="trpg-ca-at2"><label class="trpg-ca-c"><input type="checkbox" data-p="attacks.${i}.ranged"${_a.ranged ? " checked" : ""}> À distância</label><label class="trpg-ca-c">Crítico <input type="number" min="2" max="20" data-p="attacks.${i}.threshold" value="${esc(_a.threshold ?? 20)}" aria-label="Crítico a partir de"> ×<input type="number" min="2" max="6" data-p="attacks.${i}.mult" value="${esc(_a.mult ?? 2)}" aria-label="Multiplicador do crítico"></label><select data-ca-poison="${i}" aria-label="Veneno">${opt({ "": "Sem veneno", ...(_a.hazard ? { atual: _a.hazard.name } : {}), ...Object.fromEntries((ctx.poisons ?? []).filter((p) => p.name !== _a.hazard?.name).map((p) => [p.id, p.name])) }, _a.hazard ? "atual" : "")}</select></div></div>`).join("") + more("attacks", "Ataque"))}
		${block("Habilidades", (x.specials ?? []).map((_s, i) => `<div class="trpg-ca-pw"><div class="trpg-ca-row">${field(x, `specials.${i}.name`, "Nome")}${del(`specials.${i}`)}</div>${field(x, `specials.${i}.text`, "O que faz", { type: "area", wide: true })}
			<div class="trpg-ca-row is-nums"><label class="trpg-ca-f"><span>Dano</span><input type="text" data-ca-sp="${i}.dano" value="${esc(_s.damage?.[0]?.[0] ?? "")}" placeholder="2d6+3"></label><label class="trpg-ca-f"><span>Tipo</span><select data-ca-sp="${i}.tipo">${opt({ "": "Sem tipo", ...DAMAGE }, _s.damage?.[0]?.[1] ?? "")}</select></label><label class="trpg-ca-f"><span>Teste</span><select data-ca-sp="${i}.teste">${opt(SAVES, _s.save?.ability ?? "")}</select></label><label class="trpg-ca-f"><span>CD</span><input type="number" data-ca-sp="${i}.cd" value="${esc(_s.save?.dc ?? "")}"></label><label class="trpg-ca-f"><span>Área</span><select data-ca-sp="${i}.area">${opt(AREAS, _s.area?.type ?? "")}</select></label><label class="trpg-ca-f"><span>Metros</span><input type="number" min="0" data-ca-sp="${i}.metros" value="${esc(_s.area?.value ?? "")}"></label></div>
			<div class="trpg-ca-row">${field(x, `specials.${i}.recharge`, "Uso", { list: RECHARGE })}<label class="trpg-ca-f"><span>Se passar no teste</span><select data-p="specials.${i}.onSave">${opt({ "": "Conforme o texto", half: "Metade do dano", negates: "Nada acontece" }, _s.onSave ?? "")}</select></label></div></div>`).join("") + more("specials", "Habilidade"))}`,
};
const NEW = { fx: () => ({ target: "", value: "" }), requires: () => ({ ability: "str", min: 13 }), traits: (n) => ({ id: `traco-${n}`, name: "", summary: "", fx: [] }), features: (n) => ({ id: `habilidade-${n}`, name: "", summary: "", at: 1, fx: [] }), attacks: () => ({ name: "", bonus: 0, dice: "1d6", flat: 0, type: "bludgeoning" }), specials: () => ({ name: "", text: "" }) };

export const newState = () => ({ kind: "feats", id: "", q: "", dirty: false, draft: null });
/** ctx(): { house, sources(kind): [{id,name}] , used(kind,id): [nomes] } · on: { save(house, entry, kind), remove(kind, entry), exportAll(entry?), importFile() } */
export function bindHouse(root, s, ctx, on) {
	const $ = (q) => root.querySelector(q);
	const entry = () => s.draft;
	const open = (id) => { const x = readHouse(ctx().house)[s.kind].find((y) => y.id === id); s.id = x?.id ?? ""; s.draft = x ?? null; s.dirty = false; };
	const list = () => { const l = readHouse(ctx().house)[s.kind].filter((x) => plain(x.name).includes(plain(s.q))).sort((a, b) => a.name.localeCompare(b.name)); return l.map((x) => `<li><button type="button" data-ca-pick="${esc(x.id)}"${x.id === s.id ? ' aria-current="true"' : ""}><span>${esc(x.name)}</span><small>${s.kind === "creatures" ? `ND ${esc(x.crLabel)}` : x.open ? "liberado" : "só o mestre"}</small></button></li>`).join("") || `<li class="trpg-hz-none">${s.q ? "Nada com esse nome." : `Nenhum${s.kind === "feats" || s.kind === "items" ? "" : "a"} ${KINDS[s.kind].one.toLowerCase()} da casa ainda.`}</li>`; };
	const status = () => { const x = entry(); if (!x) return ""; const bad = problemsOf(s.kind, x); return bad.length ? `<p class="is-bad">${esc(bad.join(" "))}</p>` : `<p>${s.dirty ? "Mudanças ainda não salvas." : s.kind === "creatures" ? "Já está no Bestiário." : x.open ? "Os jogadores já podem escolher." : "Só você vê. Libere quando estiver pronto."}</p>`; };
	const foot = () => { const x = entry(); const bad = x && problemsOf(s.kind, x).length; const f = $("[data-ca-foot]"); if (!f) return; f.innerHTML = `${status()}<div class="trpg-en-acts"><button type="button" data-ca-del title="Shift apaga sem perguntar">${icon("fa-trash")} Apagar</button><button type="button" data-ca-dup>${icon("fa-clone")} Duplicar</button><button type="button" data-ca-one title="Arquivo só com isto">${icon("fa-file-export")} Exportar</button><button type="button" class="is-main" data-ca-save${bad || !s.dirty ? " disabled" : ""}>${icon("fa-check")} Salvar</button></div>`; };
	const form = () => {
		const x = entry();
		$("[data-ca-form]").innerHTML = x ? `<div class="trpg-bt-scroll"><div class="trpg-ca-row">${field(x, "name", `Nome d${s.kind === "feats" || s.kind === "items" ? "o" : "a"} ${KINDS[s.kind].one.toLowerCase()}`)}${s.kind === "creatures" ? "" : `<label class="trpg-ca-c"><input type="checkbox" data-p="open"${x.open ? " checked" : ""}> Liberado para os jogadores</label>`}</div>${FORMS[s.kind](x, ctx())}</div><footer class="trpg-en-foot" data-ca-foot></footer>`
			: `<div class="trpg-bt-scroll"><h3>${KINDS[s.kind].many} da casa</h3><p class="trpg-hz-text">Crie do zero ou comece copiando um que já existe e mude o que quiser. O que você liberar aparece para os jogadores na criação, ao subir de nível, na loja e no Bestiário, igual ao que veio dos livros.</p></div>`;
		foot();
	};
	const side = () => { $(".trpg-hz-list").innerHTML = list(); };
	const draw = () => {
		root.innerHTML = `<nav class="trpg-hz-tabs" role="tablist" aria-label="O que criar">${Object.entries(KINDS).map(([k, v]) => `<button type="button" role="tab" data-ca-kind="${k}" aria-selected="${k === s.kind}">${icon(v.icon)} ${v.many}</button>`).join("")}</nav>
			<div class="trpg-hz-body"><div class="trpg-hz-side"><input type="search" data-ca-q value="${esc(s.q)}" placeholder="Buscar" aria-label="Buscar"><div class="trpg-ca-new"><button type="button" data-ca-new>${icon("fa-plus")} Do zero</button><select data-ca-copy aria-label="Copiar de um livro"><option value="">Copiar de um livro…</option>${ctx().sources(s.kind).map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select></div>
			<ul class="trpg-hz-list"></ul><div class="trpg-ca-io"><button type="button" data-ca-import>${icon("fa-file-import")} Importar</button><button type="button" data-ca-export>${icon("fa-file-export")} Exportar tudo o que é da casa</button></div></div><section class="trpg-hz-panel" data-ca-form></section></div><datalist id="trpg-ca-feats">${ctx().sources("feats").map((x) => `<option value="${esc(x.name)}"></option>`).join("")}</datalist>`;
		side(); form();
	};
	const touch = () => { s.dirty = true; foot(); };
	const leave = async () => !s.dirty || (await on.leave?.(entry())) !== false;
	const store = async (x) => { const h = readHouse(ctx().house); const at = h[s.kind].findIndex((y) => y.id === x.id); if (at >= 0) h[s.kind][at] = x; else h[s.kind].push(x); await on.save(h, x, s.kind); };
	root.addEventListener("click", async (ev) => {
		const b = ev.target.closest("button");
		if (!b) return;
		const d = b.dataset;
		if (d.caKind) { if (!(await leave())) return; s.kind = d.caKind; s.q = ""; open(""); draw(); $(`[data-ca-kind="${s.kind}"]`).focus(); }
		else if (d.caPick) { if (d.caPick === s.id || !(await leave())) return; open(d.caPick); side(); form(); $(`[data-ca-pick="${s.id}"]`)?.focus(); }
		else if ("caNew" in d) { if (!(await leave())) return; s.draft = create(readHouse(ctx().house), s.kind, `Nov${s.kind === "feats" || s.kind === "items" ? "o" : "a"} ${KINDS[s.kind].one.toLowerCase()}`); s.id = s.draft.id; s.dirty = true; side(); form(); $('[data-p="name"]').select(); }
		else if (d.caMore) { const l = get(s.draft, d.caMore) ?? []; set(s.draft, d.caMore, [...l, NEW[d.caMore.split(".").at(-1)](1 + Math.max(0, ...l.map((f) => Number(String(f.id).split("-").at(-1)) || 0)))]); touch(); form(); $(`[data-p^="${d.caMore}.${l.length}."]`)?.focus(); }
		else if (d.caLess) { const k = d.caLess.split("."); const i = Number(k.pop()); get(s.draft, k.join(".")).splice(i, 1); touch(); form(); }
		else if ("caCskadd" in d) { const k = Object.keys(SKILL_NAMES).find((y) => !y.includes("*") && !(y in (s.draft.skills ??= {}))); if (k) s.draft.skills[k] = 0; touch(); form(); $(`[data-ca-csk="${k}"]`)?.focus(); }
		else if (d.caCskdel) { delete s.draft.skills[d.caCskdel]; touch(); form(); }
		else if ("caSave" in d) { b.disabled = true; await store(s.draft); s.dirty = false; side(); foot(); }
		else if ("caDup" in d) { s.draft = copyOf(readHouse(ctx().house), s.kind, s.draft); s.id = s.draft.id; s.dirty = true; side(); form(); }
		else if ("caDel" in d) { const h = readHouse(ctx().house); if (!h[s.kind].some((x) => x.id === s.id)) { open(""); side(); form(); return; } if (await on.remove(s.kind, s.draft, ctx().used(s.kind, s.id), ev.shiftKey)) { open(""); side(); form(); } }
		else if ("caOne" in d) on.exportAll({ kind: s.kind, entry: s.draft });
		else if ("caExport" in d) on.exportAll(null);
		else if ("caImport" in d) { if (await on.importFile()) { open(""); draw(); } }
	});
	root.addEventListener("input", (ev) => {
		const t = ev.target; const d = t.dataset;
		if ("caQ" in d) { s.q = t.value; side(); return; }
		if (s.draft && d.caSp) {
			const [i, k] = d.caSp.split("."); const sp = s.draft.specials[Number(i)]; const v = t.value.trim();
			const part = (n) => root.querySelector(`[data-ca-sp="${i}.${n}"]`).value.trim();
			if (k === "dano" || k === "tipo") { if (part("dano")) sp.damage = [[part("dano"), part("tipo")], ...(sp.damage ?? []).slice(1)]; else delete sp.damage; }
			if (k === "teste" || k === "cd") { if (part("teste")) sp.save = { ability: part("teste"), dc: Number(part("cd")) || 10 }; else delete sp.save; }
			if (k === "area" || k === "metros") { if (part("area") && Number(part("metros")) > 0) sp.area = { type: part("area"), value: Number(part("metros")) }; else delete sp.area; }
			if (v && !sp.act) sp.act = "action";
			touch(); return;
		}
		if (!s.draft || !d.p) return;
		const p = d.p;
		const v = t.type === "checkbox" ? t.checked : t.type === "number" || /\.value$/.test(p) ? number(t.value) : /\.at$/.test(p) ? (() => { const l = t.value.split(/[,;\s]+/).filter(Boolean).map(Number); return l.length > 1 ? l : l[0] ?? 0; })() : t.value;
		set(s.draft, p, v);
		if (/\.(recharge|onSave)$/.test(p) && !v) { const k = p.split("."); const last = k.pop(); delete get(s.draft, k.join("."))[last]; }
		if (/\.when$/.test(p) && !v) delete get(s.draft, p.replace(/\.when$/, "")).when;
		if (s.kind === "prestige" && p === "hp.0") s.draft.hp = [v, v];
		if (p === "crLabel") { const m = String(v).split("/").map(Number); s.draft.cr = m.length === 2 && m[1] ? Math.round((m[0] / m[1]) * 1000) / 1000 : Number(String(v).replace(",", ".")) || 0; }
		touch();
	});
	root.addEventListener("change", async (ev) => {
		const t = ev.target; const d = t.dataset;
		if ("caCopy" in d && t.value) { if (await leave()) { const src = ctx().source(s.kind, t.value); if (src) { s.draft = copyOf(readHouse(ctx().house), s.kind, src); s.id = s.draft.id; s.dirty = true; } } t.value = ""; side(); form(); $('[data-p="name"]')?.select(); }
		else if (d.caReq !== undefined) { s.draft.requires[Number(d.caReq)] = { ability: { ability: "str", min: 13 }, bab: { bab: 1 }, level: { level: 3 }, skill: { skill: "prc" }, feat: { feat: "", name: "" }, text: { text: "" } }[t.value]; touch(); form(); }
		else if (d.caFeat !== undefined) { const f = ctx().sources("feats").find((x) => plain(x.name) === plain(t.value)); s.draft.requires[Number(d.caFeat)] = f ? { feat: f.id, name: f.name } : { text: t.value }; touch(); form(); }
		else if (d.caSkill) { const l = new Set(s.draft.skills.list); t.checked ? l.add(d.caSkill) : l.delete(d.caSkill); s.draft.skills.list = [...l]; touch(); }
		else if (d.caPoison !== undefined) { const a = s.draft.attacks[Number(d.caPoison)]; const p = (ctx().poisons ?? []).find((y) => y.id === t.value); if (p) a.hazard = { kind: "veneno", name: p.name, save: "fortitude", dc: p.dc, fail: structuredClone(p.fail) }; else if (!t.value) delete a.hazard; touch(); }
		else if (d.caCsk) { const sk = s.draft.skills; if (!(t.value in sk)) s.draft.skills = Object.fromEntries(Object.entries(sk).map(([k, v]) => [k === d.caCsk ? t.value : k, v])); touch(); form(); }
		else if ("caMagic" in d) { if (t.value) s.draft.advances = { magic: t.value }; else delete s.draft.advances; touch(); }
	});
	if (s.id && !s.draft) open(s.id);
	draw();
	return { refresh: () => { if (!s.dirty) { open(s.id); draw(); } } };
}
