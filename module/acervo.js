/**
 * Acervo de Magias — funções puras (sem Foundry), testadas em trpg-preview/test.
 * Dados: data/acervo-magias.json, gerado por trpg-preview/tools/build-acervo.mjs a partir de
 * github.com/RoenMidnight/grimorio-trpg (MIT). Texto das magias © Jambô Editora — uso pessoal na mesa.
 */
import { parseAbilityDamage } from "./dano-habilidade.js";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Filtra as magias do acervo.
 * @param {object[]} spells
 * @param {{text?:string, circle?:string|number, list?:string, book?:string, descriptor?:string}} q
 * @returns {object[]}
 */
/** Texto de busca de cada magia (nome + descritor + texto inteiro sem tags), calculado uma vez. */
const HAY = new WeakMap();
function haystack(s) {
	let h = HAY.get(s);
	if (h == null) {
		const texto = String(s.html ?? s.summary ?? "").replace(/<[^>]*>/g, " ");
		h = norm(`${s.name ?? ""} ${s.descriptor ?? ""} ${texto}`);
		HAY.set(s, h);
	}
	return h;
}

export function filterAcervo(spells, q = {}) {
	const words = norm(q.text).split(/\s+/).filter(Boolean);
	const circle = q.circle === "" || q.circle == null ? null : Number(q.circle);
	return spells.filter((s) => {
		const oneList = q.list && q.list !== "all";
		if (oneList && s.lists?.[q.list] == null) return false;
		// Com uma lista escolhida, o círculo é o dessa lista (Arcanas + 2º não mostra "Arcana 4 · Divina 2")
		if (circle != null && !(oneList ? s.lists?.[q.list] === circle : Object.values(s.lists ?? {}).includes(circle))) return false;
		if (q.book && s.book !== q.book) return false;
		if (q.descriptor && !norm(s.descriptor ?? "").split(/[,/]\s*/).map((d) => d.trim()).includes(norm(q.descriptor))) return false;
		if (words.length) {
			const hay = haystack(s);
			if (!words.every((w) => hay.includes(w))) return false;
		}
		return true;
	});
}

/** Rótulo curto do tipo/círculo: "Arcana 3", "Arcana 2 · Divina 3". */
export function acervoCircleLabel(s) {
	const parts = [];
	if (s.lists?.arcana != null) parts.push(`Arcana ${s.lists.arcana}`);
	if (s.lists?.divina != null) parts.push(`Divina ${s.lists.divina}`);
	return parts.join(" · ");
}

/**
 * Dados do Item (type "spell") criado na ficha a partir de uma magia do acervo.
 * Alcance/alvo/duração vão também no texto, como no livro; os campos estruturados são o melhor esforço.
 * @param {object} s  magia do acervo
 * @param {object} [opts]
 * @param {string} [opts.img]
 * @param {"arcana"|"divina"} [opts.prefer]  qual círculo usar quando a magia é das duas listas
 */
/**
 * Tipo de ação e dano tirados do texto da magia (melhor esforço; o jogador pode ajustar na ficha):
 * raio / "ataque de toque à distância" → rsak (BBA + Des); "ataque de toque corpo-a-corpo" → msak;
 * com teste de resistência → save. Dano: primeiro "XdY pontos de dano" que não seja "por nível".
 */
