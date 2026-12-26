/** Janela "Jornada" (só o mestre): viagem e clima, eventos, custo de vida, testes estendidos. HTML e DOM. */
import { LIVING, REGIONS, TASKS, WEATHER, advance, guideDC, newTask, noticeDC, readEvents, recoverDC, taskPenalty, taskState, travel } from "./jornada.js";
import { SKILL_NAMES } from "./livros.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const km = (n) => `${(Math.round(n * 10) / 10).toLocaleString("pt-BR")} km`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const TABS = { viagem: ["Viagem e clima", "fa-route"], eventos: ["Eventos", "fa-dice"], vida: ["Custo de vida", "fa-house"], testes: ["Testes longos", "fa-list-check"] };
const opt = (l, v) => Object.entries(l).map(([k, t]) => `<option value="${esc(k)}"${String(v ?? "") === k ? " selected" : ""}>${esc(t)}</option>`).join("");
const names = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x.name]));
const check = (key, on, text) => `<label class="trpg-lk-check"><input type="checkbox" data-jo="${key}"${on ? " checked" : ""}> <span>${text}</span></label>`;

export const emptyJourney = () => ({ weather: "limpo", active: false, region: "temperado", km: 0, done: 0, rough: false, road: true, run: false, lost: 0, day: 1, events: null, tasks: [] });

