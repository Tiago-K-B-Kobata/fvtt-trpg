/**
 * Baú do grupo: o tesouro que ninguém pegou ainda (ajuste do mundo `groupChest`), entrega aos personagens e identificação.
 * Só o mestre grava; o jogador vê e, se o mestre deixar (ajuste `chestFree`), pega e guarda por um pedido ao mestre conectado.
 * Item não identificado: os dados de verdade ficam num compêndio que só o mestre abre; a ficha do jogador recebe o disfarce.
 */
import { withSpendLock } from "./item/entity.js";
import { addCoins, coinText, coinTotal, disguise, entryItem, takeCoins } from "./tesouro.js";

const SOCKET = "system.trpg";
const PACK = "itens-nao-identificados";
const num = (n) => Number(n) || 0;
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const EMPTY = { coins: { pp: 0, gp: 0, sp: 0, cp: 0 }, items: [] };

export const chest = () => ({ ...structuredClone(EMPTY), ...structuredClone(game.settings.get("trpg", "groupChest") ?? {}) });
const save = (c) => game.settings.set("trpg", "groupChest", c);
export const chestFree = () => { try { return game.settings.get("trpg", "chestFree") === true; } catch { return false; } };
/** Uma mudança por vez: dois cliques não gravam por cima um do outro. */
const queue = {};
const locked = (fn) => withSpendLock(queue, fn);
/** Só avisa: a entrega já foi gravada, então falha aqui não vira erro dela. */
const say = async (content) => foundry.documents.ChatMessage.create({ speaker: { alias: "Baú do grupo" }, content: `<p><i class="fas fa-box-open" aria-hidden="true"></i> ${content}</p>` }).catch((err) => console.error("TRPG | aviso do baú", err));
/** Personagens que recebem: os dos jogadores. */
export const heirs = () => [...(game.actors ?? [])].filter((a) => a.type === "character" && a.hasPlayerOwner && !a.flags?.trpg?.ally?.of).sort((a, b) => a.name.localeCompare(b.name));

/* ---- Não identificados ---- */

async function secrets() {
	let pack = game.packs.get(`world.${PACK}`);
	if (!pack) {
		pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ name: PACK, label: "Itens não identificados (só o mestre)", type: "Item" });
		await pack.configure({ ownership: { GAMEMASTER: "OWNER", ASSISTANT: "OWNER", TRUSTED: "NONE", PLAYER: "NONE" } });
	}
	return pack;
}
/** Guarda o item verdadeiro com o mestre e devolve o disfarce. */
async function hide(data, lib, name = "") {
	const pack = await secrets();
	const [doc] = await CONFIG.Item.documentClass.createDocuments([data], { pack: pack.collection });
	const d = disguise(data, lib, name);
	d.flags.trpg.unknown = { id: doc.id };
	return d;
}
/** O segredo só sai do compêndio quando nenhuma parte da pilha aponta mais para ele. */
async function forget(id) {
	const uses = (d) => d?.flags?.trpg?.unknown?.id === id;
	const loose = [...(game.scenes ?? [])].flatMap((s) => [...s.tokens].filter((t) => !t.actorLink && t.delta?._source?.items?.length).map((t) => t.actor));
	if (!id || chest().items.some((x) => uses(x.data)) || [...game.actors, ...loose].some((a) => [...(a?.items ?? [])].some(uses))) return;
	await (await truth(id))?.delete();
}
async function truth(id) { return (await secrets()).getDocument(id); }
/** O que o item é de verdade, para o mestre espiar sem revelar. */
export const peek = async (data) => (await truth(data.flags?.trpg?.unknown?.id))?.name ?? "";

