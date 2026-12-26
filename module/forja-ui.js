/**
 * Forja — interface (só DOM, sem Foundry). A janela real (apps/forge.js) e o preview usam estas funções.
 */
import { ARTIFICE_LEVELS, ENERGY, needsEnergy, aprimBlock, armorCategoryKey, materialBlock, powerBlock, forgeHistoryEntry, forgeItem, forgeItemData } from "./forja.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmtTO = (n) => `${Number(n || 0).toLocaleString("pt-BR")} TO`;
const CAT_LABEL = { simples: "Armas simples", marcial: "Armas marciais", exotica: "Armas exóticas", ninja: "Armas ninja", tecnologica: "Armas tecnológicas", monstruosa: "Armas monstruosas" };
const ARMOR_LABEL = { "armadura:1": "Armaduras leves", "armadura:2": "Armaduras médias", "armadura:3": "Armaduras pesadas" };

/** HTML do cartão de resultado. */
export function renderForgeResult(r) {
	if (!r?.base) return `<p class="trpg-empty-hint">Escolha o item base para ver o preço.</p>`;
	const s = r.stats;
	const statRows = r.kind === "arma"
		? [["Ataque", s.ataque ? `${s.ataque > 0 ? "+" : ""}${s.ataque}` : "—"], ["Dano", s.dano], ["Crítico", s.critico], ["Alcance", s.distancia ? `${s.distancia} m` : "—"]]
		: [["CA", `+${s.ca}`], ["RD", s.rd || "—"], ["Penalidade", s.penalidade || "0"], ["Des. máx.", s.destrezaMaxima ?? "—"]];
	const c = r.craft;
	const artOpts = `<option value="">Nenhum</option>` + Object.entries(ARTIFICE_LEVELS)
		.map(([k, v]) => `<option value="${k}" ${c.artifice === k ? "selected" : ""}>${esc(v.label)}</option>`).join("");
	return `
		<div class="trpg-forge-price"><span>Preço</span><strong>${fmtTO(r.price)}</strong>${r.magic ? `<em>bônus total +${r.bonusTotal}</em>` : ""}</div>
		<ul class="trpg-forge-parts">${r.priceParts.map((p) => `<li><span>${esc(p.label)}</span><span>${fmtTO(p.valor)}</span></li>`).join("")}</ul>
		<dl class="trpg-forge-stats">${statRows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
		<div class="trpg-forge-craft">
			<h4>Fabricar você mesmo ${c.tipo === "magico" ? "(item mágico)" : "(Ofício)"}</h4>
			<label class="trpg-forge-artifice" title="Níveis da classe Artífice: barateiam e aceleram a fabricação (regra da calculadora)">
				<span>Níveis de Artífice</span>
				<select data-forge-artifice>${artOpts}</select>
			</label>
			<dl>
				<div><dt>Materiais</dt><dd>${fmtTO(c.materiais)}</dd></div>
				<div><dt>${c.tipo === "magico" ? "Custo em XP" : "CD"}</dt><dd>${c.tipo === "magico" ? (c.xp ? `${c.xp} XP` : "Nenhum") : c.cd || "Sem teste"}</dd></div>
				<div><dt>Tempo</dt><dd>${esc(c.tempo.texto)}</dd></div>
			</dl>
		</div>
		${r.errors.map((e) => `<p class="trpg-forge-msg error"><i class="fas fa-triangle-exclamation"></i> ${esc(e)}</p>`).join("")}
		${r.notes.map((n) => `<p class="trpg-forge-msg"><i class="fas fa-circle-info"></i> ${esc(n)}</p>`).join("")}`;
}

