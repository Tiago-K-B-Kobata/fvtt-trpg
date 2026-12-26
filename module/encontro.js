/**
 * Encontro e XP (Básico p. 245): ND × 300, dividido igual entre quem participou; inimigo muito abaixo do grupo rende menos
 * ou nada, por uma tabela de % que o mestre muda (ajuste xpTable). Testado em trpg-preview/test/encontro.test.mjs.
 */
const num = (n) => Number(String(n ?? "").replace(",", ".")) || 0;
/** Níveis abaixo da média do grupo → % do XP. O livro: cheio até 4 abaixo, nada de 5 em diante. */
export const XP_TABLE = [100, 100, 100, 100, 100, 0];
/** "1/2" → 0.5 */
export const crOf = (t) => { const m = String(t ?? "").match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/); return m ? (Number(m[2]) ? Number(m[1]) / Number(m[2]) : 0) : Math.max(0, num(t)); };
export const crText = (n) => ({ 0.125: "1/8", 0.25: "1/4", 0.333: "1/3", 0.5: "1/2" })[Math.round(num(n) * 1000) / 1000] ?? String(num(n)).replace(".", ",");
/** "100,100,50,0" → tabela; texto ruim volta ao livro. */
export function readTable(text) {
	const l = String(text ?? "").split(/[,;\s]+/).filter(Boolean).map(Number);
	return l.length && l.every((n) => Number.isFinite(n) && n >= 0) ? l : XP_TABLE;
}

/**
 * @param {{name, cr, count, pct?:number}[]} foes  pct = ajuste do mestre para este inimigo (100 = normal)
 * @param {{level:number}[]} party  só quem participou
 */
export function encounter(foes, party, table = XP_TABLE) {
	const n = party.length;
	const level = n ? party.reduce((s, p) => s + num(p.level), 0) / n : 0;
	const rows = foes.map((f) => {
		const cr = crOf(f.cr);
		const below = Math.max(0, Math.floor(level - cr + 1e-9));
		const cut = table[Math.min(below, table.length - 1)] ?? 0;
		const pct = f.pct === undefined || f.pct === "" ? 100 : Math.max(0, num(f.pct));
		const count = Math.max(0, Math.floor(num(f.count)));
		return { ...f, cut, xp: Math.round(cr * 300 * count * (cut / 100) * (pct / 100)) };
	});
	const total = rows.reduce((s, r) => s + r.xp, 0);
	const power = foes.reduce((s, f) => s + crOf(f.cr) * Math.max(0, Math.floor(num(f.count))), 0);
	const top = Math.max(0, ...foes.map((f) => crOf(f.cr)));
	// Estimativa nossa: o livro só compara um inimigo com o grupo. Quatro personagens de nível N ≈ ND N
	const strength = level * (n / 4);
	const ratio = strength ? power / strength : 0;
	const danger = !n || !foes.length ? "" : top >= level + 5 || ratio > 2 ? "mortal" : ratio > 1.25 || top > level + 1 ? "difícil" : ratio > 0.6 ? "na medida" : "fácil";
	return { rows, total, each: n ? Math.floor(total / n) : 0, level, power, danger };
}
