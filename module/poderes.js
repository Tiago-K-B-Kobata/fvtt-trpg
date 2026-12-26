/**
 * Poderes dos itens mágicos (Básico p. 251–273): poções, pergaminhos, varinhas, cajados, acessórios e armas com poder próprio.
 * No item (flags.trpg): powers = [{ id, name, spell|effect|weapon|rod|tome|text, uses?, per?, dc?, self?, act?, consume? }],
 *   device ("pocao", "pergaminho", "varinha", "cajado", "uso"), pm = { value, max }, powerUse = { <id>: { used, max } }.
 * Usar monta a magia como item passageiro (não entra na ficha) e publica o cartão dela: os botões são os de sempre.
 */
import { acervoIcon, acervoItemData } from "./acervo.js";
import { actionCost, spendTurn } from "./acoes.js";
import { startActive } from "./active-spell.js";
import { spentOf } from "./desfazer.js";
import { expandClass, maxCircle } from "./livros.js";
import { startConcentration } from "./magia-ativa.js";
import { spellCost } from "./rules.js";

const num = (n) => Number(n) || 0;
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const area = (value) => ({ type: "radius", value });
const day = (uses) => ({ uses, per: "dia" });
const fear = { id: "medo", name: "Aura de medo", ...day(1), dc: 18, effect: { action: "save", save: "will", onSave: "negates", area: area(9), buff: { who: "alvo", harm: true, cond: ["abalado"], rounds: 10 } } };
/** Poderes de armadura e escudo da Forja que se ativam (p. 257–259). */
const FORGE_POWERS = {
	assustador: fear, assustadorEscudo: fear,
	cegante: { id: "cegar", name: "Lampejo cegante", ...day(2), dc: 14, effect: { action: "save", save: "reflex", onSave: "negates", area: area(6), buff: { who: "alvo", harm: true, cond: ["cego"], rounds: "1d4" } } },
	controlarMortosVivos: { id: "controlar", name: "Controlar Mortos-Vivos", ...day(1), spell: "controlar-mortos-vivos", dc: 20 },
	formaEterea: { id: "eterea", name: "Forma etérea", ...day(1), spell: "passeio-etereo", self: true },
	incandescente: { id: "chamas", name: "Entrar em chamas", ...day(1), self: true, effect: { buff: { who: "eu", rounds: 10, fx: [{ target: "re.fire", value: 10 }], note: "Quem ataca você corpo a corpo sofre 2d6+3 de fogo." } } },
	reflexao: { id: "refletir", name: "Refletir magia", ...day(1), spell: "reverter-magia", self: true, act: "free", note: "Reflete uma magia." },
};

/** Poderes que se usam: os do item pronto e os da Forja. */
export const itemPowers = (item) => [...(item?.flags?.trpg?.powers ?? []), ...(item?.flags?.trpg?.forged?.sel?.poderes ?? []).map((id) => FORGE_POWERS[id]).filter(Boolean)];

/** O que ainda dá para usar. @returns {{left:number, max:number, label:string, cost:number}} left Infinity = à vontade */
export function powerState(item, p) {
	const f = item.flags?.trpg ?? {};
	if (f.pm) {
		const cost = spellCost(p.level);
		const pm = num(f.pm.value);
		return { cost, max: num(f.pm.max), left: cost ? Math.floor(pm / cost) : pm > 0 ? Infinity : 0, label: cost ? `${cost} PM` : "Sem gasto" };
	}
	if (!p.uses) return { cost: 0, max: 0, left: item.type === "consumable" ? num(item.system.quantity) : Infinity, label: item.type === "consumable" ? "" : "À vontade" };
	const u = f.powerUse?.[p.id] ?? {};
	const max = num(u.max) || (typeof p.uses === "number" ? p.uses : NaN); // "1d4" por dia: rolado no primeiro uso
	const left = Number.isNaN(max) ? 1 : Math.max(0, max - num(u.used));
	const per = { dia: "hoje", total: "no total", "mês": "neste mês" }[p.per];
	return { cost: 0, max, left, label: Number.isNaN(max) ? `${p.uses} por dia` : `${left} de ${max} ${per}` };
}

/** Botões dos poderes na linha do Inventário. */
export const powerChips = (item) => (item?.flags?.trpg?.unknown ? [] : itemPowers(item).map((p) => { const s = powerState(item, p); return { id: p.id, name: p.name, label: s.label, spent: !s.left, armed: Boolean(p.rod && item.actor?.flags?.trpg?.rod?.uuid === item.uuid) }; }));