const PANES = {
	viagem: (j, c) => {
		const w = WEATHER[j.weather] ?? WEATHER.limpo;
		const speed = Math.min(...c.party.map((p) => p.speed), Infinity);
		const slow = c.party.find((p) => p.speed === speed);
		const t = travel({ km: Math.max(0, j.km - j.done), speed: Number.isFinite(speed) ? speed : 9, rough: j.rough, badWeather: w.bad, run: j.run });
		const left = Math.max(0, j.km - j.done);
		return `<section><h3>Clima</h3><div class="trpg-jo-weather">${icon(w.icon)}<div><strong>${w.name}</strong><p>${w.note}</p></div></div>
			<div class="trpg-ca-row"><label class="trpg-ca-f"><span>Região</span><select data-jo="region">${opt(names(REGIONS), j.region)}</select></label><label class="trpg-ca-f"><span>Clima de agora</span><select data-jo="weather">${opt(names(WEATHER), j.weather)}</select></label><button type="button" data-jo-do="weather" title="O livro não traz tabela de sorteio: as chances são uma sugestão por região">${icon("fa-dice")} Sortear</button></div>
			${w.fx.length ? check("active", j.active, "Vale nas fichas agora (aplica em Percepção e ataques à distância de todos)") : ""}</section>
			<section><h3>Viagem</h3><div class="trpg-ca-row"><label class="trpg-ca-f"><span>Distância total (km)</span><input type="number" min="0" data-jo="km" value="${esc(j.km)}"></label><label class="trpg-ca-f"><span>Já andaram (km)</span><input type="number" min="0" data-jo="done" value="${esc(Math.round(j.done * 10) / 10)}"></label></div>
			${check("rough", j.rough, "Terreno difícil: floresta, montanha, pântano (metade)")}${check("road", j.road, "Seguem estrada, rio ou praia (não se perdem)")}${check("run", j.run, "Marcha forçada: dobro da distância, Fortitude CD 15 +1 por hora ou 1d6 não letal")}
			<p class="trpg-jo-sum">${left > 0 ? `<b>${plural(t.days, "dia", "dias")}</b> para chegar, andando ${km(t.perDay)} por dia (${km(t.perHour)} por hora)${w.bad ? ", já com o clima ruim" : ""}.` : j.km > 0 ? "<b>Chegaram.</b>" : `Andam ${km(t.perDay)} por dia. Diga a distância para saber quantos dias leva.`}${slow ? ` <small>Ritmo do mais lento: ${esc(slow.name)}, ${String(slow.speed).replace(".", ",")} m.</small>` : ""}</p>
			${j.road ? "" : `<p class="trpg-jo-note">Quem guia testa Sobrevivência CD ${guideDC} por dia, ou o grupo se perde.${j.lost ? ` <strong>Perdidos há ${plural(j.lost, "dia", "dias")}:</strong> cada um testa Sobrevivência CD ${noticeDC(j.lost)} para perceber e CD ${recoverDC(j.lost)} para achar o rumo.` : ""}</p>`}
			<div class="trpg-en-acts"><button type="button" class="is-main" data-jo-do="day"${left > 0 ? "" : " disabled"}>${icon("fa-forward")} Passar um dia</button>${j.road ? "" : `<button type="button" data-jo-do="lost">${icon("fa-compass")} ${j.lost ? "Acharam o caminho" : "Eles se perderam"}</button>`}</div></section>`;
	},
	eventos: (j) => `<section><h3>Sortear um evento</h3><p class="trpg-jo-sum" data-jo-event>${j.last ? esc(j.last) : "O resultado aparece aqui e no chat, só para você."}</p><div class="trpg-en-acts"><button type="button" class="is-main" data-jo-do="event">${icon("fa-dice")} Sortear</button>${j.last ? `<button type="button" data-jo-do="tell">${icon("fa-comment")} Contar aos jogadores</button>` : ""}</div></section>
		<section><h3>Sua tabela</h3><p>Um evento por linha. Um número e uma barra no começo dão mais chance: “3 | Chove a noite toda”. ${plural(readEvents(j.events).length, "evento", "eventos")}.</p><textarea rows="12" data-jo="events" aria-label="Tabela de eventos">${esc(j.events)}</textarea><div class="trpg-en-acts"><button type="button" data-jo-do="eventsReset">${icon("fa-rotate-left")} Voltar à tabela pronta</button></div></section>`,
	vida: (_j, c) => `<section><h3>Padrão de vida</h3><p>Paga comida, cama, roupa e transporte do mês. Pobre dá −2 nas perícias de Carisma, rico +1 e luxuoso +2; o bônus entra sozinho na ficha.</p>
		${c.party.length ? `<ul class="trpg-jo-living">${c.party.map((p) => `<li><span>${esc(p.name)}</span><select data-jo-living="${esc(p.uuid)}" aria-label="Padrão de vida de ${esc(p.name)}"><option value="">Não usar</option>${Object.entries(LIVING).map(([k, v]) => `<option value="${k}"${p.living === k ? " selected" : ""}>${v.name}: ${v.cost} TO</option>`).join("")}</select><small>tem ${esc(p.money)}</small></li>`).join("")}</ul><div class="trpg-en-acts"><button type="button" class="is-main" data-jo-do="month"${c.party.some((p) => p.living) ? "" : " disabled"}>${icon("fa-coins")} Cobrar o mês</button></div>` : `<p class="trpg-hz-empty">Nenhum personagem de jogador neste mundo ainda.</p>`}</section>`,
	testes: (j) => `<section><h3>Testes estendidos</h3><p>Para tarefas longas: escalar um paredão, treinar um cavalo, investigar uma guilda. Juntem os sucessos antes de três falhas. Marque o resultado de cada teste; o chat avisa quando acaba.</p>
		${j.tasks.map((t, i) => { const s = taskState(t); return `<div class="trpg-jo-task is-${s}"><div class="trpg-ca-row"><label class="trpg-ca-f is-name"><span>Tarefa</span><input type="text" data-jo-task="${i}.name" value="${esc(t.name)}" placeholder="Investigar a guilda"></label><label class="trpg-ca-f"><span>Perícia</span><select data-jo-task="${i}.skill"><option value="">Várias</option>${opt(SKILL_NAMES, t.skill)}</select></label><label class="trpg-ca-f is-short"><span>CD</span><input type="number" data-jo-task="${i}.dc" value="${esc(t.dc)}"></label><label class="trpg-ca-f"><span>Dificuldade</span><select data-jo-task="${i}.goal">${Object.entries(TASKS).map(([n, l]) => `<option value="${n}"${Number(t.goal) === Number(n) ? " selected" : ""}>${l}: ${n} sucessos</option>`).join("")}</select></label></div>
			<div class="trpg-jo-pips" role="img" aria-label="${t.ok} de ${t.goal} sucessos, ${t.bad} de 3 falhas">${Array.from({ length: Number(t.goal) }, (_x, k) => `<i class="${k < t.ok ? "is-ok" : ""}"></i>`).join("")}<b></b>${[0, 1, 2].map((k) => `<i class="is-fail${k < t.bad ? " is-bad" : ""}"></i>`).join("")}</div>
			<div class="trpg-en-acts">${s === "andando" ? `<button type="button" data-jo-do="ok" data-i="${i}">${icon("fa-check")} Passou</button><button type="button" data-jo-do="bad" data-i="${i}">${icon("fa-xmark")} Falhou</button><label class="trpg-lk-check"><input type="checkbox" data-jo-step="${i}"${t.step ? " checked" : ""}> −2 por falha${taskPenalty(t) ? ` (agora ${String(taskPenalty(t)).replace("-", "−")})` : ""}</label>` : `<strong>${s === "sucesso" ? "Conseguiram" : "Falha total"}</strong><button type="button" data-jo-do="again" data-i="${i}">${icon("fa-rotate-left")} De novo</button>`}<button type="button" data-jo-do="dropTask" data-i="${i}" title="Tirar da lista" aria-label="Tirar ${esc(t.name || "tarefa")}">${icon("fa-trash")}</button></div></div>`; }).join("")}
		<div class="trpg-en-acts"><button type="button" data-jo-do="newTask">${icon("fa-plus")} Nova tarefa</button></div></section>`,
};
export const journeyHTML = (tab, j, c) => `<nav class="trpg-hz-tabs" role="tablist" aria-label="Jornada">${Object.entries(TABS).map(([k, [t, i]]) => `<button type="button" role="tab" data-jo-tab="${k}" aria-selected="${k === tab}">${icon(i)} ${t}</button>`).join("")}</nav><div class="trpg-jo-pane is-${tab}">${PANES[tab](j, c)}</div>`;

