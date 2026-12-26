/**
 * Barra do topo de "No seu turno": de quem é a vez, ações que restam, preparar, atrasar e encerrar.
 * Só existe durante o combate. Atualiza no lugar (hooks do combate), sem redesenhar a ficha inteira.
 */
import { actNow, combatantOf, setWait, toggleAction, turnView } from "./acoes.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;

function chip(key, label, spent) {
	return `<button type="button" class="trpg-act-chip ${spent ? "is-spent" : ""}" data-act="${key}" aria-pressed="${spent}" title="${spent ? "Já usada. Clique para devolver" : "Disponível. Marca sozinha quando você ataca ou usa algo; clique para marcar à mão"}">${icon(spent ? "fa-check" : key === "std" ? "fa-hand-fist" : "fa-shoe-prints")} ${label}<span class="sr-only">${spent ? " (usada)" : " (disponível)"}</span></button>`;
}
const btn = (key, label, ic, title, cls = "") => `<button type="button" class="trpg-act-btn ${cls}" data-act="${key}" title="${esc(title)}">${icon(ic)} ${label}</button>`;

/** @param {ReturnType<typeof turnView>} v */
export function turnBarHTML(v, { editable = true } = {}) {
	if (!v) return "";
	const wait = v.wait && `<div class="trpg-act-wait">${icon(v.wait.kind === "ready" ? "fa-bolt" : "fa-hourglass-half")}
		<span>${v.wait.kind === "ready" ? `<strong>Ação preparada</strong>${v.wait.text ? `: ${esc(v.wait.text)}` : ""}` : "<strong>Você atrasou a vez.</strong> Entre quando quiser."}</span>
		${editable && !v.mine ? btn("now", "Agir agora", "fa-play", v.wait.kind === "ready" ? "Acontece antes de quem está agindo; sua iniciativa muda para este ponto" : "Você age logo depois de quem está agindo; sua iniciativa muda para este ponto", "is-main") : ""}
		${editable ? btn("cancel", "Desistir", "fa-xmark", "Desistir da espera") : ""}</div>`;
	if (!v.mine) {
		const left = v.ahead === 1 ? "Você é o próximo." : v.ahead ? `Faltam ${v.ahead} turnos para o seu.` : "";
		return `<div class="trpg-act-bar is-waiting"><p class="trpg-act-status">Vez de <strong>${esc(v.now)}</strong>. ${v.wait?.kind === "delay" ? "" : left}</p>${wait || ""}</div>`;
	}
	const note = v.blocked ? `${esc(v.blocked)}: não age neste turno.` : v.one ? `${esc(v.one)}: só uma ação neste turno.` : "";
	return `<div class="trpg-act-bar is-mine">
		<p class="trpg-act-status"><strong>Sua vez</strong> <small>rodada ${v.round}</small>${note ? ` <em>${note}</em>` : ""}</p>
		${editable ? btn("end", "Encerrar turno", "fa-forward-step", "Passa a vez para o próximo", "is-main trpg-act-end") : ""}
		<div class="trpg-act-chips" role="group" aria-label="Ações deste turno">${editable && !v.blocked ? chip("std", "Ação padrão", v.std) + chip("move", "Movimento", v.move) : ""}</div>
		${editable && !v.blocked && !v.wait ? `<div class="trpg-act-more">${v.std ? "" : btn("ready", "Preparar", "fa-bolt", "Gasta a ação padrão: você diz o que vai fazer e em que situação, e age fora da sua vez")}${v.std || v.move || v.last ? "" : btn("delay", "Atrasar", "fa-hourglass-half", "Passa a vez agora e age mais tarde nesta rodada")}</div>` : ""}
		${wait || ""}
	</div>`;
}

/** Uma linha: o que vai fazer e em que situação. null = fechou a janela. */
async function askReady() {
	return foundry.applications.api.DialogV2.prompt({
		window: { title: "Preparar uma ação" },
		classes: ["dnd5e", "trpg-config-app"],
		content: `<p class="hint">Diga a ação e a situação. Ninguém vê até você agir.</p><div class="form-group"><label for="trpg-ready">O que vai fazer</label><div class="form-fields"><input type="text" id="trpg-ready" name="text" maxlength="160" placeholder="Atirar em quem abrir a porta" autofocus></div></div>`,
		rejectClose: false,
		ok: { label: "Preparar", icon: "fas fa-bolt", callback: (_e, b) => b.form.elements.text.value.trim() },
	});
}

async function act(actor, key) {
	switch (key) {
		case "std": case "move": return toggleAction(actor, key);
		case "end": return game.combat?.nextTurn();
		case "delay": return setWait(actor, "delay");
		case "now": return actNow(actor);
		case "cancel": return setWait(actor, "");
		case "ready": {
			const text = await askReady();
			return text === null || text === undefined ? null : setWait(actor, "ready", text);
		}
	}
}

/** Um ouvinte só na moldura: o conteúdo é trocado a cada turno. */
export function bindTurnBar(html, actor) {
	const box = html.querySelector("[data-turn-bar]");
	box?.addEventListener("click", async (ev) => {
		const b = ev.target.closest("[data-act]");
		if (!b || b.disabled || !actor.isOwner) return;
		ev.preventDefault();
		b.disabled = true; // dois cliques não passam dois turnos
		try { await act(actor, b.dataset.act); } finally { b.disabled = false; }
	});
}

/** Hooks do combate: troca só a barra das fichas abertas, mantendo o foco do teclado. */
export function refreshTurnBars() {
	for (const app of foundry.applications.instances.values()) {
		const box = app.actor && app.element?.querySelector?.("[data-turn-bar]");
		if (!box) continue;
		const html = turnBarHTML(turnView(app.actor), { editable: app.isEditable });
		if (box._last === html) continue;
		const focus = box.contains(document.activeElement) ? document.activeElement.dataset.act : null;
		box.innerHTML = box._last = html;
		if (focus) (box.querySelector(`[data-act="${focus}"]`) ?? box.querySelector("[data-act]"))?.focus();
	}
}

/** Lista de iniciativa: quem está esperando (preparou ou atrasou) ganha uma ampulheta. */
export function markWaiting(app, html) {
	const root = html instanceof HTMLElement ? html : app.element;
	for (const li of root?.querySelectorAll?.("[data-combatant-id]") ?? []) {
		const cb = game.combat?.combatants.get(li.dataset.combatantId);
		if (!cb?.actor || !turnView(cb.actor)?.wait || combatantOf(cb.actor)?.id !== cb.id || li.querySelector(".trpg-waiting")) continue;
		const mark = document.createElement("i");
		mark.className = "fas fa-hourglass-half trpg-waiting";
		mark.title = "Esperando para agir";
		li.querySelector(".token-name .name, .token-name strong, .name")?.append(" ", mark);
	}
}
