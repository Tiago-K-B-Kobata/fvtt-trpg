import { withHouse } from "../casa.js";
import { speak } from "../midia.js";
import { enhanceA11y } from "../a11y.js";
import { bindWizard } from "../assistente-ui.js";
import { prepareLibrary, summarize } from "../assistente.js";
import { applyPlan, readPlan } from "../ficha-itens.js";
import { cartItems, cartTotal, moneyFields, shopCatalog } from "../loja.js";
import { MAX_LEVEL, planState, withoutLastLevel } from "../plano-ficha.js";
import { loadAcervo } from "./spell-compendium.js";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let LIBRARY = null;
let READY = null;
/** Os livros já carregados, ou null (e começa a carregar; `then` avisa quando chegarem). */
export function peekLibrary(then) {
	if (!READY) loadLibrary().then(() => then?.(), (err) => console.error("TRPG | livros", err));
	return READY;
}
/** Livros além do Básico. O mestre liga e desliga cada um (Automações → Livros da mesa). */
export const BOOKS = [{ id: "talentos", file: "compilado-talentos", setting: "bookTalentos" }, { id: "prestigio", file: "classes-prestigio", setting: "bookPrestigio" }, { id: "classes", file: "classes-novas", setting: "bookClasses" }, { id: "racas", file: "racas-outros", setting: "bookRacas" }, { id: "bestiario2", file: "bestiario-2", setting: "bookBestiario2" }, { id: "itens", file: "itens-outros", setting: "bookItens" }];
const allowed = (b) => { try { return game.settings.get("trpg", b.setting) !== false; } catch { return true; } };
/** Junta o livro da casa (Oficina do mestre); refeito só quando ele muda. */
let HOUSED = null;
function housed(lib) {
	let raw = null;
	try { raw = game.settings.get("trpg", "houseBook"); } catch { /* ajuste ainda não registrado */ }
	const key = JSON.stringify(raw ?? {});
	if (HOUSED?.key !== key || HOUSED.from !== lib) HOUSED = { key, from: lib, lib: withHouse(lib, raw, { gm: Boolean(game.user?.isGM) }) };
	HOUSED.lib.off = lib.off;
	try { HOUSED.lib.drawbacks = Number(game.settings.get("trpg", "drawbacks")) || 0; } catch { /* ajuste ainda não registrado */ }
	return HOUSED.lib;
}
/** Só os livros, sem o que é da casa (a Oficina copia daqui). */
export const baseLibrary = async () => { await loadLibrary(); return LIBRARY; };
/** Livros + Forja + Acervo, carregados uma vez por sessão. Se um arquivo falhar, a próxima abertura tenta de novo. */
export function loadLibrary() {
	const json = async (path) => {
		const res = await fetch(`systems/${game.system.id}/data/${path}`);
		if (!res.ok) throw new Error(`não foi possível carregar ${path} (${res.status})`);
		return res.json();
	};
	LIBRARY ??= Promise.all([json("livros/basico-racas.json"), json("livros/basico-classes.json"), json("livros/basico-talentos.json"), json("livros/basico-itens.json"), json("livros/basico-aliados.json"), json("livros/basico-perigos.json"), json("livros/basico-tesouro.json"), json("livros/basico-criaturas.json"), Promise.all(BOOKS.map((b) => json(`livros/${b.file}.json`))), json("forja.json"), loadAcervo()])
		.then(([races, classes, feats, gear, allies, hazards, treasure, bestiary, more, forge, acervo]) => prepareLibrary({ ...races, ...classes, ...feats, gear, allies, hazards, treasure, creatures: bestiary.creatures, more, forge, spells: acervo.spells }))
		.catch((err) => { LIBRARY = null; throw err; });
	return LIBRARY.then((lib) => { lib.off = new Set(BOOKS.filter((b) => !allowed(b)).map((b) => b.id)); return (READY = housed(lib)); }); // o mestre escolhe os livros da mesa
}

/** O que a ficha pode fazer agora: criar, subir, desfazer. */
export function levelStatus(actor, isGM = game.user.isGM) {
	const plan = readPlan(actor);
	const level = Number(actor.system.details?.level) || 0;
	const xp = Number(actor.system.details?.xp?.value) || 0;
	const link = actor.flags?.trpg?.ally;
	if (link?.of) {
		// Aliado: sobe junto com o dono, sem XP próprio
		const owner = [...(game.actors ?? [])].find((a) => a.uuid === link.of)?.name ?? "o dono";
		const target = Number(link.level) || 0;
		const can = !!plan?.levels.length && level < MAX_LEVEL && (level < target || (isGM && !!link.manual));
		return { ally: { name: owner }, empty: false, byHand: false, next: level + 1, ready: level < target, canLevel: can, canGrant: false, canUndo: (plan?.levels.length ?? 0) > Math.max(1, plan?.adopted ?? 0), canRevert: false, reason: `${actor.name} sobe quando ${owner} sobe.` };
	}
	const need = CONFIG.TRPG.CHARACTER_EXP_LEVELS[level];
	const released = (Number(actor.flags?.trpg?.levelGrant) || 0) > level;
	const hasClass = actor.items.some((i) => i.type === "class");
	const canRise = !!plan?.levels.length && level < MAX_LEVEL;
	return {
		empty: !hasClass && !plan?.levels.length,
		byHand: hasClass && !plan?.levels.length,
		next: level + 1,
		ready: canRise && (released || (need !== undefined && xp >= need)),
		canLevel: canRise && (isGM || released || (need !== undefined && xp >= need)),
		canGrant: isGM && canRise && !released,
		canUndo: (plan?.levels.length ?? 0) > Math.max(1, plan?.adopted ?? 0),
		canRevert: !!plan?.adopted && plan.levels.length === plan.adopted && !!actor.flags?.trpg?.antesConversao,
		reason: !canRise ? "" : `Faltam ${Math.max(0, (need ?? 0) - xp).toLocaleString("pt-BR")} XP para o ${level + 1}º nível, ou o mestre libera.`,
	};
}

