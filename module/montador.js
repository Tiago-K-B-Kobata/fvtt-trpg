/**
 * Montador de Magias — lógica pura (sem Foundry), testada em trpg-preview/test/montador.test.mjs, e ligação da janela.
 * O formulário é um objeto plano (BLANK); buildSpell devolve os dados do Item no mesmo formato das magias do Acervo.
 */
import { acervoItemData } from "./acervo.js";

export const BLANK = {
	name: "", list: "arcana", level: 1, school: "", activation: "action", activationCost: 1,
	rangeUnits: "m", range: 9, areaType: "", area: "", areaWidth: "", targetText: "",
	durationUnits: "inst", duration: "", save: "", saveEffect: "", action: "",
	damage: [{ formula: "", type: "" }], altFormula: "", altLabel: "",
	dotFormula: "", dotType: "", dotTurns: "", dotWho: "alvo", dotOnFail: false, dotNote: "", dotAttr: "", critThreshold: "",
	activeTurns: "", activeAction: "", activeText: "", activeUses: "", otherFormula: "", note: "", text: "",
};

export const LABELS = {
	list: { arcana: "Arcana", divina: "Divina" },
	school: { abj: "abjuração", con: "convocação", div: "adivinhação", enc: "encantamento", ill: "ilusão", nec: "necromancia", trs: "transmutação", acid: "ácido", agua: "água", ar: "ar", elet: "eletricidade", esse: "essência", fogo: "fogo", frio: "frio", sonic: "sônico", terra: "terra", bem: "bem", mal: "mal", ordem: "ordem", caos: "caos", cura: "cura", escuro: "escuridão", luz: "luz", medo: "medo", tempo: "tempo" },
	activation: { action: "ação padrão", bonus: "ação de movimento", full: "ação completa", free: "ação livre", reaction: "reação", minute: "minutos", hour: "horas", special: "especial" },
	range: { self: "pessoal", touch: "toque", m: "metros", km: "quilômetros", spec: "especial" },
	area: { "": "sem área (alvo)", radius: "explosão (raio)", sphere: "esfera (raio)", cylinder: "cilindro (raio)", cone: "cone (comprimento)", line: "linha (comprimento)", square: "quadrado (lado)", cube: "cubo (lado)", wall: "muralha (comprimento)" },
	duration: { inst: "instantânea", round: "rodadas", minute: "minutos", hour: "horas", day: "dias", perm: "permanente", spec: "especial" },
	save: { "": "nenhum", fortitude: "Fortitude", reflex: "Reflexos", will: "Vontade" },
	saveEffect: { half: "reduz à metade", negates: "anula", full: "parcial (dano inteiro, evita outro efeito)" },
	action: { "": "não causa dano nem cura", save: "o alvo faz teste de resistência", rsak: "ataque de toque à distância (raio)", msak: "ataque de toque corpo a corpo", other: "acerta sozinha", heal: "cura ou PV temporários" },
	damageType: { "": "sem tipo", fire: "fogo", cold: "frio", lightning: "eletricidade", acid: "ácido", thunder: "sônico", force: "essência", necrotic: "energia negativa", radiant: "luz", slashing: "corte", piercing: "perfuração", bludgeoning: "esmagamento", healing: "cura", temphp: "PV temporários" },
	dotAttr: { "": "não (dano nos PV)", "Força": "Força", "Destreza": "Destreza", "Constituição": "Constituição", "Inteligência": "Inteligência", "Sabedoria": "Sabedoria", "Carisma": "Carisma" },
	dotWho: { alvo: "no início do turno do alvo", conjurador: "no início do turno de quem lançou", area: "em quem começa o turno dentro da área" },
};

export const FORMULA = /^\s*(\d+|\d*d\d+x?|@[\w.]+)(\s*[-+*]\s*(\d+|\d*d\d+x?|@[\w.]+))*\s*$/i;
const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return v === "" || v === null || v === undefined || !Number.isFinite(n) ? null : n; };
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const list = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : parts[0] ?? "");

