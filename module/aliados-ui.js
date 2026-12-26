/** Faixa "Aliados" da aba Combate: PV e CA de cada um, e o botão do que falta fazer. Só DOM. */
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const STATE = { morto: "Morto", negativo: "Caído" };

/** O que o botão da linha faz agora: { act, label, icon, title }. */
export function allyAction(a) {
	if (!a.owned) return null;
	if (a.pending) return { act: "complete", label: "Escolher", icon: "fa-list-check", title: `Falta escolher ${a.pending} ${a.pending === 1 ? "coisa" : "coisas"} de ${a.name}` };
	if (a.lost) return null;
	if (a.level < a.target) return { act: "levelup", label: "Subir", icon: "fa-arrow-up", title: `${a.name} pode subir para o ${a.level + 1}º nível${a.target > a.level + 1 ? ` (até o ${a.target}º)` : ""}` };
	if (a.level > a.target && a.target) return { act: "undo", label: "Voltar nível", icon: "fa-rotate-left", title: `Você está em um nível menor: ${a.name} volta para o ${a.target}º` };
	return null;
}

/** @param {{allies: object[], empty: object[], editable: boolean, editing: boolean, isGM: boolean}} v @returns {string} "" sem nada a mostrar */
export function alliesHTML({ allies = [], empty = [], editable = false, editing = false, isGM = false } = {}) {
	const manage = editable && editing;
	if (!allies.length && !(editable && empty.length) && !manage) return "";
	const row = (a) => {
		const go = editable && !manage ? allyAction(a) : null; // editando, o lugar é das ferramentas
		const what = [a.kind, `${a.level}º nível`, ...a.models].join(", ");
		return `<li class="trpg-ally${a.state === "morto" ? " is-dead" : ""}" data-ally="${esc(a.uuid)}">
			<button type="button" class="trpg-ally-open" data-ally-act="open" title="Abrir a ficha de ${esc(a.name)}"><img src="${esc(a.img)}" alt=""><span><strong>${esc(a.name)}</strong><small>${esc(a.lost ? "Sua ficha não dá mais este aliado" : a.swap ? `Agora é: ${a.swap}. No modo de edição, solte este e chame o novo` : what)}</small></span></button>
			<span class="trpg-ally-hp" title="PV de ${esc(a.name)}"><span class="trpg-meter"><span class="trpg-meter-fill hp" style="width:${a.pct}%"></span></span><b>${a.hp} / ${a.max} PV</b>${STATE[a.state] ? `<em>${STATE[a.state]}</em>` : ""}</span>
			<span class="trpg-ally-ac">CA <b>${esc(a.ac)}</b></span>
			${go ? `<button type="button" class="trpg-ally-go" data-ally-act="${go.act}" title="${esc(go.title)}">${icon(go.icon)} ${go.label}</button>` : ""}
			${manage ? `<span class="trpg-ally-tools">${isGM ? `<button type="button" data-ally-act="transform" title="Transformar (meio-dragão, Tormenta…)" aria-label="Transformar ${esc(a.name)}">${icon("fa-dragon")}</button>` : ""}<button type="button" data-ally-act="release" title="Soltar: a ficha dele continua, mas não acompanha mais a sua" aria-label="Soltar ${esc(a.name)}">${icon("fa-link-slash")}</button></span>` : ""}
		</li>`;
	};
	const slot = (e) => `<li class="trpg-ally is-empty"><span class="trpg-ally-icon">${icon(e.icon)}</span><span class="trpg-ally-text"><strong>${esc(e.kind)}</strong><small>${esc(e.source)}: você ainda não chamou</small></span><button type="button" class="trpg-ally-go" data-ally-call="${esc(e.key)}">${icon("fa-plus")} Chamar</button></li>`;
	return `<section class="trpg-panel trpg-allies" aria-label="Aliados"><ul>${allies.map(row).join("")}${editable ? empty.map(slot).join("") : ""}</ul>${manage ? `<button type="button" class="trpg-ally-more" data-ally-call="">${icon("fa-plus")} Ligar outro aliado</button>` : ""}</section>`;
}

/** @param {HTMLElement} box @param {{call: (key: string|null) => any, act: (name: string, uuid: string) => any}} on */
export function bindAllies(box, on) {
	box?.addEventListener("click", async (ev) => {
		const b = ev.target.closest("[data-ally-act], [data-ally-call]");
		if (!b) return;
		ev.preventDefault();
		b.disabled = true;
		try { await (b.dataset.allyAct ? on.act(b.dataset.allyAct, b.closest("[data-ally]").dataset.ally) : on.call(b.dataset.allyCall || null)); } finally { if (b.isConnected) b.disabled = false; }
	});
}