/** HTML da lista do histórico. */
export function renderForgeHistory(list) {
	if (!list.length) return `<li class="trpg-empty-hint">Nada planejado ainda. Monte um item e clique em “Salvar no histórico”.</li>`;
	return list.map((h) => `
		<li class="trpg-forge-hist-row" data-forge-id="${esc(h.id)}">
			<i class="fas ${h.kind === "arma" ? "fa-khanda" : "fa-shield-halved"}" aria-hidden="true"></i>
			<span class="trpg-forge-hist-main">
				<span class="trpg-forge-hist-name" title="${esc(h.nome)}">${esc(h.nome)}</span>
				<span class="trpg-forge-hist-price">${fmtTO(h.preco)}</span>
			</span>
			<button type="button" class="trpg-forge-status ${h.status === "forjado" ? "done" : ""}" data-forge-status title="Alternar planejando / forjado">${h.status === "forjado" ? "Forjado" : "Planejando"}</button>
			<button type="button" class="trpg-forge-row-btn" data-forge-load title="Abrir no formulário" aria-label="Abrir no formulário"><i class="fas fa-pen"></i></button>
			<button type="button" class="trpg-forge-row-btn" data-forge-delete title="Apagar do histórico (Shift: sem confirmar)" aria-label="Apagar do histórico"><i class="fas fa-trash"></i></button>
		</li>`).join("");
}

/**
 * Liga o formulário da Forja. Os callbacks devolvem o histórico atualizado.
 * @param {HTMLElement} root
 * @param {{data:object, history:object[], artifice?:string, onArtifice?:Function, onSave?:Function, onCreate?:Function, onDelete?:Function, onStatus?:Function}} o
 */
