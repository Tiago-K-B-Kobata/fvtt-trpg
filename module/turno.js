/**
 * "No seu turno": junta em um lugar o que dá para usar agora (armas empunhadas, magias prontas, poderes e itens),
 * para o jogador não ter de trocar de aba no meio da rodada. Só monta a lista; a ficha desenha e liga os botões.
 * Recebe os itens já preparados pela ficha (os mesmos das abas), sem depender de `game`: o preview e os testes usam igual.
 */
export const TURN_LIMIT = 5;

const isFav = (i) => Boolean(i.flags?.trpg?.favorite);
const active = (i) => { const t = i.system?.activation?.type; return Boolean(t) && t !== "none"; };
const join = (...parts) => parts.filter(Boolean).join(" • ");
const base = (i) => ({ id: i._id, name: i.name, img: i.img, fav: isFav(i) });

/** Usos ou recarga que acabaram. */
const spentUses = (i) => (Number(i.system?.uses?.max) > 0 && !(Number(i.system.uses.value) > 0)) || Boolean(i.isOnCooldown);
import { rechargeLabel } from "./recarga.js";
const usesLabel = (i) => rechargeLabel(i) || (Number(i.system?.uses?.max) > 0 ? `${Number(i.system.uses.value) || 0}/${i.system.uses.max}` : "");

const weaponRow = (w) => ({ ...base(w), weapon: true, sub: join(w.critLabel, w.rangeLabel), hasAttack: w.hasAttack, hasDamage: w.hasDamage, toHitLabel: w.toHitLabel, damageFormula: w.damageFormula });

function spellRow(s, pm) {
	const copies = Number(s.preparedCount) || 0;
	const left = s.pmLeft ?? pm;
	const paid = s.isPreparedMode || copies > 0; // cópia já paga não gasta PM
	const spent = !s.atWill && !paid && Number(s.costPM) > left;
	return {
		...base(s), button: "Lançar", icon: "fa-wand-sparkles", level: Number(s.system?.level) || 0,
		sub: join(s.labels?.activation, s.labels?.range, s.saveLabel, s.damageFormula),
		cost: s.atWill ? "À vontade" : paid ? `${copies} pronta${copies === 1 ? "" : "s"}` : `${s.costPM} PM`,
		spent, why: spent ? `Custa ${s.costPM} PM e você tem ${left}` : "",
	};
}

function useRow(i) {
	const powers = i.powers ?? [];
	const usable = active(i) || Number(i.system?.uses?.max) > 0 || powers.length > 0;
	const spent = spentUses(i) || (powers.length > 0 && powers.every((p) => p.spent));
	const qty = Number(i.system?.quantity) || 0;
	return {
		...base(i), button: usable ? "Usar" : "Mostrar", icon: usable ? "fa-hand-sparkles" : "fa-comment",
		sub: join(active(i) ? i.labels?.activation : usable ? "" : "Sempre ativo", i.labels?.range, i.labels?.damage),
		cost: i.pmLeft ?? (powers.length === 1 ? powers[0].label : usesLabel(i)), ...(i.type === "weapon" ? { power: true, name: powers.length === 1 ? `${i.name}: ${powers[0].name}` : `Poderes: ${i.name}`, sub: "" } : {}), count: i.type === "consumable" && qty > 1 ? `×${qty}` : "",
		spent, why: spent ? "Sem usos agora" : "",
	};
}

/** Favoritos primeiro, o que acabou por último; no resto vale a ordem da ficha. */
const order = (rows) => rows.map((r, i) => [r, i]).sort(([a, x], [b, y]) => b.fav - a.fav || Boolean(a.spent) - Boolean(b.spent) || x - y).map(([r]) => r);

/**
 * @param {object} parts               itens da ficha: { weapons (empunhadas), spellbook (seções), feats, gear }
 * @param {object} [options]
 * @param {number} [options.pm]        PM que o personagem tem agora (atual + temporário)
 * @param {Set<string>} [options.expanded]  grupos em que o jogador pediu para mostrar tudo
 */
export function turnGroups({ weapons = [], spellbook = [], feats = [], gear = [] } = {}, { pm = Infinity, expanded = new Set(), limit = TURN_LIMIT } = {}) {
	const spells = spellbook.flatMap((s) => s.spells ?? []).filter((s) => s.isReady || isFav(s)).map((s) => (s.isReady ? spellRow(s, pm) : { ...spellRow(s, pm), spent: true, cost: "Não preparada", why: "Prepare no Grimório para poder lançar" }));
	spells.sort((a, b) => b.level - a.level);
	const powers = feats.filter((f) => !f.flags?.trpg?.toggle && (isFav(f) || active(f) || Number(f.system?.uses?.max) > 0));
	const items = gear.filter((i) => {
		if (i.system?.consumableType === "ammo") return false;
		if (i.type === "weapon") return Boolean(i.system?.equipped && i.powers?.length); // só os poderes dela: o ataque já está acima
		if (i.type === "consumable") return Number(i.system?.quantity) > 0;
		return isFav(i) || (i.system?.equipped && (active(i) || i.powers?.length > 0));
	});
	return [
		{ id: "ataques", label: "Ataques", rows: weapons.map(weaponRow) },
		{ id: "magias", label: "Magias", rows: spells },
		{ id: "poderes", label: "Poderes e talentos", rows: powers.map(useRow) },
		{ id: "itens", label: "Itens", rows: items.map(useRow) },
	].filter((g) => g.rows.length || g.id === "ataques").map((g) => {
		const rows = order(g.rows);
		let shown = Math.max(limit, rows.filter((r) => r.fav).length);
		if (rows.length - shown <= 1) shown = rows.length; // esconder uma linha só para pôr um botão no lugar não ajuda
		rows.forEach((r, i) => { r.extra = i >= shown; });
		return { ...g, rows, count: rows.length, more: rows.length - shown, open: expanded.has(g.id) };
	});
}

/** Botão "Mostrar mais": abre e fecha o resto do grupo sem redesenhar a ficha; `expanded` guarda a escolha entre desenhos. */
export function bindTurn(html, expanded) {
	for (const btn of html.querySelectorAll("[data-turn-more]")) {
		btn.addEventListener("click", (ev) => {
			ev.preventDefault();
			const group = btn.closest("[data-turn-group]");
			const open = group.classList.toggle("show-all");
			expanded[open ? "add" : "delete"](group.dataset.turnGroup);
			btn.setAttribute("aria-expanded", String(open));
			btn.querySelector("span").textContent = open ? "Mostrar menos" : btn.dataset.turnMore;
		});
	}
}