/** Valor médio de "6d6+3"; null se tem variável ou não é fórmula. */
export function average(formula) {
	const f = String(formula ?? "").replace(/\s+/g, "");
	if (!f || !FORMULA.test(f) || f.includes("@")) return null;
	let sum = 0;
	for (const [, sign, n, faces, flat] of f.matchAll(/([+-]?)(?:(\d*)d(\d+)x?|(\d+))/gi)) {
		const v = faces ? ((Number(n) || 1) * (Number(faces) + 1)) / 2 : Number(flat);
		sum += sign === "-" ? -v : v;
	}
	return sum;
}

/** Dano médio das magias do livro por círculo (sem cura nem magias "Absolutas"): { 3: {min, median, max, count} }. */
export function damageReference(spells) {
	const by = {};
	for (const s of spells) {
		const e = s.effect;
		if (!e?.damage || e.action === "heal" || /absoluta/i.test(s.name)) continue;
		const avg = e.damage.reduce((t, [f]) => t + (average(f) ?? NaN), 0);
		if (Number.isFinite(avg)) (by[s.level] ??= []).push(avg);
	}
	return Object.fromEntries(Object.entries(by).map(([lvl, l]) => { l.sort((a, b) => a - b); return [lvl, { min: l[0], median: l[Math.floor(l.length / 2)], max: l.at(-1), count: l.length }]; }));
}

const damageRows = (f) => (f.damage ?? []).filter((d) => String(d.formula ?? "").trim());

/** O que impede de criar (errors) e o que só merece atenção (warnings). */
export function checkSpell(f, reference = {}) {
	const errors = [], warnings = [];
	if (!String(f.name ?? "").trim()) errors.push("Dê um nome à magia.");
	for (const [label, v] of [...damageRows(f).map((d) => ["Dano", d.formula]), ["Segundo dano", f.altFormula], ["Outra fórmula", f.otherFormula], ...String(f.dotFormula ?? "").split(";").map((x) => ["Por turno", x])]) {
		if (String(v ?? "").trim() && !FORMULA.test(v)) errors.push(`${label}: “${v}” não é uma fórmula (use 6d6, 4d8+7, 1d4x…).`);
	}
	const crit = num(f.critThreshold);
	if (crit !== null && !(Number.isInteger(crit) && crit >= 2 && crit <= 20)) errors.push("Margem de crítico: use um número de 2 a 20.");
	if (f.areaType && !(num(f.area) > 0)) errors.push("Diga o tamanho da área em metros.");
	if (f.action && !damageRows(f).length && !f.dotFormula) warnings.push("Sem dano na hora nem por turno: o cartão não terá botão de dano.");
	if (f.action === "save" && !f.save) warnings.push("O alvo faz teste, mas nenhum teste de resistência foi escolhido.");
	if (!f.action && damageRows(f).length) warnings.push("Há dano, mas falta dizer como acerta.");
	const avg = damageRows(f).reduce((t, d) => t + (average(d.formula) ?? 0), 0);
	const ref = reference[Number(f.level) || 0];
	if (avg && ref && f.action !== "heal") {
		if (avg > ref.max) warnings.push(`Dano médio ${avg}: acima de todas as magias de ${f.level}º círculo do livro (máximo ${ref.max}).`);
		else if (avg < ref.min) warnings.push(`Dano médio ${avg}: abaixo de todas as de ${f.level}º círculo do livro (mínimo ${ref.min}).`);
	}
	return { errors, warnings, average: avg, reference: ref ?? null };
}

/** Fórmula para ler: "2d8+@modconj" → "2d8 + modificador do atributo de conjuração". */
const spoken = (v) => String(v ?? "").replace(/\s*([+-]?)\s*@modconj\b/g, (_, s) => `${s ? ` ${s} ` : ""}modificador do atributo de conjuração`);