export function acervoAction(s) {
	const txt = String(s.html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
	let actionType = "";
	if (/Efeito:\s*raio\b|ataque de toque à distância/i.test(txt)) actionType = "rsak";
	else if (/ataque de toque corpo.a.corpo|toque desarmado/i.test(txt)) actionType = "msak";
	else if (s.saveAbility) actionType = "save";
	// Cura: "recupera 1d8+1 pontos de vida" → ação de cura com a fórmula
	const heal = txt.match(/recupera\s+(\d+d\d+(?:\s*\+\s*\d+)?|\d+)\s+pontos de vida/i);
	if (!actionType && heal) return { actionType: "heal", damage: heal[1].replace(/\s+/g, ""), damageType: "healing" };
	const m = txt.match(/(\d+d\d+(?:\s*\+\s*\d+)?)\s+pontos de dano(?!\s+(?:por|a cada))/i);
	const scaled = m && /^\s*(?:por|a cada)\s/i.test(txt.slice(m.index + m[1].length).replace(/^\s*pontos de dano/i, ""));
	// Só magias ofensivas (ataque ou teste) ganham dano: em reforços ("Arma Elemental +2d6") o dado é da arma, não da magia
	return { actionType, damage: actionType && m && !scaled ? m[1].replace(/\s+/g, "") : "" };
}

/** Marca das magias importadas já com os efeitos do livro: nelas, campo vazio é escolha do jogador. Subir se os dados mudarem. */
export const ACERVO_REV = 1;

export function acervoItemData(s, { img, prefer } = {}) {
	const level = prefer && s.lists?.[prefer] != null ? s.lists[prefer] : s.level;
	const act = acervoAction(s);
	// effect: conferido no texto do livro (trpg-preview/tools/efeitos-magias.mjs); sem ele, o melhor esforço pelo texto
	const e = s.effect ?? null;
	const range = e?.range ?? s.rangeData;
	const duration = e?.duration ?? s.durationData;
	const activation = e?.activation ?? s.activation;
	const hazard = e?.hazard ?? (e?.attr ? { ...(e.save && e.onSave !== "half" ? { save: e.save } : {}), fail: { ability: parseAbilityDamage(e.attr) }, ...(/\((?!tempor)/.test(e.attr) ? { when: e.attr.match(/\(([^)]*)\)/)[1] } : {}) } : null);
	const parts = e ? e.damage ?? [] : act.damage ? [[act.damage, act.damageType ?? acervoDamageType(s, act.damage)]] : [];
	const save = e?.save ?? s.saveAbility ?? "";
	const actionType = e?.action === "none" ? "" : e?.action || act.actionType || (save ? "save" : "");
	const area = e?.area;
	const data = {
		name: s.name,
		type: "spell",
		system: {
			level,
			spellList: prefer || s.spellList,
			actionType,
			damage: { parts: structuredClone(parts), versatile: e?.alt?.formula ?? "" },
			formula: "",
			chatFlavor: e?.note ?? "",
			target: { value: area?.value ?? null, width: area?.width ?? null, units: area ? "m" : "", type: area?.type ?? "" },
			school: s.school || "",
			source: s.source || "",
			description: { value: s.html || "", chat: "", unidentified: "" },
			activation: { type: activation?.type || "", cost: activation?.cost ?? 0, condition: "" },
			duration: { value: duration?.value ?? null, units: duration?.units || "" },
			range: { value: range?.value ?? null, long: null, units: range?.units || "" },
			save: { ability: save, dc: null, scaling: "spell" },
			...(e?.crit ? { critical: { threshold: e.crit, multiplier: 2 } } : {}),
		},
		flags: { trpg: {
			acervoId: s.id,
			acervoRev: ACERVO_REV,
			...(s.schools?.length > 1 ? { schools: s.schools } : {}),
			...(e?.onSave ? { saveEffect: e.onSave } : {}),
			...(e?.dot ? { dot: { ...e.dot } } : {}),
			...(e?.buff ? { buff: structuredClone(e.buff) } : {}),
			...(hazard ? { hazard } : {}),
			...(e?.summon ? { summon: structuredClone(e.summon) } : {}),
			...(e?.cleanse ? { cleanse: structuredClone(e.cleanse) } : {}),
			...(e?.conc ? { concentration: true } : {}),
			...(e?.drain ? { drain: e.drain } : {}),
			...(e?.active ? { active: { ...e.active } } : {}),
			...(e?.alt ? { altLabel: e.alt.label } : {}),
		} },
	};
	if (img) data.img = img;
	return data;
}

/** Campos mecânicos que "Atualizar do Acervo" pode corrigir (nome, texto, círculo e preparação ficam como estão). */
const UPDATE_PATHS = [
	"system.actionType", "system.damage.parts", "system.formula", "system.chatFlavor", "system.save.ability",
	"system.target.type", "system.target.value", "system.target.width", "system.target.units",
	"system.range.value", "system.range.units", "system.duration.value", "system.duration.units",
	"system.activation.type", "system.activation.cost", "system.critical.threshold",
	"system.damage.versatile", "flags.trpg.saveEffect", "flags.trpg.drain", "flags.trpg.buff", "flags.trpg.concentration", "flags.trpg.dot", "flags.trpg.active", "flags.trpg.altLabel", "flags.trpg.summon",
];
const at = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);
const blank = (v) => v === undefined || v === null || v === "" || v === 0 || (Array.isArray(v) && !v.length);
const same = (a, b) => (blank(a) && blank(b)) || JSON.stringify(a) === JSON.stringify(b);

