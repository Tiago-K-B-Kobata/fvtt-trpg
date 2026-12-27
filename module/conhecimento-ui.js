/** Janelas do conhecimento sobre criaturas: a do mestre (revelar) e a do grupo (ler). Só HTML e DOM. */
import { factsOf, keyOf } from "./conhecimento.js";
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
/** ctx: { c, known, hint: { who, text }|null, note } */
export function bindReveal(root, ctx, on) {
	const { c } = ctx, old = ctx.known[ctx.key ?? keyOf(c)], picked = new Set(old ? [...(old.named ? ["name"] : []), ...Object.keys(old.facts)] : []);
	const row = (id, label, text) => `<li><label><input type="checkbox" value="${esc(id)}"${picked.has(id) ? " checked" : ""}> <span><b>${esc(label)}</b> ${esc(text)}</span></label></li>`;
	root.innerHTML = `<div class="trpg-kn-scroll"><h3>${esc(c.name)}</h3>${ctx.note ? `<p class="trpg-kn-note">${esc(ctx.note)}</p>` : ""}<p class="trpg-hz-text">Marque o que o grupo descobriu. Vale para todas as criaturas iguais a esta. Desmarcar tira do Bestiário do grupo.</p>
		${ctx.hint ? `<div class="trpg-kn-hint"><label><span>Pista falsa para ${esc(ctx.hint.who)}</span><textarea rows="2" data-kn-fake>${esc(ctx.hint.text)}</textarea></label><button type="button" data-kn-lie>${icon("fa-user-secret")} Mandar só para ${esc(ctx.hint.who)}</button><small>Vai como lembrança do personagem, sem dizer que é falsa.</small></div>` : ""}
		<ul class="trpg-kn-list">${row("name", "Nome e imagem", "sem isto, aparece como Criatura desconhecida")}${factsOf(c).map((f) => row(f.id, f.label, f.text)).join("")}</ul>
		<label class="trpg-kn-look"><span>O que se comenta (opcional)</span><textarea rows="2" data-kn-look placeholder="Aparência, fama, boatos">${esc(old?.look ?? "")}</textarea></label></div>
		<footer><button type="button" data-kn-all>Marcar tudo</button><button type="button" class="is-main" data-kn-save>${icon("fa-eye")} Atualizar o que o grupo sabe</button></footer>`;
	const $ = (q) => root.querySelector(q), busy = async (b, fn) => { b.disabled = true; try { await fn(); } catch (err) { on.fail(err); } finally { if (b.isConnected) b.disabled = false; } };
	root.onclick = (ev) => {
		const b = ev.target.closest("button"); if (!b) return;
		if ("knAll" in b.dataset) { const all = [...root.querySelectorAll(".trpg-kn-list input")], every = all.every((x) => x.checked); for (const x of all) x.checked = !every; b.textContent = every ? "Marcar tudo" : "Desmarcar tudo"; }
		else if ("knSave" in b.dataset) void busy(b, () => on.save([...root.querySelectorAll(".trpg-kn-list input:checked")].map((x) => x.value), $("[data-kn-look]").value));
		else if ("knLie" in b.dataset && $("[data-kn-fake]").value.trim()) void busy(b, async () => { await on.lie($("[data-kn-fake]").value.trim()); $(".trpg-kn-hint").innerHTML = `<p>${icon("fa-check")} Enviada para ${esc(ctx.hint.who)}.</p>`; });
	};
}
/** Bestiário do grupo. known: o ajuste público. */
export function bindBook(root, known, s = { q: "", key: "" }) {
	const plain = (t) => String(t).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase(), all = () => Object.entries(known()).map(([key, x]) => ({ key, ...x })).sort((a, b) => a.name.localeCompare(b.name) || b.t - a.t);
	const draw = () => {
		const list = all().filter((x) => plain(x.name).includes(plain(s.q))), x = list.find((y) => y.key === s.key) ?? list[0];
		root.querySelector(".trpg-hz-list").innerHTML = list.map((y) => `<li><button type="button" data-kn-pick="${esc(y.key)}"${y === x ? ' aria-current="true"' : ""}><span>${esc(y.name)}</span><small>${Object.keys(y.facts).length || ""}</small></button></li>`).join("") || `<li class="trpg-hz-none">${all().length ? "Nenhuma com esse nome." : "Nada ainda."}</li>`;
		root.querySelector(".trpg-hz-panel").innerHTML = x ? `<div class="trpg-kn-page">${x.img ? `<img src="${esc(x.img)}" alt="">` : ""}<div><h3>${esc(x.name)}</h3>${x.look ? `<p>${esc(x.look).replace(/\n/g, "<br>")}</p>` : ""}</div></div><dl class="trpg-hz-facts">${Object.values(x.facts).map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.text)}</dd></div>`).join("") || "<p>O grupo ainda não descobriu mais nada.</p>"}</dl>` : `<p class="trpg-hz-empty">O que o grupo descobrir das criaturas aparece aqui. Marque uma com T e role Conhecimento, ou enfrente e descubra.</p>`;
	};
	root.innerHTML = `<div class="trpg-hz-body"><div class="trpg-hz-side"><input type="search" data-kn-q value="${esc(s.q)}" placeholder="Buscar" aria-label="Buscar criatura"><ul class="trpg-hz-list"></ul></div><section class="trpg-hz-panel"></section></div>`;
	root.addEventListener("input", (ev) => { if ("knQ" in ev.target.dataset) { s.q = ev.target.value; draw(); } });
	root.addEventListener("click", (ev) => { const k = ev.target.closest("[data-kn-pick]")?.dataset.knPick; if (k) { s.key = k; draw(); root.querySelector(`[data-kn-pick="${CSS.escape(k)}"]`)?.focus(); } });
	draw(); return { refresh: draw };
}
