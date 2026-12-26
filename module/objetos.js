/**
 * Quebrar objetos (Básico p. 231): CA, RD e PV por tipo, dano que fica guardado no item e aviso de quebrado.
 * O mestre abre pelo menu do dano no chat ("Aplicar em um objeto…").
 */
import { SIZE_ORDER } from "./rules.js";
import { spentOf } from "./desfazer.js";

/** Exemplos da tabela do livro. A CA é a do objeto parado; em movimento soma 5. */
export const OBJECTS = [
	{ name: "Poção", ac: 13, rd: 0, hp: 1 }, { name: "Pergaminho", ac: 9, rd: 0, hp: 1 }, { name: "Corda", ac: 7, rd: 0, hp: 2 },
	{ name: "Carroça", ac: 3, rd: 5, hp: 60 }, { name: "Casebre", ac: 1, rd: 5, hp: 100 }, { name: "Celeiro", ac: 3, rd: 5, hp: 200 },
	{ name: "Outro objeto", ac: 5, rd: 5, hp: 10 },
];
const WOOD = /arco\b|besta\b|bord[ãa]o|clava|tacape|machadinha|azagaia|zarabatana|porrete|cajado|tollon|flecha|virote/i;

/** RD e PV de um item da ficha; null = não é coisa que se quebre com um golpe (talento, arma natural…). */
export function itemDurability(item, size = item.actor?.system?.traits?.size ?? "med") {
	const s = item.system ?? {};
	let out = null;
	if (item.type === "weapon" && s.weaponType !== "natural") {
		const material = String(item.flags?.trpg?.forged?.sel?.materialId ?? item.flags?.trpg?.forged?.sel?.material ?? "");
		out = { rd: WOOD.test(`${item.name} ${material}`) ? 5 : 10, hp: s.properties?.lgt ? 2 : s.properties?.two ? 10 : 5 };
	} else if (item.type === "equipment") {
		const type = s.armor?.type;
		if (type === "shield") out = /pesad|corpo/i.test(item.name) || (Number(s.armor?.value) || 0) >= 2 ? { rd: 10, hp: 20 } : { rd: 5, hp: 10 };
		else out = { light: { rd: 5, hp: 20 }, medium: { rd: 10, hp: 30 }, heavy: { rd: 10, hp: 40 } }[type] ?? null;
	}
	if (!out) return null;
	const steps = SIZE_ORDER.indexOf(size) - SIZE_ORDER.indexOf("med");
	return { rd: out.rd, hp: Math.max(1, Math.floor(out.hp * 2 ** (SIZE_ORDER.includes(size) ? steps : 0))) };
}

export function objectDamage({ total, rd = 0, hp, lost = 0, ignoresRd = false }) {
	const dealt = Math.min(Math.max(0, hp - lost), Math.max(0, total - (ignoresRd ? 0 : rd)));
	const now = lost + dealt;
	return { dealt, lost: now, left: hp - now, broken: now >= hp };
}

/** Selo do inventário: { label, broken } ou null se está inteiro. */
export function objectState(item) {
	const lost = Number(item.flags?.trpg?.objDamage) || 0;
	const max = lost && (Number(item.flags?.trpg?.objHp) || itemDurability(item)?.hp);
	if (!max) return null;
	return lost >= max ? { label: "Quebrada", broken: true } : { label: `${max - lost}/${max} PV`, broken: false };
}

/** Aplica o dano no item da ficha. Quebrado sai de uso. */
export async function breakItem(item, { total, rd, hp, ignoresRd = false }) {
	const r = objectDamage({ total, rd, hp, ignoresRd, lost: Number(item.flags?.trpg?.objDamage) || 0 });
	const updates = { "flags.trpg.objDamage": r.lost };
	const custom = itemDurability(item)?.hp === hp ? null : hp;
	if ((item.flags?.trpg?.objHp ?? null) !== custom) updates["flags.trpg.objHp"] = custom;
	if (r.broken && item.system?.equipped) updates["system.equipped"] = false;
	const spent = globalThis.foundry?.utils?.getProperty ? spentOf(item, updates) : [];
	if (r.dealt) await item.update(updates);
	return { ...r, updates, spent };
}

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

