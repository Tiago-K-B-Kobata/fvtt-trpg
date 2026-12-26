const get = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);

/** Caminhos folha de um objeto ({a:{b:1}} → "a.b"); aceita também chaves já com pontos. */
function leaves(obj, prefix = "") {
	return Object.entries(obj ?? {}).flatMap(([k, v]) =>
		v && typeof v === "object" && !Array.isArray(v) ? leaves(v, `${prefix}${k}.`) : [`${prefix}${k}`]
	);
}

/**
 * A ficha envia o formulário inteiro a cada alteração. Campo mudado por efeito ativo aparece já com o efeito somado:
 * se o jogador não mexeu nele, sai do envio (senão o bônus temporário seria gravado como valor base).
 * @param {object} data       dados do formulário (expandidos); alterado no lugar
 * @param {object} overrides  actor.overrides
 * @param {object} prepared   ator preparado (o que a ficha mostra)
 */
export function dropUntouchedOverrides(data, overrides, prepared) {
	for (const path of leaves(overrides)) {
		const keys = path.split(".");
		const last = keys.pop();
		const holder = keys.length ? get(data, keys.join(".")) : data;
		if (!holder || typeof holder !== "object" || !(last in holder)) continue;
		if (String(holder[last] ?? "") === String(get(prepared, path) ?? "")) delete holder[last];
	}
	return data;
}

const VITALS = { hp: ["hp", "hp.level"], mp: ["mp"] };
/**
 * PV e PM máximos na ficha: jogando aparece o total; editando, só o valor gravado (o resto vem dos talentos e itens).
 * @returns {{hp: {shown, extra: number, hint: string}, mp: {shown, extra: number, hint: string}}}
 */
export function vitalInputs(actor, playing) {
	return Object.fromEntries(Object.entries(VITALS).map(([k, targets]) => {
		const pool = actor.system.attributes[k] ?? {};
		const from = pool.extra ? [...new Set(targets.flatMap((t) => actor.explainBonus([t]).map((p) => p.source)))].join(", ") : "";
		const cut = pool.conLoss ?? 0;
		const why = [pool.extra ? `${pool.extra < 0 ? "−" : "+"} ${Math.abs(pool.extra)} de ${from}` : "", cut ? `− ${cut} da Constituição perdida` : ""].filter(Boolean).join(" ");
		return [k, { shown: playing || !why ? pool.max : pool.base, extra: (pool.extra ?? 0) - cut, hint: why ? `${pool.base} na ficha ${why}` : "" }];
	}));
}

/** Jogando, o máximo na tela é o total calculado: nunca volta para a ficha como valor gravado. */
export function dropVitalTotals(data, actor, playing) {
	if (playing) for (const k of Object.keys(VITALS)) delete data?.system?.attributes?.[k]?.max;
	return data;
}