export function bindForgeUI(root, o) {
	const $ = (sel) => root.querySelector(sel);
	const state = { kind: "arma", baseId: "", materialId: "", bonus: 0, aprimoramentos: [], poderes: [], energia: "", nome: "", artifice: o.artifice ?? "" };
	let history = o.history ?? [];
	let current = null;
	const T = () => (state.kind === "arma" ? o.data.armas : o.data.armaduras);

	const fillBase = () => {
		const groups = new Map();
		for (const b of T().base) {
			const g = state.kind === "arma" ? CAT_LABEL[b.categoria] ?? b.categoria : b.tipo === "escudo" ? "Escudos" : ARMOR_LABEL[`${b.tipo}:${b.categoria}`] ?? b.tipo;
			if (!groups.has(g)) groups.set(g, []);
			groups.get(g).push(b);
		}
		$("[data-forge-base]").innerHTML = `<option value="">— escolha —</option>` + [...groups].map(([g, items]) =>
			`<optgroup label="${esc(g)}">${items.map((b) => `<option value="${esc(b.id)}">${esc(b.nome)} (${fmtTO(b.preco)})</option>`).join("")}</optgroup>`).join("");
		$("[data-forge-base]").value = state.baseId;
	};
	const fillOptions = () => {
		const base = T().base.find((b) => b.id === state.baseId);
		const catKey = base && state.kind === "armadura" ? armorCategoryKey(base) : null;
		// Materiais que não existem nesta categoria somem; os bloqueados por outra trava aparecem desabilitados com o motivo
		const mats = T().materiais.filter((m) => !m.porCategoria || !catKey || m.porCategoria[catKey]);
		const matSel = $("[data-forge-material]");
		const fixo = !!base?.materialPadrao;
		matSel.innerHTML = `<option value="">${fixo ? "Material próprio do item" : "Padrão"}</option>` + (fixo ? "" : mats.map((m) => {
			const v = m.porCategoria ? m.porCategoria[catKey] : m;
			const why = base ? materialBlock(base, m, catKey) : "";
			const n = base?.monstroNivel || 1;
			const desc = String(v?.descricao || m.descricao || "").replace(/\{5n\}/g, String(5 * n)).replace(/\{n\}/g, String(n));
			return `<option value="${esc(m.id)}" title="${esc(why || desc)}" ${why ? "disabled" : ""}>${esc(m.nome)}${m.monstro ? " (monstro)" : ""} — ${v ? fmtTO(v.preco) : "varia"}</option>`;
		}).join(""));
		matSel.disabled = fixo;
		matSel.title = fixo ? `${base.nome} tem material próprio: não aceita material especial.` : "";
		if (fixo || !mats.some((m) => m.id === state.materialId && !(base && materialBlock(base, m, catKey)))) state.materialId = "";
		matSel.value = state.materialId;
		const isShield = base?.tipo === "escudo";
		const aprims = T().aprimoramentos.filter((a) => state.kind === "arma" || (isShield ? a.paraEscudo !== false : a.paraArmadura !== false));
		const kind = state.kind;
		state.aprimoramentos = state.aprimoramentos.filter((id) => {
			const a = aprims.find((x) => x.id === id);
			return a && !(base && aprimBlock(base, a, kind));
		});
		$("[data-forge-aprims]").innerHTML = aprims.map((a) => {
			const builtIn = a.id === "obraPrima" && base?.obraPrima;
			const why = builtIn ? `${base.nome} já é obra-prima (o custo entra no preço).` : base ? aprimBlock(base, a, kind) : "";
			const checked = builtIn ? !state.aprimoramentos.includes("magistral") : state.aprimoramentos.includes(a.id);
			return `
			<label class="trpg-forge-check${why ? " is-blocked" : ""}" title="${esc(why || a.descricao)}"><input type="checkbox" value="${esc(a.id)}" ${checked ? "checked" : ""} ${why ? "disabled" : ""}/>
			<span>${esc(a.nome)}</span><small>${fmtTO(a.preco)}</small></label>`;
		}).join("");
		// Poderes que não servem nesta arma somem da lista E do estado (trocar a base não deixa poder escondido marcado)
		state.poderes = state.poderes.filter((id) => {
			const p = T().poderes.find((x) => x.id === id);
			return p && !powerBlock(base, p, kind);
		});
		const byBonus = new Map();
		for (const p of T().poderes) {
			if (powerBlock(base, p, kind)) continue;
			if (!byBonus.has(p.bonus)) byBonus.set(p.bonus, []);
			byBonus.get(p.bonus).push(p);
		}
		$("[data-forge-poderes]").innerHTML = (needsEnergy(state) ? `<label class="trpg-forge-field"><span>Resistência a energia contra</span><select data-forge-energia><option value="">— escolha —</option>${Object.entries(ENERGY).map(([k, l]) => `<option value="${k}"${state.energia === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>` : "") + [...byBonus].sort((a, b) => a[0] - b[0]).map(([b, ps]) => `
			<fieldset><legend>+${b}</legend>${ps.map((p) => `
				<label class="trpg-forge-check" title="${esc(p.descricao)}"><input type="checkbox" value="${esc(p.id)}" ${state.poderes.includes(p.id) ? "checked" : ""}/><span>${esc(p.nome)}</span></label>`).join("")}
			</fieldset>`).join("");
	};
	const recalc = () => {
		current = state.baseId ? forgeItem(o.data, state) : null;
		if (current) current.sel = { ...state };
		$("[data-forge-result]").innerHTML = renderForgeResult(current);
		$("[data-forge-name]").placeholder = current?.nome ?? "Nome do item";
		for (const b of root.querySelectorAll("[data-forge-save], [data-forge-create]")) b.disabled = !current?.ok;
	};
	const drawHistory = () => { $("[data-forge-history]").innerHTML = renderForgeHistory(history); };
	const load = (sel = {}) => {
		Object.assign(state, { kind: state.kind, artifice: state.artifice, baseId: "", aprimoramentos: [], poderes: [], energia: "", materialId: "", bonus: 0, nome: "" }, sel);
		// Entradas antigas do histórico podem vir com formato diferente: normaliza antes de usar
		state.kind = state.kind === "armadura" ? "armadura" : "arma";
		state.aprimoramentos = Array.isArray(state.aprimoramentos) ? state.aprimoramentos.map(String) : [];
		state.poderes = Array.isArray(state.poderes) ? state.poderes.map(String) : [];
		state.bonus = Math.max(0, Math.min(5, Number(state.bonus) || 0));
		state.nome = String(state.nome ?? "");
		if (!T().base.some((b) => b.id === state.baseId)) state.baseId = "";
		for (const b of root.querySelectorAll("[data-forge-kind]")) {
			b.classList.toggle("active", b.dataset.forgeKind === state.kind);
			b.setAttribute("aria-pressed", String(b.dataset.forgeKind === state.kind));
		}
		$("[data-forge-bonus]").value = String(state.bonus);
		$("[data-forge-name]").value = state.nome;
		fillBase();
		fillOptions();
		recalc();
	};

	for (const b of root.querySelectorAll("[data-forge-kind]")) b.addEventListener("click", () => load({ kind: b.dataset.forgeKind }));
	$("[data-forge-base]").addEventListener("change", (e) => { state.baseId = e.target.value; fillOptions(); recalc(); });
	$("[data-forge-material]").addEventListener("change", (e) => { state.materialId = e.target.value; recalc(); });
	$("[data-forge-bonus]").addEventListener("change", (e) => { state.bonus = Number(e.target.value); recalc(); });
	$("[data-forge-name]").addEventListener("input", (e) => { state.nome = e.target.value; recalc(); });
	$("[data-forge-aprims]").addEventListener("change", (e) => {
		// Pares que não acumulam: marcar um desmarca o outro (Precisa × Maciça; Magistral substitui a Obra-prima)
		if (e.target.checked) {
			for (const grupo of [...(T().exclusivos ?? []), ["obraPrima", "magistral"]]) {
				if (!grupo.includes(e.target.value)) continue;
				for (const i of root.querySelectorAll("[data-forge-aprims] input:not(:disabled)")) if (i !== e.target && grupo.includes(i.value)) i.checked = false;
			}
		}
		state.aprimoramentos = [...root.querySelectorAll("[data-forge-aprims] input:checked:not(:disabled)")].map((i) => i.value);
		if (e.target.value === "magistral") fillOptions(); // atualiza a obra-prima embutida (katana)
		recalc();
	});
	// O seletor de Artífice fica dentro do cartão de resultado (redesenhado a cada cálculo): delegação.
	$("[data-forge-result]").addEventListener("change", (e) => {
		if (!e.target.matches("[data-forge-artifice]")) return;
		state.artifice = e.target.value;
		o.onArtifice?.(state.artifice);
		recalc();
		$("[data-forge-artifice]")?.focus(); // o cartão foi redesenhado: devolve o foco ao seletor
	});
	$("[data-forge-poderes]").addEventListener("change", (e) => {
		if (e.target.matches("[data-forge-energia]")) { state.energia = e.target.value; return recalc(); }
		const asked = needsEnergy(state);
		state.poderes = [...root.querySelectorAll("[data-forge-poderes] input:checked")].map((i) => i.value);
		if (asked !== needsEnergy(state)) { fillOptions(); $(`[data-forge-poderes] input[value="${e.target.value}"]`)?.focus(); }
		recalc();
	});
	// Salvar / Criar: botões travados enquanto gravam (clique duplo não cria dois itens)
	const busy = async (btn, fn) => {
		if (btn.dataset.busy) return;
		btn.dataset.busy = "1";
		btn.disabled = true;
		try { await fn(); } finally {
			delete btn.dataset.busy;
			btn.disabled = !current?.ok;
			drawHistory();
		}
	};
	$("[data-forge-save]").addEventListener("click", (e) => busy(e.currentTarget, async () => {
		if (current?.ok) history = (await o.onSave?.(forgeHistoryEntry(state, current))) ?? history;
	}));
	$("[data-forge-create]").addEventListener("click", (e) => busy(e.currentTarget, async () => {
		if (current?.ok) history = (await o.onCreate?.(forgeItemData(current), forgeHistoryEntry(state, current, "forjado"))) ?? history;
	}));
	$("[data-forge-history]").addEventListener("click", async (ev) => {
		const row = ev.target.closest("[data-forge-id]");
		const h = row && history.find((x) => x.id === row.dataset.forgeId);
		if (!h) return;
		if (ev.target.closest("[data-forge-load]")) load(h.sel);
		else if (ev.target.closest("[data-forge-status]")) history = (await o.onStatus?.(h, h.status === "forjado" ? "planejando" : "forjado")) ?? history;
		else if (ev.target.closest("[data-forge-delete]")) history = (await o.onDelete?.(h, ev)) ?? history;
		drawHistory();
	});
	load({});
	drawHistory();
	return { load, state, get result() { return current; } };
}