/** O que a linha do Inventário mostra a mais: poderes, "não identificado" e "sem efeito" (quinto item mágico). */
export function magicRow(item, live, isGM) {
	item.powers = powerChips(live);
	if (item.flags?.trpg?.unknown) { item.unknown = true; item.canIdentify = isGM; }
	const use = live?.actor?.magicUse;
	if (use?.over.has(item._id)) item.idle = `Você já usa ${use.max} itens mágicos entre armaduras, escudos e acessórios. Guarde um deles para este funcionar.`;
	if (item.flags?.trpg?.pm) item.pmLeft = `${item.flags.trpg.pm.value} de ${item.flags.trpg.pm.max} PM`;
}

/** Quem não sabe lançar a magia precisa de Identificar Magia CD 25 (pergaminho, varinha e cajado: p. 261–265). */
export function canCast(actor, p, spell, lib) {
	const want = p.list ? [p.list] : Object.keys(spell.lists ?? {});
	for (const i of actor.items ?? []) {
		const f = i.flags?.trpg ?? {};
		if (i.type === "spell" && !f.device?.power && (f.acervoId === spell.id || (num(i.system.level) >= num(p.level) && want.includes(i.system.spellList)))) return true;
		const cls = i.type === "class" && lib?.classes?.find((c) => c.id === f.livro?.id);
		if (!cls) continue;
		const magic = expandClass(cls, actor.flags?.trpg?.plan?.picks?.[cls.id] ?? {}).magic;
		if (magic && maxCircle(magic, parseInt(i.system.levels) || 1) >= num(p.level) && want.some((l) => (magic.lists ?? []).includes(l) && spell.lists?.[l] !== undefined)) return true;
	}
	return false;
}

/** Cinto do monge: o soco de um monge cinco níveis acima, ou de 5º nível para as outras classes (p. 268). */
function monkDice(actor) {
	const cls = [...(actor?.items ?? [])].find((i) => i.type === "class" && i.flags?.trpg?.livro?.id === "monge");
	const level = (cls ? parseInt(cls.system.levels) || 1 : 0) + 5;
	return [[20, "2d10"], [16, "2d8"], [12, "2d6"], [8, "1d10"], [4, "1d8"]].find(([at]) => level >= at)[1];
}

/** Dados do item passageiro que o cartão mostra. */
export function powerData(item, p, spell = null, { label = "" } = {}) {
	const f = item.flags?.trpg ?? {};
	const from = { item: item.name, uuid: item.uuid ?? null, power: p.id };
	const chatFlavor = [item.name, p.note ?? p.effect?.note, label].filter((t) => t && t !== p.name).join(". ");
	if (p.weapon) {
		const w = p.weapon;
		return {
			name: p.name, type: "weapon", img: item.img,
			system: { description: { value: `<p>${esc(item.name)}</p>`, chat: "", unidentified: "" }, chatFlavor, quantity: 1, equipped: true, proficient: true, weaponType: "natural", attackBonus: w.bonus ?? 0, actionType: w.range ? "rwak" : "mwak", damage: { parts: [[w.bonus ? `${w.dice} + ${w.bonus}` : w.monk ? monkDice(item.actor) : w.dice, w.type]], versatile: "" }, critical: { threshold: w.threshold ?? 20, multiplier: 2 }, range: { value: w.range ?? null, long: null, units: w.range ? "m" : "" }, activation: { type: "action", cost: 1, condition: "" } },
			flags: { trpg: { device: from, magic: { kind: "poder" }, ...(w.flat ? { autoDamage: false } : {}), ...(w.hazard ? { hazard: w.hazard } : {}) } },
		};
	}
	const src = spell ?? { id: `poder-${p.id}`, name: p.name, level: 0, lists: {}, summary: "", html: `<p>${esc(p.text ?? "")}</p>`, effect: p.effect ?? {} };
	const d = acervoItemData(src, { prefer: spell && p.list ? p.list : undefined, img: spell ? acervoIcon(spell) : item.img });
	if (spell) d.system.level = p.level ?? d.system.level;
	else { delete d.flags.trpg.acervoId; delete d.flags.trpg.acervoRev; }
	d.name = p.name;
	d.system.chatFlavor = [chatFlavor, spell?.effect?.note].filter(Boolean).join(". ");
	if (!spell) d.system.activation = { type: p.act ?? "action", cost: 1, condition: "" };
	// CD de item: 14 + nível da magia, ou a escrita nele. Cajado usa a de quem lança (p. 251)
	const flat = p.dc ?? (f.device === "cajado" ? null : 14 + num(d.system.level));
	if (flat !== null && d.system.save.ability) d.system.save = { ...d.system.save, dc: flat, scaling: "flat" };
	if (flat !== null && d.flags.trpg.hazard?.save) d.flags.trpg.hazard = { ...d.flags.trpg.hazard, dc: flat };
	const buff = d.flags.trpg.buff;
	if (buff && p.self && buff.who === "alvo" && !buff.harm) buff.who = "eu";
	if (buff && p.rounds) buff.rounds = p.rounds;
	d.flags.trpg.device = from;
	if (!spell || f.device === "pocao") d.flags.trpg.addHalfLevel = false; // o frasco não lança magia: vale o que está escrito
	return d;
}