/** Cabeçalho e texto como no livro. */
function describe(f) {
	const L = LABELS;
	const school = L.school[f.school];
	const cost = Number(f.activationCost) || 1;
	const exec = ["minute", "hour"].includes(f.activation) ? `${cost} ${cost === 1 ? L.activation[f.activation].slice(0, -1) : L.activation[f.activation]}` : L.activation[f.activation] ?? "";
	const range = ["m", "km"].includes(f.rangeUnits) ? `${f.range}${f.rangeUnits}` : L.range[f.rangeUnits] ?? "";
	const a = num(f.area);
	const areaTxt = { radius: `explosão com ${a}m de raio`, sphere: `esfera com ${a}m de raio`, cylinder: `cilindro com ${a}m de raio`, cone: `cone de ${a}m`, line: `linha de ${a}m`, square: `quadrado com ${a}m de lado`, cube: `cubo com ${a}m de lado`, wall: `muralha com ${a}m de comprimento` }[f.areaType];
	const d = num(f.duration);
	const unit = L.duration[f.durationUnits] ?? "";
	const duration = ["inst", "perm", "spec"].includes(f.durationUnits) ? unit : `${d ?? ""} ${d === 1 ? unit.slice(0, -1) : unit}`.trim();
	const save = f.save ? `${L.save[f.save]} ${{ half: "reduz à metade", negates: "anula", full: "parcial" }[f.saveEffect] ?? ""}`.trim() : "nenhum";
	const fields = [["Tempo de Execução", exec], ["Alcance", range], areaTxt ? ["Área", areaTxt] : ["Alvo", f.targetText || "1 criatura"], ["Duração", duration], ["Teste de Resistência", save]];
	const type = (t) => (t ? ` de ${L.damageType[t]}` : "");
	const dmg = damageRows(f).map((x) => (x.type === "healing" ? `${spoken(x.formula)} pontos de vida` : x.type === "temphp" ? `${spoken(x.formula)} PV temporários` : `${spoken(x.formula)} pontos de dano${type(x.type)}`));
	const rules = [];
	if (dmg.length) rules.push(`${f.action === "heal" ? "Recupera" : "Causa"} ${list(dmg)}.`);
	if (f.altFormula) rules.push(`${f.altLabel || "Alternativa"}: ${spoken(f.altFormula)}.`);
	if (f.dotFormula) rules.push(`${["healing", "temphp"].includes(f.dotType) ? "Recupera" : "Causa"} ${spoken(f.dotFormula)}${f.dotAttr ? ` de ${f.dotAttr}` : type(f.dotType === "healing" ? "" : f.dotType)} ${L.dotWho[f.dotWho]}${f.dotTurns ? `, por ${f.dotTurns} turno${String(f.dotTurns) === "1" ? "" : "s"}` : ", até ser retirado"}.${f.dotOnFail ? " Só em quem falhou no teste." : ""}`);
	if (Number(f.activeTurns) > 0) rules.push(`Continua ativa por ${f.activeTurns} rodadas: ${f.activeAction || "ação padrão"} para ${f.activeText || "repetir o efeito"}.`);
	const body = String(f.text ?? "").split(/\n+/).map((t) => t.trim()).filter(Boolean);
	return [
		`<p class="trpg-spell-header"><strong>${L.list[f.list] ?? ""} ${Number(f.level) || 0}${school ? ` (${school})` : ""}</strong></p>`,
		`<p class="trpg-spell-fields">${fields.filter(([, v]) => v).map(([k, v]) => `<strong>${k}:</strong> ${esc(v)}`).join("<br>")}</p>`,
		...body.map((t) => `<p>${esc(t)}</p>`),
		...(rules.length ? [`<p>${esc(rules.join(" "))}</p>`] : []),
	].join("");
}