/**
 * O que mudar numa magia que já está na ficha. Só mexe no campo vazio ou igual ao que o Acervo antigo gravava:
 * o que o jogador alterou à mão fica.
 * @param {{system:object, flags:object}} item  dados de origem da magia
 * @returns {object|null} atualização, ou null se já está em dia
 */
export function acervoUpdate(item, s) {
	if ((item.flags?.trpg?.acervoRev ?? 0) >= ACERVO_REV) return null; // importada em dia: o que difere é do jogador
	const fresh = acervoItemData(s);
	const before = acervoItemData({ ...s, effect: undefined });
	const out = {};
	for (const path of UPDATE_PATHS) {
		const cur = at(item, path);
		const want = at(fresh, path);
		if (same(cur, want)) continue;
		if (!blank(cur) && !same(cur, at(before, path))) continue; // mudado pelo jogador
		if (want === undefined) continue;
		out[path] = want;
	}
	return Object.keys(out).length ? { ...out, "flags.trpg.acervoRev": ACERVO_REV } : null;
}

/** Acha a magia do livro de um item: pelo id gravado ou, nas antigas, pelo nome. Magia montada pelo mestre não é do livro. */
export function acervoMatcher(spells) {
	const byId = new Map(spells.map((s) => [s.id, s]));
	const byName = new Map(spells.map((s) => [norm(s.name).trim(), s]));
	return (item) => {
		const t = item.flags?.trpg ?? {};
		return byId.get(t.acervoId) ?? (t.montada ? null : byName.get(norm(item.name).trim()) ?? null);
	};
}

/** Ícone do core do Foundry por descritor (evita arte de terceiros). */
export function acervoIcon(s) {
	const d = norm(s.descriptor ?? "");
	if (/fogo/.test(d)) return "icons/svg/fire.svg";
	if (/frio|agua/.test(d)) return "icons/svg/frozen.svg";
	if (/eletric/.test(d)) return "icons/svg/lightning.svg";
	if (/cura/.test(d)) return "icons/svg/heal.svg";
	if (/luz/.test(d)) return "icons/svg/sun.svg";
	if (/escurid|necro|\bmal\b/.test(d)) return "icons/svg/skull.svg";
	if (/medo|encant/.test(d)) return "icons/svg/daze.svg";
	if (/ilus/.test(d)) return "icons/svg/invisible.svg";
	if (/abjur|protec/.test(d)) return "icons/svg/shield.svg";
	if (/adivinh/.test(d)) return "icons/svg/eye.svg";
	return "icons/svg/book.svg";
}

/**
 * Liga busca, filtros, abrir detalhes e "Adicionar" no HTML da janela (templates/apps/spell-compendium.html).
 * Só DOM, sem Foundry: a ficha real e o preview usam a mesma função.
 * @param {HTMLElement} root
 * @param {{spells:object[], total:number, onAdd:(spell:object, prefer?:string, button:HTMLElement)=>any}} opts
 */