function restore(doc, now) {
	const real = doc.toObject();
	delete real._id;
	for (const k of ["folder", "sort", "ownership", "_stats"]) delete real[k];
	real.system.quantity = num(now.system.quantity) || 1;
	if (now.system.equipped !== undefined) real.system.equipped = now.system.equipped;
	return real;
}
/** Revela um item da ficha: troca o disfarce pelo verdadeiro. */
export async function identify(item) {
	if (!game.user.isGM) return null;
	const id = item.flags?.trpg?.unknown?.id;
	const doc = id && await truth(id);
	if (!doc) return void ui.notifications.warn("O item verdadeiro não está mais no compêndio do mestre.");
	const actor = item.actor;
	const real = restore(doc, item);
	const [shown] = await actor.createEmbeddedDocuments("Item", [real]);
	const old = item.name;
	try { await item.delete(); } catch (err) { await shown?.delete(); throw err; } // o disfarce ficou: o verdadeiro não pode ficar junto
	await forget(id);
	await say(`<strong>${esc(actor.name)}</strong> descobre: ${esc(old)} é <strong>${esc(real.name)}</strong>!`);
	return real;
}
export const identifyInChest = (id) => locked(async () => {
	const c = chest();
	const row = c.items.find((x) => x.id === id);
	const doc = row && await truth(row.data.flags?.trpg?.unknown?.id);
	if (!doc) return null;
	const old = row.data.name, secret = row.data.flags.trpg.unknown.id;
	row.data = restore(doc, row.data);
	await save(c);
	await forget(secret);
	await say(`O grupo descobre: ${esc(old)} é <strong>${esc(row.data.name)}</strong>!`);
	return row.data;
});

/* ---- Guardar e entregar (computador do mestre) ---- */

const sameItem = (a, b) => { const k = ({ system: { quantity, ...s }, ...d }) => JSON.stringify({ ...d, _id: 0, system: s }); return !a.flags?.trpg?.unknown && !b.flags?.trpg?.unknown && k(a) === k(b); };
function putItem(c, data) {
	const same = c.items.find((x) => sameItem(x.data, data));
	if (same) same.data.system.quantity = num(same.data.system.quantity) + num(data.system.quantity);
	else c.items.push({ id: foundry.utils.randomID(), data });
}

/** Entradas do sorteio (module/tesouro.js) para dentro do baú. `known: false` chega sem identificar. */
export const storeEntries = (entries, lib) => locked(async () => {
	const c = chest();
	for (const e of entries) {
		if (e.kind === "moeda") { c.coins = addCoins(c.coins, { [e.coin]: e.amount }); continue; }
		const data = entryItem(e, lib);
		putItem(c, e.known === false ? await hide(data, lib, e.alias) : data);
	}
	await save(c);
	return c;
});
export const setCoins = (coins) => locked(() => save({ ...chest(), coins: Object.fromEntries(Object.keys(EMPTY.coins).map((k) => [k, Math.max(0, Math.floor(num(coins[k])))])) }));
export const dropItem = (id) => locked(async () => {
	const c = chest();
	const row = c.items.find((x) => x.id === id);
	await save({ ...c, items: c.items.filter((x) => x.id !== id) });
	const secret = row?.data.flags?.trpg?.unknown?.id;
	await forget(secret);
});

/** Entrega `qty` unidades de um item a um personagem. */
export const giveItem = (id, uuid, qty = Infinity) => locked(async () => {
	const c = chest();
	const row = c.items.find((x) => x.id === id);
	const actor = await fromUuid(uuid);
	if (!row || !actor) return null;
	const have = num(row.data.system.quantity) || 1;
	const n = Math.max(1, Math.min(have, Math.floor(num(qty)) || have));
	const data = structuredClone(row.data);
	data.system.quantity = n;
	if (n >= have) c.items = c.items.filter((x) => x.id !== id);
	else row.data.system.quantity = have - n;
	await save(c); // antes de criar: se algo falhar, não sobra item em dobro
	try { await actor.createEmbeddedDocuments("Item", [data]); } catch (err) {
		const back = chest(), left = back.items.find((x) => x.id === id); // não chegou: volta para o baú
		if (left) left.data.system.quantity = num(left.data.system.quantity) + n; else back.items.push({ id, data });
		await save(back);
		throw err;
	}
	await say(`<strong>${esc(actor.name)}</strong> recebe ${n > 1 ? `${n}× ` : ""}${esc(data.name)}.`);
	return data;
});