const say = (actor, content) => foundry.documents.ChatMessage.create({ ...(actor.hasPlayerOwner ? {} : { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) }), speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), content });

/** O gasto deste uso: { updates, max }. Consumível some quando acaba. */
async function costOf(item, p) {
	const f = item.flags.trpg;
	if (f.pm) return { "flags.trpg.pm.value": num(f.pm.value) - spellCost(p.level) };
	const u = f.powerUse?.[p.id] ?? {};
	const max = num(u.max) || (typeof p.uses === "number" ? p.uses : p.uses ? (await new foundry.dice.Roll(p.uses).evaluate()).total : 0);
	const used = num(u.used) + 1;
	if (p.uses && !(item.type === "consumable" && used >= max)) return { [`flags.trpg.powerUse.${p.id}`]: { used, max } };
	if (item.type === "consumable" || p.consume) return { "system.quantity": num(item.system.quantity) - 1, ...(p.uses ? { [`flags.trpg.powerUse.${p.id}`]: { used: 0, max: 0 } } : {}) };
	return {};
}

/** Escolhe um dos poderes numa janelinha. Um só: usa direto. */
export async function choosePower(item, { usable = true } = {}) {
	const list = itemPowers(item);
	if (list.length < 2) return list[0] ?? null;
	const rows = list.map((p, i) => { const s = powerState(item, p); return `<label class="trpg-power-row${s.left ? "" : " is-spent"}"><input type="radio" name="power" value="${i}"${usable && !s.left ? " disabled" : ""}> <span>${esc(p.name)}</span> <small>${esc(s.label)}</small></label>`; });
	const first = list.findIndex((p) => !usable || powerState(item, p).left);
	const pm = item.flags.trpg.pm;
	const n = await foundry.applications.api.DialogV2.prompt({
		window: { title: item.name, icon: "fas fa-wand-sparkles" }, classes: ["dnd5e", "trpg-config-app", "trpg-power-app"], position: { width: 380 }, rejectClose: false,
		content: `${pm ? `<p>Restam <strong>${num(pm.value)} de ${num(pm.max)} PM</strong>.</p>` : ""}<div class="trpg-power-list">${rows.map((r, i) => (i === Math.max(0, first) ? r.replace('name="power"', 'name="power" checked') : r)).join("")}</div>`,
		ok: { label: "Usar", icon: "fas fa-wand-sparkles", callback: (_e, b) => b.form.elements.power.value },
	});
	return n === null || n === undefined || n === "" ? null : list[Number(n)];
}