export function bindAcervoUI(root, { spells, total, onAdd }) {
	const byId = new Map(spells.map((s) => [s.id, s]));
	const q = { text: "", circle: "", list: "all", book: "", descriptor: "" };
	const rows = [...root.querySelectorAll("[data-acervo-id]")];
	const counter = root.querySelector("[data-acervo-count]");
	const empty = root.querySelector("[data-acervo-empty]");
	const apply = () => {
		const visible = new Set(filterAcervo(spells, q).map((s) => s.id));
		for (const r of rows) r.hidden = !visible.has(r.dataset.acervoId);
		if (counter) counter.textContent = `${visible.size} de ${total}`;
		if (empty) empty.hidden = visible.size > 0;
	};
	let timer;
	root.querySelector("[data-acervo-search]")?.addEventListener("input", (ev) => {
		clearTimeout(timer);
		timer = setTimeout(() => { q.text = ev.target.value; apply(); }, 120);
	});
	for (const sel of root.querySelectorAll("[data-acervo-filter]")) {
		sel.addEventListener("change", (ev) => { q[ev.target.dataset.acervoFilter] = ev.target.value; apply(); });
	}
	for (const btn of root.querySelectorAll("[data-acervo-list]")) {
		btn.addEventListener("click", () => {
			q.list = btn.dataset.acervoList;
			for (const b of root.querySelectorAll("[data-acervo-list]")) {
				b.classList.toggle("active", b === btn);
				b.setAttribute("aria-pressed", String(b === btn));
			}
			apply();
		});
	}
	// O texto completo só entra no DOM quando a linha é aberta (são ~1 MB de texto no total)
	for (const det of root.querySelectorAll("details.trpg-acervo-row")) {
		det.addEventListener("toggle", () => {
			const body = det.querySelector(".trpg-acervo-text");
			if (det.open && body && !body.dataset.loaded) {
				body.innerHTML = byId.get(det.dataset.acervoId)?.html ?? "";
				body.dataset.loaded = "1";
			}
		});
	}
	for (const btn of root.querySelectorAll("[data-acervo-add]")) {
		btn.addEventListener("click", async (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			const s = byId.get(btn.dataset.acervoAdd);
			if (!s || btn.disabled) return;
			btn.disabled = true; // clique duplo não cria duas cópias
			try {
				// Só marca "✓ Na ficha" se a magia foi mesmo criada (onAdd devolve false em falha/sem permissão)
				const ok = await onAdd?.(s, btn.dataset.prefer || undefined, btn);
				if (ok !== false) btn.closest("[data-acervo-id]")?.classList.add("owned");
			} finally {
				btn.disabled = false;
			}
		});
	}
	apply();
	return { apply, query: q };
}

/** Contexto do template (usado pela janela e pelo preview). */
export function acervoContext(data, ownedKeys = new Set()) {
	const books = [...new Set(data.spells.map((s) => s.book))].sort();
	const descriptors = [...new Set(data.spells.flatMap((s) => String(s.descriptor ?? "").split(/[,/]\s*/).map((d) => d.trim().toLowerCase())).filter(Boolean))].sort();
	return {
		total: data.total,
		origem: data.origem,
		books,
		descriptors,
		circles: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
		spells: data.spells.map((s) => ({
			...s,
			circleLabel: acervoCircleLabel(s),
			owned: ownedKeys.has(s.id) || ownedKeys.has(s.name),
			both: s.lists?.arcana != null && s.lists?.divina != null,
		})),
	};
}

/** Tipo de dano pela escola/descritor da magia (fogo, frio, eletricidade…); vazio se não for energia. */
export function acervoDamageType(s, dice = "") {
	// 1º: o texto logo depois dos dados ("6d8 pontos de dano de essência")
	const WORDS = [["fogo", "fire"], ["frio", "cold"], ["eletric", "lightning"], ["acido", "acid"], ["sonic", "thunder"], ["essencia", "force"], ["energia negativa", "necrotic"], ["luz", "radiant"]];
	const txt = norm(String(s.html ?? s.summary ?? "").replace(/<[^>]*>/g, " "));
	const d = norm(String(dice ?? "")).split(/[\s+]/)[0];
	if (d) {
		const i = txt.indexOf(d);
		if (i >= 0) {
			const after = txt.slice(i, i + 80);
			const hit = WORDS.find(([w]) => after.includes(w));
			if (hit) return hit[1];
		}
	}
	const MAP = { fogo: "fire", frio: "cold", elet: "lightning", acid: "acid", sonic: "thunder", esse: "force", escuro: "necrotic" };
	for (const k of [s.school, ...(s.schools ?? [])]) if (MAP[k]) return MAP[k];
	return "";
}