/** Assistente de criar personagem ou subir de nível, dentro de uma janela do Foundry. */
export default class CharacterWizard extends HandlebarsApplicationMixin(ApplicationV2) {
	constructor(actor, mode, options = {}) {
		super(options);
		this.actor = actor;
		this.mode = mode;
		this._opened = JSON.stringify(readPlan(actor) ?? null);
	}

	static DEFAULT_OPTIONS = {
		classes: ["dnd5e", "trpg-forge", "trpg-wizard"],
		tag: "div",
		window: { title: "Assistente", icon: "fas fa-user-plus", resizable: true },
		position: { width: 1020, height: 720 },
	};

	static PARTS = { main: { template: "systems/trpg/templates/apps/wizard.html" } };

	get title() {
		return `${{ create: "Criar personagem", levelup: "Subir de nível", complete: "Completar escolhas" }[this.mode]} — ${this.actor.name}`;
	}

	async _prepareContext() {
		this.lib = await loadLibrary();
		return {};
	}

	_onRender(context, options) {
		super._onRender?.(context, options);
		const root = this.element.querySelector(".trpg-wz-root");
		this.wizard = bindWizard(root, {
			lib: this.lib,
			mode: this.mode,
			plan: this.mode === "create" ? null : readPlan(this.actor),
			name: this.actor.name,
			pick: this.pick,
			onRoll: () => this._rollAbilities(),
			onFinish: (result) => this._finish(result),
		});
		queueMicrotask(() => enhanceA11y(root));
	}

	/** 4d6 seis vezes, com os dados no chat para todos verem. */
	async _rollAbilities() {
		const rolls = [];
		for (let i = 0; i < 6; i++) rolls.push(await new foundry.dice.Roll("4d6kh3").evaluate());
		await foundry.documents.ChatMessage.create({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this.actor }), flavor: `${this.actor.name}: habilidades (4d6, tira o menor)`, rolls, content: `<p>${rolls.map((r) => `<strong>${r.total}</strong>`).join(", ")}</p>` });
		return rolls.map((r) => r.dice[0].results.map((d) => d.result));
	}

	async _finish({ plan, name, cart, money }) {
		const { actor, lib, mode } = this;
		// A ficha pode ter mudado com a janela aberta (outro nível, desfazer): não grava por cima
		const now = readPlan(actor)?.levels.length ?? 0;
		const expected = { create: 0, levelup: plan.levels.length - 1, complete: plan.levels.length }[mode];
		// Se a gravação anterior parou depois do plano, a nova tentativa continua dali
		const same = (p) => JSON.stringify(p ?? null) === JSON.stringify(plan);
		const resume = this._saved === JSON.stringify(plan) && same(readPlan(actor));
		if (!resume && (now !== expected || JSON.stringify(readPlan(actor) ?? null) !== this._opened)) return void ui.notifications.error("A ficha mudou enquanto a janela estava aberta. Feche e abra de novo.");
		if (!resume && mode === "levelup" && !levelStatus(actor).canLevel) return void ui.notifications.warn(levelStatus(actor).reason);
		try {
			const before = resume ? this._before : now ? planState(readPlan(actor), lib) : null;
			if (!resume || !this._done) { this._before = before; this._saved = JSON.stringify(plan); await applyPlan(actor, plan, lib); this._done = true; } // repetir aplicar só completa o que faltou
			if (mode === "create") {
				const catalog = shopCatalog(lib);
				const items = cartItems(cart, catalog, lib);
				if (this._bought) cart = this._bought; // já entregue: o troco é o desta compra
				else { if (items.length) await actor.createEmbeddedDocuments("Item", items, { trpgDiary: false }); this._bought = structuredClone(cart); }
				await actor.update({ name: name || actor.name, "prototypeToken.name": name || actor.name, ...moneyFields(cartTotal(cart, catalog, money, lib).left), "system.details.xp.value": Math.max(Number(actor.system.details.xp.value) || 0, CONFIG.TRPG.CHARACTER_EXP_LEVELS[plan.levels.length - 1] ?? 0) }, { trpgDiary: false });
			}
			// O recado no chat não pode desfazer a ficha pronta
			try { await this._announce(before, planState(plan, lib)); if (before) await speak(actor, "nivel"); } catch (err) { console.error("Assistente: recado no chat", err); }
			ui.notifications.info(mode === "create" ? `${actor.name} está pronto.` : `${actor.name}: ${plan.levels.length}º nível gravado.`);
			await this.close();
		} catch (err) {
			console.error("Assistente: não foi possível gravar", err);
			ui.notifications.error("Não foi possível gravar tudo. Nada do que você escolheu se perdeu: tente de novo com esta janela aberta (detalhes no console, F12).");
		}
	}

	/** Resumo para o mestre no chat. */
	async _announce(before, after) {
		const { numbers, news } = summarize(before ?? { ...after, level: 0, hp: 0, bab: 0, mp: {}, features: [], feats: [], skills: [], spells: [] }, after, this.lib);
		const classes = Object.entries(after.classes).map(([id, n]) => `${this.lib.classes.find((c) => c.id === id)?.name ?? id} ${n}`).join(" / ");
		await foundry.documents.ChatMessage.create({
			speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this.actor }),
			whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
			flavor: before ? `Subiu para o ${after.level}º nível` : "Personagem criado",
			content: `<div class="trpg-level-card"><p><strong>${esc(this.actor.name)}</strong> · ${esc(classes || "nível em branco")}</p><ul>${numbers.map((n) => `<li>${esc(n.label)}: ${before ? `${n.before} → ` : ""}<strong>${n.after}</strong></li>`).join("")}</ul>${news.length ? `<p>${news.map((n) => esc(n.name)).join(", ")}.</p>` : ""}</div>`,
		});
	}
}