/** Usa um poder do item. @returns {Promise<object|null>} a mensagem do cartão, ou null se não usou */
export async function usePower(item, id = null) {
	const actor = item.actor;
	const warn = (t) => { ui.notifications.warn(t); return null; };
	if (!actor?.isOwner) return null;
	const f = item.flags?.trpg ?? {};
	if (item.type !== "consumable" && item.system.equipped === false) return warn(`Ponha ${item.name} em uso antes.`);
	if (actor.magicUse?.over.has(item.id)) return warn(`${item.name} está sem efeito: você já usa ${actor.magicUse.max} itens mágicos.`);
	const p = id ? itemPowers(item).find((x) => x.id === id) : await choosePower(item);
	if (!p) return null;
	if (powerState(item, p).left < 1) return warn(f.pm ? `${item.name}: não há PM para ${p.name}.` : `${item.name}: sem usos de ${p.name} ${p.per === "dia" ? "hoje" : "restantes"}.`);
	if (p.rod) return armRod(item, p);
	if (p.tome) return readTome(item, p);
	const { loadLibrary } = await import("./apps/wizard.js");
	const lib = p.spell || f.device ? await loadLibrary() : null;
	const spell = p.spell ? lib.spells.find((s) => s.id === p.spell) : null;
	if (p.spell && !spell) return warn(`${item.name}: magia não encontrada no Acervo.`);
	if (["pergaminho", "varinha", "cajado"].includes(f.device) && !canCast(actor, p, spell, lib)) {
		const roll = await actor.rollSkill("ide", { targetValue: 25 });
		if (!roll) return null;
		if (roll.total < 25) { await say(actor, `<p><i class="fas fa-book" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> não conseguiu ativar ${esc(item.name)} (Identificar Magia CD 25). Nada foi gasto.</p>`); return null; }
	}
	let power = p;
	if (f.device === "pocao" && !p.oil) {
		// Beber, ou dar a quem está marcado (inconsciente: ação completa)
		const other = [...(game.user?.targets ?? [])].filter((t) => t.actor && t.actor.uuid !== actor.uuid);
		if (!other.length) power = { ...p, self: true };
	}
	let spent = null;
	let label = "";
	const { withSpendLock } = await import("./item/entity.js"); // aqui para não fechar um círculo de importações
	await withSpendLock(actor, async () => {
		if (item.id && !actor.items.get(item.id)) return; // o clique anterior já gastou o último
		if (powerState(item, p).left < 1) return;
		const updates = await costOf(item, p);
		spent = spentOf(item, updates);
		const gone = updates["system.quantity"] === 0;
		if (Object.keys(updates).length) await item.update(updates);
		if (!gone) label = f.pm ? `Restam ${num(item.flags.trpg.pm.value)} de ${num(item.flags.trpg.pm.max)} PM` : p.uses ? powerState(item, p).label : "";
		if (gone) { spent = []; if (item.type !== "weapon" || !item.system.quantity) await item.delete(); }
	});
	if (!spent) return null;
	const temp = new CONFIG.Item.documentClass({ ...powerData(item, power, spell, { label }), _id: foundry.utils.randomID() }, { parent: actor });
	temp.prepareFinalAttributes?.();
	const act = p.act ?? (spell ? "action" : temp.system.activation?.type);
	if (!p.weapon) await spendTurn(actor, actionCost(act)).catch((err) => console.error(err));
	if (temp.flags.trpg.active) await startActive(temp);
	await startConcentration(temp);
	if (temp.hasAreaTarget) void game.trpg?.canvas?.AbilityTemplate?.place(temp);
	return temp.displayCard({ spent });
}

/* ---- Bastão metamágico: arma o efeito, e a próxima magia que couber o leva sem PM a mais ---- */

async function armRod(item, p) {
	const actor = item.actor;
	const now = actor.flags?.trpg?.rod;
	const same = now?.uuid === item.uuid;
	await actor.update({ "flags.trpg.rod": same ? null : { meta: p.rod, max: p.max, uuid: item.uuid, power: p.id, name: item.name } });
	ui.notifications.info(same ? `${item.name}: desligado, nada foi gasto.` : `${item.name}: a próxima magia de até ${p.max}º nível ganha ${p.rod}. Use de novo para desistir.`);
	return null;
}

/** Ao lançar: a magia leva a metamagia do bastão armado; sem bastão, perde a do lançamento anterior. Devolve o gasto. */
export async function takeRod(spell) {
	const actor = spell.actor;
	const rod = actor?.flags?.trpg?.rod;
	const fits = rod && num(spell.system.level) <= num(rod.max);
	if (!fits) { if (spell.flags?.trpg?.rod) await spell.update({ "flags.trpg.rod": null }); return []; }
	const item = [...actor.items].find((i) => i.uuid === rod.uuid);
	const p = item && itemPowers(item).find((x) => x.id === rod.power);
	await actor.update({ "flags.trpg.rod": null });
	if (!p || powerState(item, p).left < 1) { if (spell.flags?.trpg?.rod) await spell.update({ "flags.trpg.rod": null }); return []; } // bastão sumiu ou sem carga: não herda a do lançamento anterior
	const updates = await costOf(item, p);
	const spent = spentOf(item, updates);
	await item.update(updates);
	await spell.update({ "flags.trpg.rod": rod.meta });
	return spent;
}

/** A magia não saiu (cancelou, faltou PM ou cópia): o bastão recupera a carga e continua armado. */
export async function returnRod(spell, rod, spent) {
	if (!spent?.length) return;
	const item = [...spell.actor.items].find((i) => i.uuid === rod.uuid);
	if (item) await item.update(Object.fromEntries(spent.map((e) => [e.path, "delta" in e ? num(foundry.utils.getProperty(item, e.path)) + e.delta : e.before])));
	await spell.update({ "flags.trpg.rod": null });
	if (!spell.actor.flags?.trpg?.rod) await spell.actor.update({ "flags.trpg.rod": rod }); // armou outro nesse meio-tempo: fica o novo
}