/** Dados do Item (type "spell") a partir do formulário. */
export function buildSpell(f, { img } = {}) {
	const area = num(f.area);
	const flags = { montada: true };
	if (f.saveEffect && f.save) flags.saveEffect = f.saveEffect;
	if (String(f.dotFormula ?? "").trim()) {
		flags.dot = { formula: f.dotFormula.trim(), type: f.dotType || "", turns: String(f.dotTurns ?? "").trim(), who: f.dotWho || "alvo" };
		if (f.dotOnFail) flags.dot.onFail = true;
		if (f.dotAttr) flags.dot.attr = f.dotAttr;
		if (f.dotNote) flags.dot.note = f.dotNote;
	}
	if (Number(f.activeTurns) > 0) {
		flags.active = { turns: Number(f.activeTurns), action: f.activeAction || "ação padrão", text: f.activeText || "repetir o efeito" };
		if (Number(f.activeUses) > 0) flags.active.uses = Number(f.activeUses);
	}
	if (f.altFormula && f.altLabel) flags.altLabel = f.altLabel;
	return {
		name: String(f.name ?? "").trim(),
		type: "spell",
		...(img ? { img } : {}),
		system: {
			level: Number(f.level) || 0,
			spellList: f.list,
			school: f.school || "",
			source: f.source || "Criada pelo mestre",
			actionType: f.action || "",
			damage: { parts: damageRows(f).map((d) => [d.formula.replace(/\s+/g, ""), d.type || ""]), versatile: String(f.altFormula ?? "").trim() },
			formula: String(f.otherFormula ?? "").trim(),
			chatFlavor: f.note || "",
			target: { value: f.areaType ? area : null, width: f.areaType ? num(f.areaWidth) ?? (f.areaType === "line" ? 1.5 : null) : null, units: f.areaType ? "m" : "", type: f.areaType || "" },
			activation: { type: f.activation || "", cost: num(f.activationCost) ?? 0, condition: "" },
			duration: { value: ["inst", "perm", "spec", ""].includes(f.durationUnits) ? null : num(f.duration), units: f.durationUnits || "" },
			range: { value: ["m", "km"].includes(f.rangeUnits) ? num(f.range) : null, long: null, units: f.rangeUnits || "" },
			save: { ability: f.save || "", dc: null, scaling: "spell" },
			...(num(f.critThreshold) ? { critical: { threshold: num(f.critThreshold), multiplier: 2 } } : {}),
			description: { value: describe(f), chat: "", unidentified: "" },
		},
		flags: { trpg: flags },
	};
}

/** Formulário preenchido com uma magia do livro, para adaptar. */
export function fromAcervo(s) {
	const d = acervoItemData(s);
	const y = d.system, t = d.flags.trpg;
	const plain = String(s.html ?? "").replace(/<p class="trpg-spell-(?:header|fields)">.*?<\/p>/g, "").replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
	return {
		...BLANK, name: s.name, list: y.spellList, level: y.level, school: y.school, activation: y.activation.type, activationCost: y.activation.cost,
		rangeUnits: y.range.units, range: y.range.value ?? "", areaType: y.target.type, area: y.target.value ?? "", areaWidth: y.target.width ?? "",
		targetText: String(s.target ?? "").replace(/^[^:]*:\s*/, ""), durationUnits: y.duration.units, duration: y.duration.value ?? "",
		save: y.save.ability, saveEffect: t.saveEffect ?? "", action: y.actionType,
		damage: y.damage.parts.length ? y.damage.parts.map(([formula, type]) => ({ formula, type })) : [{ formula: "", type: "" }],
		altFormula: y.damage.versatile, altLabel: t.altLabel ?? "",
		dotFormula: t.dot?.formula ?? "", dotType: t.dot?.type ?? "", dotTurns: t.dot?.turns ?? "", dotWho: t.dot?.who ?? "alvo", dotOnFail: !!t.dot?.onFail, dotNote: t.dot?.note ?? "", dotAttr: t.dot?.attr ?? "", critThreshold: y.critical?.threshold ?? "",
		activeTurns: t.active?.turns ?? "", activeAction: t.active?.action ?? "", activeText: t.active?.text ?? "", activeUses: t.active?.uses ?? "",
		otherFormula: y.formula, note: y.chatFlavor, text: plain, source: `Baseada em ${s.name}`,
	};
}

/* ---------- Janela (só DOM: a ficha real e o preview usam a mesma função) ---------- */

export function montadorContext() {
	return { L: LABELS, levels: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], blank: BLANK };
}

