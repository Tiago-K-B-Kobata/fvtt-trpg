/**
 * O que a posição dos tokens diz antes do ataque: flanco, distância e alvo em corpo a corpo. Só sugere (marca a caixa);
 * quem ataca pode desmarcar. Regras puras em quadrados; testado em trpg-preview/test/posicao.test.mjs.
 * Caixa: { x, y, side } em quadrados.
 */
const num = (n) => Number(n) || 0;
/** Quadrados de distância entre as bordas (0 = encostados ou sobrepostos). Diagonal custa o dobro (p. 224). */
export function gap(a, b) {
	const d = (p, l, q, m) => Math.max(0, q - (p + l), p - (q + m));
	const dx = d(a.x, a.side, b.x, b.side), dy = d(a.y, a.side, b.y, b.side);
	return dx + dy;
}
/** Encostado (também na diagonal) ou dentro do alcance natural, em quadrados. */
export const reaches = (a, b, reach = 1) => { const d = (p, l, q, m) => Math.max(0, q - (p + l), p - (q + m)); return Math.max(d(a.x, a.side, b.x, b.side), d(a.y, a.side, b.y, b.side)) < reach; };
/** a e b em lados opostos do alvo: a linha entre os centros corta dois lados opostos dele (ou dois cantos opostos). */
export function opposite(a, b, t) {
	const c = (o) => [o.x + o.side / 2, o.y + o.side / 2];
	const [ax, ay] = c(a), [bx, by] = c(b);
	const x0 = t.x, x1 = t.x + t.side, y0 = t.y, y1 = t.y + t.side, e = 1e-6;
	const yAt = (x) => ay + ((by - ay) * (x - ax)) / (bx - ax), xAt = (y) => ax + ((bx - ax) * (y - ay)) / (by - ay);
	const inY = (y) => y >= y0 - e && y <= y1 + e, inX = (x) => x >= x0 - e && x <= x1 + e;
	const lr = (ax <= x0 && bx >= x1) || (bx <= x0 && ax >= x1), tb = (ay <= y0 && by >= y1) || (by <= y0 && ay >= y1);
	return (lr && inY(yAt(x0)) && inY(yAt(x1))) || (tb && inX(xAt(y0)) && inX(xAt(y1)));
}

/**
 * @param {object} me      { box, reach?, side } quem ataca (side = lado: disposição do token)
 * @param {object} target  { box, side, noFlank? }
 * @param {object[]} others  [{ box, side, reach?, able }] os outros tokens; able = pode agir (não caído inconsciente, etc.)
 * @returns {{flanking:boolean, engaged:boolean, squares:number}}  engaged = o alvo está em corpo a corpo com alguém do seu lado
 */
export function readPosition(me, target, others = []) {
	const friends = others.filter((o) => o.able !== false && o.side === me.side && me.side !== 0 && // neutro não é aliado de ninguém
		 reaches(o.box, target.box, num(o.reach) || 1));
	return {
		flanking: !target.noFlank && reaches(me.box, target.box, num(me.reach) || 1) && friends.some((o) => opposite(me.box, o.box, target.box)),
		engaged: friends.length > 0,
		squares: gap(me.box, target.box) + 1,
	};
}

const OUT = ["inconsciente", "paralisado", "atordoado", "indefeso", "pasmo", "fascinado"];
/** Lê a cena. null se não há token de quem ataca ou um só alvo marcado. */
export function scenePosition(actor, targets) {
	const mine = actor?.token?.object ?? actor?.getActiveTokens?.()[0];
	const grid = globalThis.canvas?.scene?.grid;
	if (!mine?.document || targets?.length !== 1 || !(grid?.size > 0) || !targets[0].document) return null;
	const box = (t) => ({ x: t.document.x / grid.size, y: t.document.y / grid.size, side: Math.max(1, num(t.document.width)) });
	const reach = (a) => 1 + num(a?.bookEffects?.sum?.(["reach"]).total) / 1.5 + (["lg", "huge", "grg", "colossal"].includes(a?.system?.traits?.size) && a?.flags?.trpg?.reach !== "comprido" ? { lg: 1, huge: 2, grg: 3, colossal: 5 }[a.system.traits.size] : 0);
	const t = targets[0];
	const others = (canvas.tokens?.placeables ?? []).filter((o) => o !== mine && o !== t && o.actor && o.document && !o.document.hidden).map((o) => ({ box: box(o), side: o.document.disposition, reach: reach(o.actor), able: !OUT.some((id) => o.actor.statuses?.has?.(id)) && num(o.actor.system?.attributes?.hp?.value) > 0 }));
	const p = readPosition({ box: box(mine), side: mine.document.disposition, reach: reach(actor) }, { box: box(t), side: t.document.disposition, noFlank: Boolean(t.actor?.bookEffects?.active?.(["imm.flanco"])?.length) || [...(t.actor?.items ?? [])].some((i) => /^esquiva sobrenatural aprimorada/i.test(i.name)) }, others);
	return { ...p, meters: p.squares * (num(grid.distance) || 1.5) };
}