/* ---- Manuais e tomos: no máximo +5 por habilidade somando todos os livros (p. 270) ---- */

async function readTome(item, p) {
	const actor = item.actor;
	const [[key, n]] = Object.entries(p.tome);
	const had = [...actor.items].reduce((s, i) => s + num(i.flags?.trpg?.tome?.[key]), 0);
	const gain = Math.min(n, 5 - had);
	if (gain <= 0) { ui.notifications.warn("Você já ganhou +5 nesta habilidade com livros: este não ajuda mais."); return null; }
	const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: `Terminar ${item.name}?` }, classes: ["dnd5e", "trpg-config-app"], content: `<p>Depois de uma semana de leitura, a ficha ganha <strong>+${gain}</strong> permanente e o livro perde a magia.</p>`, yes: { label: "Terminar a leitura" }, no: { label: "Cancelar", default: true }, rejectClose: false });
	if (ok !== true) return null;
	await actor.createEmbeddedDocuments("Item", [{ name: `Leitura: ${item.name}`, type: "feat", img: "icons/svg/book.svg", system: { description: { value: `<p>+${gain} permanente, ganho com ${esc(item.name)}.</p>`, chat: "", unidentified: "" }, source: item.system.source }, flags: { trpg: { tome: { [key]: gain }, fx: [{ target: key, value: gain }] } } }]);
	const left = num(item.system.quantity) - 1;
	await (left > 0 ? item.update({ "system.quantity": left }) : item.delete());
	return say(actor, `<p><i class="fas fa-book-open" aria-hidden="true"></i> <strong>${esc(actor.name)}</strong> terminou ${esc(item.name)}: +${gain} permanente.</p>`);
}

/* ---- Descanso e Medalhão de Lena ---- */

/** Novo dia: voltam os usos diários. */
export async function restPowers(actor) {
	const updates = [];
	for (const i of actor.items ?? []) {
		const back = itemPowers(i).filter((p) => p.per === "dia" && i.flags.trpg.powerUse?.[p.id]?.used);
		if (back.length) updates.push({ _id: i.id, ...Object.fromEntries(back.map((p) => [`flags.trpg.powerUse.${p.id}`, { used: 0, max: 0 }])) });
	}
	if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
}

/** Caiu a 0 PV ou menos com um item que cura sozinho: cura na hora e gasta o uso. */
export async function dropGuard(actor) {
	for (const i of [...(actor.items ?? [])]) {
		const id = i.flags?.trpg?.onDrop;
		const p = id && i.system.equipped && !actor.magicUse?.over.has(i.id) && itemPowers(i).find((x) => x.id === id);
		if (!p || powerState(i, p).left < 1 || num(actor.system.attributes.hp.value) > 0) continue;
		await i.update(await costOf(i, p));
		const n = num(p.effect.damage[0][0]);
		await actor.applyDamage(n, -1);
		await say(actor, `<p><i class="fas fa-heart-pulse" aria-hidden="true"></i> <strong>${esc(i.name)}</strong> cura <strong>${n} PV</strong> de ${esc(actor.name)}.</p>`);
	}
}

/** Avisos no resultado do ataque: o que a arma faz e a mesa decide (Vorpal, Espada drenante…). */
export function hitNotes(item, { crit = false, d20 = 0 } = {}) {
	const f = item?.flags?.trpg ?? {};
	const has = (p) => (f.forged?.sel?.poderes ?? []).includes(p);
	return [
		f.hitNote, crit && f.onCrit,
		d20 === 20 && has("vorpal") && "Vorpal: decepa a cabeça. A maioria das criaturas morre na hora.",
		has("rompimento") && `Rompimento: morto-vivo faz Vontade CD ${10 + Math.floor(num(item.actor?.system?.details?.level) / 2)} ou é destruído.`,
		has("armazenarEnergia") && "Armazenar magia: a magia guardada pode ser solta agora.",
	].filter(Boolean).join(" ");
}

const BURST = { explosaoCongelante: "cold", explosaoEletrica: "lightning", explosaoFlamejante: "fire", trovejante: "thunder" };
/** Dados que só saem no crítico: 1d10 com arma x2, 2d10 com x3, 3d10 com x4 ou mais (p. 254). */
export const critDice = (powers = [], multiplier = 2) => powers.filter((p) => BURST[p]).map((p) => [`${Math.min(3, Math.max(1, num(multiplier) - 1))}d10`, BURST[p]]);