/** Abre a janela do personagem; se já está aberta, traz para a frente sem perder o que foi escolhido. */
/** pick: { race, class } já escolhidos ao abrir (arrastados do compêndio). */
export async function openWizard(actor, mode, pick = null) {
	const id = `trpg-assistente-${actor.uuid.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
	const open = foundry.applications.instances?.get(id);
	if (open) {
		if (pick) { if (open.wizard) { if (open.wizard.take(pick) === false) ui.notifications.warn("O assistente aberto não aceita essa escolha agora. Termine ou feche a janela e solte de novo."); } else open.pick = { ...open.pick, ...pick }; }
		open.bringToFront?.(); return open;
	}
	if (mode === "levelup") {
		const s = levelStatus(actor);
		if (!s.canLevel) return void ui.notifications.warn(s.reason || "Esta ficha não pode subir de nível agora.");
	}
	try {
		await loadLibrary();
	} catch (err) {
		console.error("Assistente:", err);
		return void ui.notifications.error("Não foi possível carregar os dados dos livros (veja o console, F12).");
	}
	const app = new CharacterWizard(actor, mode, { id });
	app.pick = pick;
	return app.render({ force: true });
}

/** O mestre libera o próximo nível, mesmo sem XP. */
export async function grantLevel(actor) {
	const next = levelStatus(actor).next;
	await actor.update({ "flags.trpg.levelGrant": next });
	ui.notifications.info(`${actor.name} pode subir para o ${next}º nível.`);
}

/** Desfaz o último nível depois de mostrar o que sai. */
export async function undoLevel(actor) {
	const plan = readPlan(actor);
	if (!plan || plan.levels.length <= Math.max(1, plan.adopted ?? 0)) return false;
	const lib = await loadLibrary();
	const back = withoutLastLevel(plan);
	const [after, before] = [planState(back, lib), planState(plan, lib)];
	const { numbers } = summarize(before, after, lib);
	const { news } = summarize(after, before, lib);
	const ok = await DialogV2.confirm({
		window: { title: `Desfazer o ${plan.levels.length}º nível?`, icon: "fas fa-rotate-left" },
		classes: ["dnd5e", "trpg-config-app"],
		content: `<p>${numbers.map((n) => `${esc(n.label)}: ${n.before} → <strong>${n.after}</strong>`).join("<br>")}</p>${news.length ? `<p>Sai ou volta a ser como era: ${news.map((n) => esc(n.name)).join(", ")}.</p>` : ""}<p>O que você mudou à mão na ficha continua.</p>`,
		yes: { label: "Desfazer nível", icon: "fas fa-rotate-left" },
		no: { label: "Cancelar", icon: "fas fa-xmark", default: true },
		rejectClose: false,
	});
	if (ok !== true) return false;
	if (JSON.stringify(readPlan(actor)) !== JSON.stringify(plan)) { ui.notifications.warn("A ficha mudou enquanto a janela estava aberta. Confira e desfaça de novo."); return false; }
	await applyPlan(actor, back, lib);
	ui.notifications.info(`${actor.name} voltou ao ${back.levels.length}º nível.`);
	return true;
}
