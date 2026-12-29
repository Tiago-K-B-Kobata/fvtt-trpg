import { enhanceA11y } from "../a11y.js";
import { heirs } from "../bau.js";
import { moneyText } from "../diario.js";
import { bindJourney, emptyJourney } from "../jornada-ui.js";
import { DEFAULT_EVENTS, LIVING, WEATHER, payFrom, readEvents, rollEvent, rollWeather, travel } from "../jornada.js";
import { packNow, vault } from "../notas-mestre.js";

const { ApplicationV2 } = foundry.applications.api;
const ID = "trpg-journey";
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
/** O ajuste do mundo chega a todos: nele só vai o que a ficha usa. Eventos, resultados e testes ficam no compêndio do mestre. */
const SHARED = ["weather", "active", "region", "km", "done", "rough", "road", "run", "lost", "day"], VAULT = "jornadaDoMestre0";
let secret = {}; // o que o compêndio do mestre tinha na última leitura
export const load = () => ({ ...emptyJourney(), ...(game.settings.get("trpg", "journey") ?? {}), ...(game.settings.get("trpg", "journeyNotes") ?? {}), ...secret });
/** Lê do compêndio, que é o mesmo para todos os mestres. */
export async function refresh() { const raw = (await packNow()?.getDocument(VAULT))?.flags?.trpg?.journey; secret = raw ? JSON.parse(raw) : {}; }
export async function save(j) {
	const shared = Object.fromEntries(Object.entries(j).filter(([k]) => SHARED.includes(k))), mine = Object.fromEntries(Object.entries(j).filter(([k]) => !SHARED.includes(k)));
	const pack = packNow() ?? (await vault()), doc = await pack.getDocument(VAULT), journey = JSON.stringify(mine);
	if (doc) await doc.update({ "flags.trpg.journey": journey }); else await (CONFIG.JournalEntry?.documentClass ?? foundry.documents.JournalEntry).createDocuments([{ _id: VAULT, name: "Jornada (não apagar)", flags: { trpg: { journey } } }], { pack: pack.collection, keepId: true });
	secret = mine;
	return game.settings.set("trpg", "journey", shared); // por último: se o compêndio falhar, nada se perde
}
const say = (content, whisper = false) => foundry.documents.ChatMessage.create({ speaker: { alias: "Jornada" }, content, ...(whisper ? { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) } : {}) });
const d100 = async () => (await new foundry.dice.Roll("1d100").evaluate()).total;
const worth = (c = {}) => (Number(c.pp) || 0) * 1000 + (Number(c.gp) || 0) * 100 + (Number(c.sp) || 0) * 10 + (Number(c.cp) || 0);
const speedOf = (a) => Number(a.system.attributes.movement?.walk) || 9;

/** Jornada (só o mestre): game.trpg.openJourney() ou o botão na aba Atores. */
export default class Journey extends ApplicationV2 {
	static DEFAULT_OPTIONS = { id: ID, classes: ["dnd5e", "trpg-config-app", "trpg-hazards-app", "trpg-journey-app"], window: { title: "Jornada", icon: "fas fa-route", resizable: true }, position: { width: 640, height: 660 } };
	static async open() { if (!game.user.isGM) return null; await refresh(); return (foundry.applications.instances?.get(ID) ?? new Journey()).render({ force: true }); }
	async _renderHTML() { return ""; }
	_replaceHTML(_r, content) { if (!content.firstElementChild) content.innerHTML = '<div class="trpg-hz trpg-jo"></div>'; }
	_onFirstRender(context, options) {
		super._onFirstRender?.(context, options);
		const party = () => heirs().map((a) => ({ uuid: a.uuid, name: a.name, speed: speedOf(a), living: a.flags?.trpg?.living ?? "", money: moneyText(worth(a.system.currency)) }));
		this.view = bindJourney(this.element.querySelector(".trpg-jo"), () => ({ journey: load(), party: party() }), {
			defaultEvents: DEFAULT_EVENTS, save,
			weather: async (j) => { const weather = rollWeather(j.region, await d100()); return { ...j, weather, active: j.active && WEATHER[weather].fx.length > 0 }; },
			day: async (j) => {
				const speed = Math.min(...party().map((p) => p.speed), Infinity);
				const w = WEATHER[j.weather];
				const step = Math.min(j.km - j.done, travel({ speed: Number.isFinite(speed) ? speed : 9, rough: j.rough, badWeather: w.bad, run: j.run }).perDay);
				const done = j.lost ? j.done : j.done + step; // perdidos andam ao acaso
				const next = rollWeather(j.region, await d100());
				const last = rollEvent(readEvents(j.events), () => CONFIG.Dice.randomUniform?.() ?? Math.random())?.text ?? "";
				await say(`<p><strong>Dia ${j.day} de viagem.</strong> ${w.name}. ${j.lost ? "O grupo andou o dia todo sem se aproximar." : `${Math.round(step * 10) / 10} km percorridos${done >= j.km ? ": chegaram!" : `, faltam ${Math.round((j.km - done) * 10) / 10} km.`}`}</p>`);
				if (last) await say(`<p><strong>Evento do dia ${j.day}:</strong> ${esc(last)}</p><p>Amanhã: ${WEATHER[next].name}.</p>`, true);
				return { ...j, done, day: j.day + 1, last, lost: j.lost ? j.lost + 1 : 0, weather: next, active: j.active && WEATHER[next].fx.length > 0 };
			},
			event: async (j) => { const last = rollEvent(readEvents(j.events), () => CONFIG.Dice.randomUniform?.() ?? Math.random())?.text ?? ""; if (last) await say(`<p><strong>Evento:</strong> ${esc(last)}</p>`, true); return { ...j, last }; },
			tell: (text) => say(`<p>${esc(text)}</p>`),
			living: async (uuid, id) => { const a = await fromUuid(uuid); await a.update({ "flags.trpg.living": id }); },
			month: async () => {
				const paid = [], broke = [];
				for (const a of heirs()) {
					const l = LIVING[a.flags?.trpg?.living];
					if (!l) continue;
					const left = payFrom(a.system.currency, l.cost);
					if (!left) { broke.push(`${a.name} (${l.name}, ${l.cost} TO)`); continue; }
					await a.update({ "system.currency": left });
					paid.push(`${a.name}: ${l.name}, ${l.cost} TO`);
				}
				if (paid.length) await say(`<p><strong>Custo de vida do mês.</strong></p><ul>${paid.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`);
				if (broke.length) ui.notifications.warn(`Sem dinheiro para o mês: ${broke.join(", ")}. Nada foi cobrado deles.`, { permanent: true });
			},
			done: (t, state) => say(`<p><strong>${esc(t.name || "Tarefa")}:</strong> ${state === "sucesso" ? `conseguiram, com ${t.ok} sucessos e ${t.bad} ${t.bad === 1 ? "falha" : "falhas"}.` : "três falhas. Falha total."}</p>`),
		});
		this._hooks = [Hooks.on("trpgJourney", () => this.view.refresh()), Hooks.on("updateActor", () => this.view.refresh())];
		queueMicrotask(() => enhanceA11y(this.element));
	}
	_onClose(options) { super._onClose?.(options); Hooks.off("trpgJourney", this._hooks?.[0]); Hooks.off("updateActor", this._hooks?.[1]); }
}