/** ctx(): { journey, party: [{uuid,name,speed,living,money}] } · on: { save(j), weather(j)→j, day(j)→j, event(j)→j, tell(texto), living(uuid,id), month(), done(tarefa), defaultEvents } */
export function bindJourney(root, ctx, on, tab = "viagem") {
	const j = () => ({ ...emptyJourney(), ...ctx().journey, events: ctx().journey?.events ?? on.defaultEvents });
	const draw = () => { const y = root.querySelector(".trpg-jo-pane")?.scrollTop ?? 0; root.innerHTML = journeyHTML(tab, j(), ctx()); root.querySelector(".trpg-jo-pane").scrollTop = y; };
	const save = async (next, focus) => { await on.save(next); draw(); if (focus) root.querySelector(focus)?.focus(); };
	root.addEventListener("click", async (ev) => {
		const b = ev.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset;
		if (d.joTab) { tab = d.joTab; draw(); root.querySelector(`[data-jo-tab="${tab}"]`).focus(); return; }
		const now = j(); const i = Number(d.i); const at = `[data-jo-do="${d.joDo}"]`;
		const tasks = (f) => ({ ...now, tasks: now.tasks.map((t, k) => (k === i ? f(t) : t)) });
		if (["weather", "day", "event"].includes(d.joDo)) { b.disabled = true; try { await save(await on[d.joDo](now), at); } finally { b.disabled = false; } }
		else if (d.joDo === "lost") await save({ ...now, lost: now.lost ? 0 : 1 }, at);
		else if (d.joDo === "tell") await on.tell(now.last);
		else if (d.joDo === "eventsReset") await save({ ...now, events: on.defaultEvents }, at);
		else if (d.joDo === "month") { b.disabled = true; try { await on.month(); draw(); } finally { b.disabled = false; } }
		else if (d.joDo === "newTask") { await save({ ...now, tasks: [...now.tasks, newTask()] }); [...root.querySelectorAll('[data-jo-task$=".name"]')].at(-1)?.focus(); }
		else if (d.joDo === "dropTask") await save({ ...now, tasks: now.tasks.filter((_t, k) => k !== i) }, '[data-jo-do="newTask"]');
		else if (d.joDo === "again") await save(tasks((t) => ({ ...t, ok: 0, bad: 0 })));
		else if (d.joDo === "ok" || d.joDo === "bad") { const next = tasks((t) => advance(t, d.joDo)); await save(next, `[data-jo-do="${d.joDo}"][data-i="${i}"]`); if (taskState(next.tasks[i]) !== "andando") await on.done(next.tasks[i], taskState(next.tasks[i])); }
	});
	root.addEventListener("change", async (ev) => {
		const t = ev.target; const d = t.dataset; const now = j();
		const v = t.type === "checkbox" ? t.checked : t.type === "number" ? Math.max(0, Number(t.value) || 0) : t.value;
		if (d.jo) await save({ ...now, [d.jo]: v, ...(d.jo === "km" ? { done: 0, day: 1, lost: 0 } : {}), ...(d.jo === "weather" && !WEATHER[v]?.fx.length ? { active: false } : {}) }, `[data-jo="${d.jo}"]`);
		else if (d.joLiving) { await on.living(d.joLiving, v); draw(); }
		else if (d.joStep) await save({ ...now, tasks: now.tasks.map((x, k) => (k === Number(d.joStep) ? { ...x, step: v ? -2 : 0 } : x)) }, `[data-jo-step="${d.joStep}"]`);
		else if (d.joTask) { const [i, k] = d.joTask.split("."); await save({ ...now, tasks: now.tasks.map((x, n) => (n === Number(i) ? { ...x, [k]: k === "goal" ? Number(v) : v } : x)) }, `[data-jo-task="${d.joTask}"]`); }
	});
	draw();
	return { refresh: () => { if (!root.contains(document.activeElement) || document.activeElement.tagName === "BUTTON") draw(); } };
}