/** Entrega moedas: [{ uuid, amount }] em TO. Nada sai se a soma passar do que há no baú. */
export const giveCoins = (shares) => locked(async () => {
	const list = shares.filter((s) => num(s.amount) > 0);
	const c = chest();
	const left = takeCoins(c.coins, list.reduce((s, x) => s + Math.round(num(x.amount) * 100), 0) / 100);
	if (!left) { ui.notifications.warn("A divisão passa do que há no baú."); return false; }
	if (!list.length) return false;
	const who = await Promise.all(list.map((s) => fromUuid(s.uuid)));
	if (who.some((a) => !a)) { ui.notifications.warn("Uma das fichas não existe mais. Nada foi dividido."); return false; }
	await save({ ...c, coins: left }); // sai do baú antes: uma falha no meio não cria moeda
	const got = [], missed = [];
	for (const [i, s] of list.entries()) {
		const actor = who[i];
		const t = Math.round(num(s.amount) * 100);
		const add = { pp: 0, gp: Math.floor(t / 100), sp: Math.floor((t % 100) / 10), cp: t % 10 };
		const now = addCoins(actor.system.currency, add);
		try { await actor.update(Object.fromEntries(Object.entries(now).filter(([k]) => add[k]).map(([k, v]) => [`system.currency.${k}`, v]))); } catch (err) {
			console.error("TRPG | divisão", err);
			missed.push(actor.name);
			const back = chest();
			await save({ ...back, coins: addCoins(back.coins, add) }); // a parte dele volta
			continue;
		}
		got.push(`<strong>${esc(actor.name)}</strong>: ${coinText(add)}`);
	}
	if (missed.length) ui.notifications.error(`Não consegui entregar a: ${missed.join(", ")}. A parte voltou para o baú.`);
	if (!got.length) return false;
	await say(`Divisão das moedas. ${got.join("; ")}.${coinTotal(chest().coins) ? ` Ficam no baú ${coinText(chest().coins)}.` : ""}`);
	return true;
});

/** Um item da ficha para o baú. */
export const depositItem = (item, qty = Infinity) => locked(async () => {
	const have = num(item.system.quantity) || 1;
	const n = Math.max(1, Math.min(have, Math.floor(num(qty)) || have));
	const data = item.toObject();
	delete data._id;
	data.system.quantity = n;
	if (data.system.equipped !== undefined) data.system.equipped = false;
	const c = chest(), before = structuredClone(c);
	putItem(c, data);
	await save(c);
	try { await (n >= have ? item.delete() : item.update({ "system.quantity": have - n })); } catch (err) { await save(before); throw err; } // não saiu da ficha: não fica em dobro
	await say(`<strong>${esc(item.actor?.name)}</strong> guarda ${n > 1 ? `${n}× ` : ""}${esc(data.name)}.`);
});