/** Janela do mestre: escolhe o objeto (itens do alvo marcado ou da tabela) e aplica o dano da mensagem. */
export async function damageObject(message) {
	const total = message.rolls?.[0]?.total ?? 0;
	const target = [...(game.user?.targets ?? [])].map((t) => t.actor).find(Boolean);
	const breaker = Boolean(foundry.documents.ChatMessage.getSpeakerActor?.(message.speaker)?.items?.some?.((i) => i.type === "feat" && /^separar aprimorado/i.test(i.name)));
	const items = [...(target?.items ?? [])].filter((i) => i.system?.equipped !== false).map((i) => ({ item: i, d: itemDurability(i) })).filter((x) => x.d);
	const options = [
		...items.map(({ item, d }) => ({ key: `i:${item.id}`, label: item.name, ...d, item })),
		...OBJECTS.map((o, i) => ({ key: `o:${i}`, label: `${o.name} (CA ${o.ac})`, ...o })),
	];
	const own = items.length ? `<optgroup label="De ${esc(target.name)}">${options.slice(0, items.length).map((o) => `<option value="${o.key}">${esc(o.label)}</option>`).join("")}</optgroup>` : "";
	const content = `<p class="hint">Dano rolado: <strong>${total}</strong>. ${items.length ? "" : "Marque um alvo (T) para ver os itens dele. "}Em movimento, a CA do objeto sobe 5.</p>
		<div class="form-group"><label>Objeto</label><div class="form-fields"><select name="key">${own}<optgroup label="Exemplos do livro">${options.slice(items.length).map((o) => `<option value="${o.key}">${esc(o.label)}</option>`).join("")}</optgroup></select></div></div>
		<div class="form-group"><label>RD e PV</label><div class="form-fields"><input type="number" name="rd" min="0" value="${options[0].rd}" aria-label="RD"><input type="number" name="hp" min="1" value="${options[0].hp}" aria-label="PV máximos"></div></div>
		<div class="form-group"><label for="trpg-obj-double">Dano dobrado</label><div class="form-fields"><input type="checkbox" id="trpg-obj-double" name="double"${breaker ? " checked" : ""}></div><p class="hint">Separar Aprimorado dobra o dano contra objetos.</p></div>`;
	const pick = await foundry.applications.api.DialogV2.prompt({
		window: { title: "Quebrar um objeto" }, classes: ["dnd5e", "trpg-config-app"], content, rejectClose: false,
		render: (_ev, dialog) => {
			const form = (dialog.element ?? dialog).querySelector("form") ?? dialog.element;
			form.querySelector("[name=key]").addEventListener("change", (ev) => { const o = options.find((x) => x.key === ev.target.value); form.querySelector("[name=rd]").value = o.rd; form.querySelector("[name=hp]").value = o.hp; });
		},
		ok: { label: "Aplicar", icon: "fas fa-hammer", callback: (_e, b) => ({ key: b.form.elements.key.value, rd: Number(b.form.elements.rd.value) || 0, hp: Math.max(1, Number(b.form.elements.hp.value) || 1), double: b.form.elements.double.checked }) },
	});
	if (!pick) return null;
	const o = options.find((x) => x.key === pick.key);
	const times = pick.double ? 2 : 1;
	const ignoresRd = Boolean(message.flags?.trpg?.attackInfo?.ignoresRd);
	const r = o.item ? await breakItem(o.item, { ...pick, total: total * times, ignoresRd }) : { ...objectDamage({ ...pick, total: total * times, ignoresRd }), spent: [] };
	const name = o.item ? `${o.item.name} de ${target.name}` : o.name;
	const text = r.broken ? "quebrou!" : r.dealt ? `levou ${r.dealt} de dano e ainda tem ${r.left} de ${pick.hp} PV.` : "nem arranhou: a RD segurou todo o dano.";
	return foundry.documents.ChatMessage.create({
		speaker: message.speaker, ...(r.dealt && r.spent.length ? { flags: { trpg: { spent: r.spent } } } : {}),
		content: `<div class="trpg-bleeding"><p><i class="fas fa-hammer" aria-hidden="true"></i> <strong>${esc(name)}</strong> ${text}</p>${r.dealt && r.spent.length ? `<button type="button" data-trpg-refund>Desfazer</button>` : ""}</div>`,
	});
}
