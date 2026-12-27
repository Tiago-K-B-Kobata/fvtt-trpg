/** Tela "Automações": tudo o que o sistema faz sozinho, com liga/desliga. Só HTML e DOM (a janela real e o preview usam). */
export const GROUPS = [
	["Combate", ["autoWeaponDamage", "criticalMode", "autoVersus", "autoPosition", "autoAuras", "moveColors", "trackActions", "castFlatFooted", "groupInitiative", "initiativeDexTiebreaker"]],
	["Ferimentos", ["autoBars", "enemyHp", "autoVitals", "bleeding", "dotAutoApply", "fastHealing", "fastHealingCap"]],
	["Regras do personagem", ["loadPenalty", "currencyWeight", "magicLimit", "actionPoints", "xpTable", "disableExperienceTracking"]],
	["Livros da mesa", ["bookTalentos", "bookPrestigio", "bookClasses", "bookRacas", "bookBestiario2", "bookItens", "drawbacks"]],
	["Mesa", ["lockSheets", "chestFree", "autoDiary"]],
];
/** O que cada modo grava. "assistido" volta ao padrão de cada ajuste. As regras da casa (crítico, XP, carga) não mudam. */
export const MODES = {
	manual: { name: "Manual", hint: "O sistema só rola e mostra. Você aplica tudo à mão.", set: { autoWeaponDamage: true, autoVersus: false, autoPosition: false, autoAuras: false, trackActions: false, castFlatFooted: false, autoVitals: false, bleeding: "off", dotAutoApply: false, fastHealing: false, autoDiary: false } },
	assistido: { name: "Assistido", hint: "O sistema calcula e oferece o botão. Você confirma o que muda fichas.", set: null },
	automatico: { name: "Automático", hint: "Como o Assistido, e o dano por turno também entra sozinho.", set: { autoWeaponDamage: true, autoVersus: true, autoPosition: true, autoAuras: true, trackActions: true, castFlatFooted: true, autoVitals: true, bleeding: "all", dotAutoApply: true, fastHealing: true, autoDiary: true } },
};
const KEYS = [...new Set(Object.values(MODES).flatMap((m) => Object.keys(m.set ?? {})))];
const wanted = (mode, defs) => MODES[mode].set ?? Object.fromEntries(KEYS.filter((k) => defs[k]).map((k) => [k, defs[k].default]));
/** Qual modo está em uso agora ("" = personalizado). defs: { chave: { value, default } } */
export const currentMode = (defs) => Object.keys(MODES).find((m) => Object.entries(wanted(m, defs)).every(([k, v]) => !defs[k] || defs[k].value === v)) ?? "";
/** O que muda ao escolher o modo: [[chave, valor]] */
export const modeChanges = (mode, defs) => Object.entries(wanted(mode, defs)).filter(([k, v]) => defs[k] && defs[k].value !== v);

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function row(k, d) {
	const id = `trpg-auto-${k}`;
	const field = d.type === "boolean" ? `<input type="checkbox" id="${id}" data-auto="${k}"${d.value ? " checked" : ""}>`
		: d.choices ? `<select id="${id}" data-auto="${k}">${Object.entries(d.choices).map(([v, l]) => `<option value="${esc(v)}"${v === String(d.value) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`
			: `<input type="${d.type === "number" ? "number" : "text"}" id="${id}" data-auto="${k}" value="${esc(d.value)}">`;
	return `<li class="${d.type === "boolean" ? "is-check" : ""}"><label for="${id}"><strong>${esc(d.name)}</strong><span>${esc(d.hint)}</span></label>${field}</li>`;
}
export function automationsHTML(defs) {
	const mode = currentMode(defs);
	return `<div class="trpg-au-modes" role="group" aria-label="Modo">${Object.entries(MODES).map(([k, m]) => `<button type="button" data-auto-mode="${k}" aria-pressed="${k === mode}"><strong>${m.name}</strong><span>${m.hint}</span></button>`).join("")}</div>
		<p class="trpg-au-now">${mode ? `Em uso: ${MODES[mode].name}. Mude o que quiser abaixo, vale na hora para a mesa toda.` : "Em uso: personalizado. Escolher um modo acima muda só o que é automático, não as regras da casa."}</p>
		${GROUPS.map(([title, keys]) => { const l = keys.filter((k) => defs[k]); return l.length ? `<section><h3>${title}</h3><ul>${l.map((k) => row(k, defs[k])).join("")}</ul></section>` : ""; }).join("")}`;
}
/** read(): defs · write(chave, valor): grava */
export function bindAutomations(root, read, write) {
	const draw = () => { const y = root.scrollTop; root.innerHTML = automationsHTML(read()); root.scrollTop = y; };
	root.addEventListener("click", async (ev) => {
		const b = ev.target.closest("[data-auto-mode]");
		if (!b) return;
		const mode = b.dataset.autoMode;
		for (const [k, v] of modeChanges(mode, read())) await write(k, v);
		draw(); root.querySelector(`[data-auto-mode="${mode}"]`)?.focus();
	});
	root.addEventListener("change", async (ev) => {
		const t = ev.target; const k = t.dataset.auto;
		if (!k) return;
		await write(k, t.type === "checkbox" ? t.checked : t.type === "number" ? Number(t.value) : t.value);
		draw(); root.querySelector(`[data-auto="${k}"]`)?.focus();
	});
	draw();
	return { refresh: draw };
}