/** Outros jeitos de atacar com a mesma arma ("Pique (múltiplo)", "Arco Composto (Tiro Rápido) ×2") não são outra arma. */
export const weaponName = (name) => String(name).replace(/\s*(\((?:múltiplo|tiro [^)]*)\)|×\s*\d+)/gi, "").trim();
const weaponBase = (name) => weaponName(name).replace(/\s*\([^)]*\)/g, "").toLowerCase().replace(/s\b/g, "");
/** As cópias de cada arma de uma criatura do livro: [a que vale, ...as outras formas de atacar]. */
const sameWeapon = (actor, item) => (actor.flags?.trpg?.creature && item.type === "weapon" ? [...actor.items].filter((i) => i.type === "weapon" && i.system.weaponType !== "natural" && weaponBase(i.name) === weaponBase(item.name)) : [item]);
export const isSpareAttack = (actor, item) => sameWeapon(actor, item)[0] !== item;
/** Item mágico, pronto ou montado na Forja. */
export const isEnchanted = (d) => Boolean(d?.flags?.trpg?.magic || num(d?.flags?.trpg?.forged?.sel?.bonus) > 0 || d?.flags?.trpg?.forged?.sel?.poderes?.length);
/** Recolhe o que o mestre marcou de quem caiu: itens e moedas vão para o baú de uma vez. hide = mágicos chegam sem identificar. */
export const collectFrom = (actor, ids, { coins = true, hide: secret = true } = {}, lib = null) => locked(async () => {
	const items = ids.map((id) => actor.items.get(id)).filter((i) => i && !isSpareAttack(actor, i)), gone = [...new Set(items.flatMap((i) => sameWeapon(actor, i)))], purse = coins ? Object.fromEntries(Object.keys(EMPTY.coins).map((k) => [k, Math.max(0, num(actor.system.currency?.[k]))])) : EMPTY.coins;
	if (!items.length && !coinTotal(purse)) return false;
	const c = chest(), before = structuredClone(c), names = [], made = [];
	try {
		for (const item of items) {
			let data = item.toObject(); delete data._id; delete data.system.proficient; // quem receber usa a própria proficiência
			if (actor.flags?.trpg?.creature && data.type === "weapon") data.name = weaponName(data.name);
			if (data.system.equipped !== undefined) data.system.equipped = false;
			if (secret && isEnchanted(data) && !data.flags.trpg.unknown) { data = await hide(data, lib); made.push(data.flags.trpg.unknown.id); }
			names.push(`${num(data.system.quantity) > 1 ? `${num(data.system.quantity)}× ` : ""}${esc(data.name)}`);
			putItem(c, data);
		}
		c.coins = addCoins(c.coins, purse);
		await save(c);
		// Moedas antes dos itens: apagar os itens é o último passo, e de uma vez só
		if (coinTotal(purse)) await actor.update(Object.fromEntries(Object.keys(purse).map((k) => [`system.currency.${k}`, 0])));
		try { if (items.length) await actor.deleteEmbeddedDocuments("Item", gone.map((i) => i.id)); }
		catch (err) {
			if (coinTotal(purse)) await actor.update(Object.fromEntries(Object.entries(purse).map(([k, v]) => [`system.currency.${k}`, v]))).catch(() => { before.coins = addCoins(before.coins, purse); }); // não voltaram para a ficha: ficam no baú
			throw err;
		}
	} catch (err) { await save(before); for (const id of made) await forget(id); throw err; } // não saiu da ficha: não fica em dobro
	await say(`Recolhido de <strong>${esc(actor.name)}</strong>: ${[...names, ...(coinTotal(purse) ? [coinText(purse)] : [])].join(", ")}.`);
	return true;
});

/* ---- Pedidos do jogador ---- */

/** Recolher com dois mestres conectados: só o principal executa, para nada entrar em dobro. */
export async function askCollect(actor, ids, o = {}, lib = null) {
	const gm = game.users.activeGM; if (!gm || gm.isSelf) return collectFrom(actor, ids, o, lib);
	game.socket.emit(SOCKET, { type: "chest", op: "collect", uuid: actor.uuid, ids, o, userId: game.user.id }, { recipients: [gm.id] });
	return true;
}
/** Pegar ou guardar: o mestre faz direto; o jogador pede ao mestre conectado. */
export async function askChest(op, data) {
	if (game.user.isGM && (!game.users.activeGM || game.users.activeGM.isSelf)) return onChestSocket({ op, ...data, userId: game.user.id }); // com dois mestres, só o principal grava
	if (!game.user.isGM && !chestFree()) return void ui.notifications.warn("Quem entrega o que está no baú é o mestre.");
	const gm = game.users.activeGM;
	if (!gm) return void ui.notifications.warn("É preciso um mestre conectado para mexer no baú.");
	game.socket.emit(SOCKET, { type: "chest", op, ...data, userId: game.user.id }, { recipients: [gm.id] });
}
export async function onChestSocket({ op, id, uuid, qty, ids, o, userId }) {
	const user = game.users.get(userId);
	const doc = await fromUuid(uuid);
	if (op === "collect") return user?.isGM && doc ? collectFrom(doc, ids ?? [], o, await (await import("./apps/wizard.js")).loadLibrary()) : null;
	const actor = op === "deposit" ? doc?.actor : doc;
	if (!user || !actor || !(user.isGM || (chestFree() && actor.testUserPermission?.(user, "OWNER")))) return null;
	return op === "deposit" ? depositItem(doc, qty) : giveItem(id, uuid, qty);
}