export function bindMontadorUI(root, { spells, onCreate, initial = null }) {
	const reference = damageReference(spells);
	const byName = new Map(spells.map((s) => [s.name.toLowerCase(), s]));
	const $ = (s) => root.querySelector(s);
	const rowsBox = $("[data-mm-rows]");
	const options = Object.entries(LABELS.damageType).map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
	const addRow = ({ formula = "", type = "" } = {}) => {
		const row = document.createElement("div");
		row.className = "trpg-mm-row";
		row.innerHTML = `<input type="text" data-mm-dmg placeholder="6d6" aria-label="Fórmula de dano" /><select data-mm-type aria-label="Tipo de dano">${options}</select><button type="button" data-mm-del title="Tirar esta parte" aria-label="Tirar esta parte do dano"><i class="fas fa-trash"></i></button>`;
		row.querySelector("[data-mm-dmg]").value = formula;
		row.querySelector("[data-mm-type]").value = type;
		row.querySelector("[data-mm-del]").addEventListener("click", () => { row.remove(); if (!rowsBox.children.length) addRow(); refresh(); });
		rowsBox.append(row);
	};
	const read = () => {
		const f = { ...BLANK, source: root.dataset.source || "" };
		for (const el of root.querySelectorAll("[data-mm]")) f[el.dataset.mm] = el.type === "checkbox" ? el.checked : el.value;
		f.damage = [...rowsBox.children].map((r) => ({ formula: r.querySelector("[data-mm-dmg]").value, type: r.querySelector("[data-mm-type]").value }));
		return f;
	};
	const write = (f) => {
		root.dataset.source = f.source ?? "";
		for (const el of root.querySelectorAll("[data-mm]")) { const v = f[el.dataset.mm]; if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? ""; }
		rowsBox.replaceChildren();
		for (const d of f.damage) addRow(d);
		// Seções opcionais abrem sozinhas quando têm conteúdo
		for (const det of root.querySelectorAll("details[data-mm-open]")) det.open = det.dataset.mmOpen.split(",").some((k) => f[k]);
		refresh();
	};
	const refresh = () => {
		const f = read();
		for (const el of root.querySelectorAll("[data-mm-if]")) { const [k, v] = el.dataset.mmIf.split("="); el.hidden = v === undefined ? !f[k] : !v.split("|").includes(String(f[k])); }
		const c = checkSpell(f, reference);
		const item = buildSpell(f);
		$("[data-mm-preview]").innerHTML = `<h3>${esc(item.name || "Sem nome")}</h3>${item.system.description.value}`;
		const ref = c.reference;
		$("[data-mm-ref]").textContent = `Custa ${item.system.level} PM · CD 10 + ${item.system.level} + atributo.${ref ? ` No livro, ${item.system.level}º círculo causa em média ${ref.median} (de ${ref.min} a ${ref.max}, em ${ref.count} magias)${c.average ? `; a sua, ${c.average}` : ""}, sem contar o ½ nível.` : ""}`;
		$("[data-mm-issues]").innerHTML = [...c.errors.map((t) => `<li class="is-error"><i class="fas fa-circle-xmark"></i> ${esc(t)}</li>`), ...c.warnings.map((t) => `<li><i class="fas fa-triangle-exclamation"></i> ${esc(t)}</li>`)].join("");
		$("[data-mm-create]").disabled = c.errors.length > 0;
	};
	$("[data-mm-base-list]").innerHTML = spells.map((s) => `<option value="${esc(s.name)}"></option>`).join("");
	$("[data-mm-base]").addEventListener("change", (ev) => { const s = byName.get(ev.target.value.trim().toLowerCase()); if (s) write(fromAcervo(s)); });
	$("[data-mm-add]").addEventListener("click", () => { addRow(); refresh(); });
	$("[data-mm-clear]").addEventListener("click", () => { $("[data-mm-base]").value = ""; write(BLANK); });
	root.addEventListener("input", refresh);
	root.addEventListener("change", refresh);
	$("[data-mm-create]").addEventListener("click", async (ev) => {
		const f = read();
		if (checkSpell(f, reference).errors.length) return;
		ev.currentTarget.disabled = true; // clique duplo não cria duas
		try { await onCreate(buildSpell(f)); } finally { refresh(); }
	});
	write(initial ?? BLANK);
	return { read, write };
}
