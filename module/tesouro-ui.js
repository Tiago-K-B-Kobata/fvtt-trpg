/**
 * Telas do tesouro: sortear (mestre) e baú do grupo (todos). Só HTML e DOM: a janela real (module/apps/tesouro.js) e o
 * preview usam as mesmas funções.
 */
import { COINS, KINDS, SIZES, coinText, coinTotal, entryName, entryValue, isMagicRef, splitCoins, takeCoins, treasureLevel } from "./tesouro.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<i class="fas ${n}" aria-hidden="true"></i>`;
const num = (n) => Number(String(n ?? "").replace(",", ".")) || 0;
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const money = (v) => `${(Math.round(num(v) * 100) / 100).toLocaleString("pt-BR")} TO`;
const FOUND = 40; // achados mostrados na busca
const SIZE_LABEL = { ...SIZES, med: "Média" };

export const newState = (gm = true) => ({ tab: gm ? "roll" : "chest", foes: [{ name: "", nd: 1, count: 1, kind: "padrao" }], list: [], rolled: false, hide: true, q: "", shares: {}, to: {}, put: {}, loot: { who: "", off: [], hide: true } });

export { isMagicRef };
const sized = (e) => e.kind === "item" && e.ref.src === "forja";

const foeRow = (f, i, many) => `<li data-tr-foe="${i}">
	<input type="text" data-f="name" value="${esc(f.name)}" title="${esc(f.name)}" placeholder="Inimigo" aria-label="Nome">
	<label>ND <input type="text" inputmode="decimal" data-f="nd" value="${esc(f.nd)}"></label>
	<label>${icon("fa-xmark")} <input type="number" min="1" max="99" data-f="count" value="${esc(f.count)}" aria-label="Quantos"></label>
	<select data-f="kind" aria-label="Tesouro">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}"${k === f.kind ? " selected" : ""}>${l}</option>`).join("")}</select>
	<button type="button" data-tr-foedrop title="Tirar da lista" aria-label="Tirar"${many ? "" : " disabled"}>${icon("fa-trash")}</button></li>`;

function resultRow(e, i, lib) {
	const magic = isMagicRef(e);
	const name = esc(entryName(e, lib));
	const hidden = magic && e.known === false;
	const label = e.kind === "moeda" ? `<span class="trpg-loot-name">${{ pp: "Tibares de platina", gp: "Tibares de ouro", sp: "Tibares de prata", cp: "Tibares" }[e.coin]}</span>` : `<span class="trpg-loot-name">${name}${magic ? ` <em title="Item mágico">${icon("fa-wand-sparkles")}</em>` : ""}</span>`;
	const n = e.kind === "moeda" ? e.amount : e.qty;
	return `<li data-tr-row="${i}"${hidden ? ` class="is-hidden"` : ""}>
		<input type="number" min="1" data-tr-qty value="${n}" aria-label="Quantidade de ${name}">
		${label}
		<span class="trpg-loot-value">${money(entryValue(e, lib))}</span>
		<span class="trpg-loot-tools">
			${magic ? `<button type="button" data-tr-eye aria-pressed="${!hidden}" title="${hidden ? "Os jogadores vão ver um item comum. Clique para entregar já identificado" : "Entregue já identificado. Clique para esconder o que é"}">${icon(hidden ? "fa-eye-slash" : "fa-eye")}<span class="sr-only">${hidden ? "Não identificado" : "Identificado"}</span></button>` : ""}
			${e.from ? `<button type="button" data-tr-again title="Sortear só esta linha de novo" aria-label="Sortear de novo">${icon("fa-dice")}</button>` : ""}
			<button type="button" data-tr-del title="Tirar" aria-label="Tirar ${name}">${icon("fa-trash")}</button></span>
		${sized(e) ? `<label class="trpg-loot-size">Tamanho <select data-tr-size>${Object.entries(SIZE_LABEL).map(([k, l]) => `<option value="${k}"${k === (e.size ?? "med") ? " selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}
	</li>`;
}

export function resultsHTML(s, lib) {
	if (!s.list.length) return `<p class="trpg-loot-empty">${s.rolled ? "Desta vez não saiu nada. Sorteie de novo ou acrescente o que quiser acima." : "Diga quem foi vencido e sorteie. Depois troque, tire ou acrescente o que quiser: nada vai para os jogadores antes de você guardar no baú."}</p>`;
	return `<ul class="trpg-loot-list">${s.list.map((e, i) => resultRow(e, i, lib)).join("")}</ul>`;
}
export function totalText(s, lib) {
	const total = s.list.reduce((t, e) => t + entryValue(e, lib), 0);
	const avg = s.foes.reduce((t, f) => t + (f.kind === "nenhum" ? 0 : lib.treasure.average[treasureLevel(f.nd) - 1] * Math.max(1, num(f.count))), 0);
	return `Vale <strong>${money(total)}</strong>. A média do livro para estes inimigos é ${money(avg)}.`;
}
export function foundHTML(catalog, q) {
	const words = plain(q).split(/\s+/).filter(Boolean);
	if (!words.length) return "";
	const l = catalog.filter((x) => { const h = plain(`${x.name} ${x.group}`); return words.every((w) => h.includes(w)); });
	return l.length ? l.slice(0, FOUND).map((x) => `<li><button type="button" data-tr-add="${esc(x.id)}" title="${esc(x.summary)}"><span>${esc(x.name)}</span><small>${esc(x.group)}</small><small>${x.price === null ? "sem preço" : money(x.price)}</small></button></li>`).join("") + (l.length > FOUND ? `<li class="trpg-loot-more">Mais ${l.length - FOUND}: escreva mais um pouco.</li>` : "") : `<li class="trpg-loot-more">Nada com “${esc(q)}”.</li>`;
}

const rollHTML = (s, lib, catalog) => `<div class="trpg-loot-body">
	<section class="trpg-loot-foes"><h3>Quem foi vencido</h3>
		<div class="trpg-loot-from"><button type="button" data-tr-load="combat">${icon("fa-hand-fist")} Do combate</button><button type="button" data-tr-load="targets">${icon("fa-bullseye")} Marcados (T)</button><button type="button" data-tr-load="new">${icon("fa-plus")} Outro</button></div>
		<ul>${s.foes.map((f, i) => foeRow(f, i, s.foes.length > 1)).join("")}</ul>
		<button type="button" class="is-main" data-tr-roll>${icon("fa-dice-d20")} ${s.rolled ? "Sortear tudo de novo" : "Sortear o tesouro"}</button>
	</section>
	<section class="trpg-loot-result"><header><h3>O que saiu</h3><label title="Vale para os itens mágicos dos próximos sorteios"><input type="checkbox" data-tr-hide${s.hide ? " checked" : ""}> Mágicos chegam sem identificar</label></header>
		<div class="trpg-loot-search"><input type="search" data-tr-search value="${esc(s.q)}" placeholder="Acrescentar: poção, espada, manto…" aria-label="Acrescentar um item"><ul data-tr-found>${foundHTML(catalog, s.q)}</ul></div>
		<div class="trpg-loot-scroll">${resultsHTML(s, lib)}</div>
		<footer><p data-tr-total>${s.list.length ? totalText(s, lib) : ""}</p><button type="button" class="is-main" data-tr-store${s.list.length ? "" : " disabled"}>${icon("fa-box-open")} Guardar no baú do grupo</button></footer>
	</section></div>`;

/* ---- Baú ---- */

const typed = (s, heirs) => heirs.reduce((t, h) => t + Math.round(num(s.shares[h.uuid]) * 100), 0) / 100;
export function shareText(s, c, heirs) {
	const sum = typed(s, heirs);
	const left = Math.round((coinTotal(c.coins) - sum) * 100) / 100;
	return left < 0 ? `Passou ${money(-left)} do que há no baú.` : sum ? `Ficam ${money(left)} no baú.` : "Digite quanto cada um recebe, em TO.";
}
const unknown = (d) => Boolean(d.flags?.trpg?.unknown);
function chestRow(x, s, { gm, heirs, free, names }) {
	const d = x.data;
	const n = num(d.system.quantity) || 1;
	const who = gm ? heirs : heirs.filter((h) => h.mine);
	const to = s.to[x.id]?.uuid ?? who[0]?.uuid;
	const can = who.length && (gm || free);
	return `<li data-tr-item="${esc(x.id)}"><img src="${esc(d.img || "icons/svg/item-bag.svg")}" alt="">
		<span class="trpg-loot-name">${esc(d.name)}${n > 1 ? ` <b>×${n}</b>` : ""}${gm && unknown(d) ? `<small>De verdade: ${esc(names[x.id] ?? "…")}</small>` : unknown(d) ? "<small>Ninguém sabe o que faz</small>" : num(d.system.price) ? `<small>${money(d.system.price)}${n > 1 ? " cada" : ""}</small>` : ""}</span>
		<span class="trpg-loot-give">${can ? `${n > 1 ? `<input type="number" min="1" max="${n}" value="${s.to[x.id]?.qty ?? n}" data-tr-n aria-label="Quantos entregar">` : ""}${who.length > 1 ? `<select data-tr-to aria-label="Quem recebe">${who.map((h) => `<option value="${esc(h.uuid)}"${h.uuid === to ? " selected" : ""}>${esc(h.name)}</option>`).join("")}</select>` : ""}<button type="button" data-tr-give>${gm ? "Entregar" : "Pegar"}</button>` : ""}
		${gm && unknown(d) ? `<button type="button" data-tr-reveal title="O grupo descobre o que é">${icon("fa-magnifying-glass")} Revelar</button>` : ""}
		${gm ? `<button type="button" class="is-icon" data-tr-trash title="Jogar fora (Shift apaga sem perguntar)" aria-label="Jogar fora ${esc(d.name)}">${icon("fa-trash")}</button>` : ""}</span></li>`;
}
/** Linha de guardar: de quem, o quê, quantos. */
function putHTML(s, { gm, heirs, free }) {
	const who = (gm ? heirs : free ? heirs.filter((h) => h.mine) : []).filter((h) => h.items?.length);
	if (!who.length) return "";
	const h = who.find((x) => x.uuid === s.put.who) ?? who[0];
	const it = h.items.find((x) => x.uuid === s.put.what) ?? h.items[0];
	const opts = (l, v, n) => l.map((x) => `<option value="${esc(x.uuid)}"${x.uuid === v ? " selected" : ""}>${esc(n(x))}</option>`).join("");
	return `<div class="trpg-loot-put"><span>Guardar no baú</span>${who.length > 1 ? `<select data-tr-put="who" aria-label="De quem">${opts(who, h.uuid, (x) => x.name)}</select>` : ""}<select data-tr-put="what" aria-label="Item">${opts(h.items, it.uuid, (x) => (x.qty > 1 ? `${x.name} (${x.qty})` : x.name))}</select>${it.qty > 1 ? `<input type="number" min="1" max="${it.qty}" value="${esc(s.put.qty ?? it.qty)}" data-tr-put="qty" aria-label="Quantos guardar">` : ""}<button type="button" data-tr-deposit>${icon("fa-box-open")} Guardar</button></div>`;
}
/** Mestre: o que carregava quem caiu (ou quem está marcado). Tudo vem marcado; tire o que quebrou. */
function fallenHTML(s, { gm, fallen = [] }) {
	if (!gm || !fallen.length) return "";
	const f = fallen.find((x) => x.uuid === s.loot.who), off = new Set(s.loot.off), coins = f && coinTotal(f.coins);
	return `<section class="trpg-loot-fallen"><h3>Recolher de quem caiu</h3><div class="trpg-loot-who">${fallen.map((x) => `<button type="button" data-tr-fallen="${esc(x.uuid)}" aria-expanded="${x === f}">${esc(x.name)} <small>${x.items.length + (coinTotal(x.coins) ? 1 : 0)}</small></button>`).join("")}</div>
		${f ? `<ul>${f.items.map((i) => `<li><label><input type="checkbox" data-tr-loot="${esc(i.id)}"${off.has(i.id) ? "" : " checked"}> <span>${i.qty > 1 ? `${i.qty}× ` : ""}${esc(i.name)}${i.magic ? ` <em title="Item mágico">${icon("fa-wand-sparkles")}</em>` : ""}</span></label></li>`).join("")}${coins ? `<li><label><input type="checkbox" data-tr-loot="coins"${off.has("coins") ? "" : " checked"}> <span>${coinText(f.coins)}</span></label></li>` : ""}</ul>
		<footer>${f.items.some((i) => i.magic) ? `<label><input type="checkbox" data-tr-loothide${s.loot.hide ? " checked" : ""}> <span>Mágicos vão sem identificar</span></label>` : ""}<button type="button" class="is-main" data-tr-collect${f.items.some((i) => !off.has(i.id)) || (coins && !off.has("coins")) ? "" : " disabled"}>${icon("fa-box-open")} Mandar para o baú</button></footer>` : ""}</section>`;
}
export function chestHTML(s, c, ctx) {
	const { gm, heirs, free } = ctx;
	const coins = Object.keys(COINS).map((k) => `<label><span class="coin-badge ${k}">${COINS[k][0]}</span>${gm ? `<input type="number" min="0" data-tr-coin="${k}" value="${num(c.coins[k])}">` : `<b>${num(c.coins[k]).toLocaleString("pt-BR")}</b>`}</label>`).join("");
	const split = gm && coinTotal(c.coins) ? `<div class="trpg-loot-split">${heirs.length ? `<ul>${heirs.map((h) => `<li data-tr-heir="${esc(h.uuid)}"><span>${esc(h.name)}</span><input type="text" inputmode="decimal" data-tr-share value="${esc(s.shares[h.uuid] ?? "")}" placeholder="0" aria-label="TO para ${esc(h.name)}"><span>TO</span><button type="button" data-tr-rest title="Dar a ${esc(h.name)} tudo o que falta dividir">Resto</button></li>`).join("")}</ul>
		<footer><p data-tr-left>${shareText(s, c, heirs)}</p><button type="button" data-tr-even>Dividir igual</button><button type="button" class="is-main" data-tr-pay${typed(s, heirs) && typed(s, heirs) <= coinTotal(c.coins) ? "" : " disabled"}>${icon("fa-coins")} Entregar as moedas</button></footer>` : `<p class="trpg-loot-empty">Nenhum personagem de jogador neste mundo ainda.</p>`}</div>` : "";
	const items = c.items.length ? `<ul class="trpg-loot-items">${c.items.map((x) => chestRow(x, s, ctx)).join("")}</ul>` : `<p class="trpg-loot-empty">Nenhum item guardado.</p>`;
	return `<div class="trpg-loot-chest">${fallenHTML(s, ctx)}<section><h3>Moedas</h3><div class="trpg-loot-coins">${coins}</div>${split}</section>
		<section><h3>Itens</h3>${gm ? "" : `<p class="trpg-loot-hint">${free ? "Pegue o que for seu: o chat avisa o grupo." : "O mestre entrega os itens e divide as moedas."}</p>`}${items}${putHTML(s, ctx)}</section></div>`;
}

export function treasureHTML(s, ctx) {
	const count = ctx.chest.items.length;
	const tabs = ctx.gm ? `<nav class="trpg-hz-tabs" role="tablist" aria-label="Tesouro"><button type="button" role="tab" data-tr-tab="roll" aria-selected="${s.tab === "roll"}">${icon("fa-dice-d20")} Sortear</button><button type="button" role="tab" data-tr-tab="chest" aria-selected="${s.tab === "chest"}">${icon("fa-box-open")} Baú do grupo${count ? ` <b>${count}</b>` : ""}</button></nav>` : "";
	return tabs + (s.tab === "roll" && ctx.gm ? rollHTML(s, ctx.lib, ctx.catalog) : chestHTML(s, ctx.chest, ctx));
}

/**
 * Liga a janela. ctx(): { gm, lib, catalog, chest, heirs, free, names }
 * on: { load(kind), roll(s), again(entry), store(s), coins(c), pay(shares), give(id, uuid, qty), reveal(id), trash(id, shift), deposit(uuid, qty) }
 */
export function bindTreasure(root, s, ctx, on) {
	const $ = (q) => root.querySelector(q);
	const draw = () => {
		const at = [".trpg-loot-scroll", ".trpg-loot-chest", ".trpg-loot-foes ul"].map((q) => [q, $(q)?.scrollTop ?? 0]);
		root.innerHTML = treasureHTML(s, ctx());
		for (const [q, y] of at) if (y && $(q)) $(q).scrollTop = y;
	};
	const busy = async (b, fn) => { b.disabled = true; try { await fn(); } finally { if (b.isConnected) b.disabled = false; } };
	const idx = (el, q, key) => Number(el.closest(q).dataset[key]);
	const mark = (e) => (isMagicRef(e) ? { ...e, known: !s.hide } : e);
	const shares = () => { const c = ctx(); const sum = typed(s, c.heirs); $("[data-tr-left]").textContent = shareText(s, c.chest, c.heirs); $("[data-tr-left]").classList.toggle("is-over", sum > coinTotal(c.chest.coins)); $("[data-tr-pay]").disabled = !(sum > 0) || !takeCoins(c.chest.coins, sum); };
	root.addEventListener("click", (ev) => {
		const b = ev.target.closest("button");
		if (!b || !root.contains(b)) return;
		const d = b.dataset;
		if (d.trTab) { s.tab = d.trTab; draw(); $(`[data-tr-tab="${s.tab}"]`)?.focus(); }
		else if (d.trLoad) { const l = d.trLoad === "new" ? [...s.foes, { name: "", nd: s.foes.at(-1)?.nd ?? 1, count: 1, kind: "padrao" }] : on.load(d.trLoad); if (l?.length) { s.foes = l; draw(); } }
		else if ("trFoedrop" in d) { s.foes.splice(idx(b, "[data-tr-foe]", "trFoe"), 1); draw(); }
		else if ("trRoll" in d) void busy(b, async () => { s.list = [...(await on.roll(s)).map(mark), ...s.list.filter((e) => e.byHand)]; s.rolled = true; draw(); $("[data-tr-roll]")?.focus(); });
		else if ("trEye" in d) { const e = s.list[idx(b, "[data-tr-row]", "trRow")]; e.known = e.known === false; draw(); }
		else if ("trAgain" in d) { const i = idx(b, "[data-tr-row]", "trRow"); s.list[i] = mark(on.again(s.list[i])); draw(); $(`[data-tr-row="${i}"] [data-tr-again]`)?.focus(); }
		else if ("trDel" in d) { s.list.splice(idx(b, "[data-tr-row]", "trRow"), 1); draw(); }
		else if (d.trAdd) { const x = ctx().catalog.find((c) => c.id === d.trAdd); s.list.push(mark({ kind: "item", ref: structuredClone(x.ref), qty: 1, byHand: true })); draw(); $(".trpg-loot-list").lastElementChild.scrollIntoView({ block: "nearest" }); $("[data-tr-search]").focus(); }
		else if ("trDeposit" in d) void busy(b, async () => { const box = b.closest(".trpg-loot-put"); const what = box.querySelector('[data-tr-put="what"]').value; const qty = num(box.querySelector('[data-tr-put="qty"]')?.value) || 1; s.put = { who: s.put.who }; await on.deposit(what, qty); });
		else if (d.trFallen) { s.loot = { ...s.loot, who: s.loot.who === d.trFallen ? "" : d.trFallen, off: [] }; draw(); $(`[data-tr-fallen="${CSS.escape(d.trFallen)}"]`)?.focus(); }
		else if ("trCollect" in d) void busy(b, async () => { const f = ctx().fallen.find((x) => x.uuid === s.loot.who), off = new Set(s.loot.off); if (await on.collect(f.uuid, f.items.map((i) => i.id).filter((id) => !off.has(id)), { coins: !off.has("coins"), hide: s.loot.hide })) s.loot = { ...s.loot, who: "", off: [] }; draw(); });
		else if ("trStore" in d) void busy(b, async () => { if (await on.store(s)) { s.list = []; s.rolled = false; s.tab = "chest"; } draw(); });
		else if ("trRest" in d) { const c = ctx(); const uuid = b.closest("[data-tr-heir]").dataset.trHeir; const others = typed({ shares: { ...s.shares, [uuid]: 0 } }, c.heirs); s.shares[uuid] = String(Math.max(0, Math.round((coinTotal(c.chest.coins) - others) * 100) / 100)).replace(".", ","); draw(); }
		else if ("trEven" in d) { const c = ctx(); const { each } = splitCoins(c.chest.coins, c.heirs.length); for (const h of c.heirs) s.shares[h.uuid] = String(each).replace(".", ","); draw(); }
		else if ("trPay" in d) void busy(b, async () => { const ok = await on.pay(ctx().heirs.map((h) => ({ uuid: h.uuid, amount: num(s.shares[h.uuid]) }))); if (ok) s.shares = {}; draw(); });
		else if (b.closest("[data-tr-item]")) {
			const li = b.closest("[data-tr-item]");
			const id = li.dataset.trItem;
			const c = ctx();
			if ("trGive" in d) void busy(b, async () => { await on.give(id, li.querySelector("[data-tr-to]")?.value ?? (c.gm ? c.heirs : c.heirs.filter((h) => h.mine))[0].uuid, num(li.querySelector("[data-tr-n]")?.value) || 1); delete s.to[id]; });
			if ("trReveal" in d) void busy(b, () => on.reveal(id));
			if ("trTrash" in d) void busy(b, () => on.trash(id, ev.shiftKey));
		}
	});
	root.addEventListener("input", (ev) => {
		const t = ev.target;
		const d = t.dataset;
		if (d.f) { s.foes[idx(t, "[data-tr-foe]", "trFoe")][d.f] = t.value; if (s.list.length) $("[data-tr-total]").innerHTML = totalText(s, ctx().lib); }
		else if ("trSearch" in d) { s.q = t.value; $("[data-tr-found]").innerHTML = foundHTML(ctx().catalog, s.q); }
		else if ("trHide" in d) s.hide = t.checked;
		else if ("trQty" in d) { const e = s.list[idx(t, "[data-tr-row]", "trRow")]; const n = Math.max(1, Math.floor(num(t.value))); if (e.kind === "moeda") e.amount = n; else e.qty = n; t.closest("li").querySelector(".trpg-loot-value").textContent = money(entryValue(e, ctx().lib)); $("[data-tr-total]").innerHTML = totalText(s, ctx().lib); }
		else if ("trShare" in d) { s.shares[t.closest("[data-tr-heir]").dataset.trHeir] = t.value; shares(); }
		else if ("trN" in d || "trTo" in d) { const li = t.closest("[data-tr-item]"); s.to[li.dataset.trItem] = { uuid: li.querySelector("[data-tr-to]")?.value, qty: li.querySelector("[data-tr-n]")?.value }; }
	});
	root.addEventListener("change", (ev) => {
		const t = ev.target;
		if (t.dataset.trLoot) { const id = t.dataset.trLoot; s.loot.off = t.checked ? s.loot.off.filter((x) => x !== id) : [...s.loot.off, id]; draw(); $(`[data-tr-loot="${CSS.escape(id)}"]`)?.focus(); }
		if ("trLoothide" in t.dataset) s.loot.hide = t.checked;
		if ("trSize" in t.dataset) { s.list[idx(t, "[data-tr-row]", "trRow")].size = t.value; draw(); }
		if (t.dataset.trPut) { s.put = t.dataset.trPut === "who" ? { who: t.value } : t.dataset.trPut === "what" ? { who: s.put.who, what: t.value } : { ...s.put, qty: t.value }; if (t.dataset.trPut !== "qty") draw(); }
		if (t.dataset.trCoin) void on.coins({ ...ctx().chest.coins, [t.dataset.trCoin]: t.value });
	});
	draw();
	return { refresh: draw };
}
export { coinText };
