/** O que o grupo sabe de cada criatura. Puro, sem Foundry. O revelado vira texto num ajuste público; o resto fica com o mestre. */
import { ABILITY, attackText } from "./criaturas.js";
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`), num = (n) => Number(n) || 0;
const TYPES = { animal: "Animal", construto: "Construto", espirito: "Espírito", humanoid: "Humanoide", monstro: "Monstro", mortoVivo: "Morto-vivo" };
const metres = (n) => `${String(n).replace(".", ",")}m`;
/** Cada caixa que o mestre pode marcar. get devolve texto, ou vazio quando a criatura não tem aquilo. */
export const SECTIONS = [
	["kind", "Tipo e perigo", (c) => `${TYPES[c.type] ?? "Criatura"}, ND ${c.crLabel}`],
	["ac", "Classe de armadura", (c) => `CA ${c.ac}`],
	["hp", "Pontos de vida", (c) => `${c.hp} PV`],
	["saves", "Resistências", (c) => `Fortitude ${signed(c.saves.fortitude)}, Reflexos ${signed(c.saves.reflex)}, Vontade ${signed(c.saves.will)}`],
	["attacks", "Ataques", (c) => c.attacks.map(attackText).join("; ")],
	["weak", "Fraquezas", (c) => (c.weak ? `Vulnerável a ${c.weak}` : "")],
	["guard", "Defesas", (c) => [c.rd && `redução de dano ${c.rd}`, c.re && `resistência a ${c.re}`, c.immune && `imune a ${c.immune}`, c.fastHeal && `cura acelerada ${c.fastHeal}`, c.rm && `resistência a magia +${c.rm}`, c.incorporeal && "incorpóreo"].filter(Boolean).join("; ")],
	["move", "Movimento e sentidos", (c) => [c.speed.walk && `anda ${metres(c.speed.walk)}`, c.speed.fly && `voa ${metres(c.speed.fly)}`, c.speed.swim && `nada ${metres(c.speed.swim)}`, c.senses].filter(Boolean).join("; ")],
];
export const factsOf = (c) => [...SECTIONS.map(([id, label, get]) => ({ id, label, text: get(c) })), ...(c.specials ?? []).filter((s) => s.name && s.text).map((s, i) => ({ id: `sp-${i}-${s.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "")}`, label: s.name, text: s.text }))].filter((f) => f.text);
/** Uma chave por espécie: o que descobriram do ogro vale para o próximo ogro. Variação (ogro vampiro) e NPC contam à parte. */
export const keyOf = (c) => (c.key ? c.key : `${c.book ?? "basico"}:${String(c.id).includes("~") ? c.id.replace(/-\d+$/, "") : c.id}`).replace(/\./g, "_");
const strip = (h) => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
/** Ficha no mesmo formato das criaturas dos livros, com os números de agora. */
export function creatureFromActor(a, attackOf, damageOf) {
	const s = a.system, f = a.flags?.trpg ?? {}, feats = a.items.filter((i) => i.type === "feat" && !/^Usar (Arm|Escudo)/.test(i.name) && !/^(Armadura natural|Ajuste da CA)$/.test(i.name)), cr = s.details.cr ?? f.npc?.cr ?? s.details.level ?? 1;
	return { id: f.creature?.id ?? a.id, book: f.creature?.book, ...(f.creature ? {} : { key: `ficha:${a.id}` }), name: a.name, img: a.img, type: s.details.type?.value || (a.type === "character" ? "humanoid" : "monstro"), crLabel: cr > 0 && cr < 1 ? `1/${Math.round(1 / cr)}` : String(cr), level: num(s.details.level), ac: s.attributes.ac.value, hp: s.attributes.hp.max,
		saves: Object.fromEntries(["fortitude", "reflex", "will"].map((k) => [k, num(s.saves[k].save)])), speed: s.attributes.movement ?? {}, senses: [s.attributes.senses?.darkvision ? "visão no escuro" : "", s.attributes.senses?.special].filter(Boolean).join(", "),
		attacks: a.items.filter((i) => i.type === "weapon" && i.system.equipped !== false).map((i) => ({ name: i.name, bonus: num(attackOf(i)), dice: /^\d+d\d+/.exec(i.system.damage?.parts?.[0]?.[0] ?? "")?.[0] ?? "", flat: num(damageOf(i)) })), rd: f.rd, re: f.re, fastHeal: f.fastHeal, weak: s.traits?.dv?.custom, immune: [s.traits?.di?.custom, s.traits?.ci?.custom].filter(Boolean).join(", "), specials: feats.map((i) => ({ name: i.name, text: strip(i.system.description?.value) })) };
}
/** Teste de Conhecimento (Básico, Identificar criatura): CD 10 + nível; falha por 5 ou mais engana. */
export function identify(total, level) { const dc = 10 + num(level), by = num(total) - dc; return { dc, result: by >= 0 ? "ok" : by <= -5 ? "wrong" : "fail" }; }
/** Pista falsa plausível para o mestre editar: nunca algo que por acaso seja verdade. */
export function falseClue(c, rnd = Math.random) {
	const all = `${c.weak ?? ""} ${c.re ?? ""} ${c.immune ?? ""}`.toLowerCase(), not = ["fogo", "frio", "ácido", "eletricidade"].filter((e) => !String(c.weak ?? "").toLowerCase().includes(e)), e = not[Math.floor(rnd() * not.length)] ?? "luz", el = e === "eletricidade" ? "a eletricidade" : `o ${e}`;
	const list = [`${c.name}: dizem que ${el} é a fraqueza dele.`, ...(all.includes("medo") ? [] : [`${c.name}: foge ao ouvir metal batendo.`]), `${c.name}: só ataca quem se mexe. Parado, você está seguro.`]; return list[Math.floor(rnd() * list.length)];
}
/** Junta o que foi marcado ao que o grupo já sabe; desmarcar esquece. Sem nenhuma informação, a criatura sai do livro do grupo. */
export function learn(known, c, ids, { name = c.name, look = "", now = Date.now(), key = keyOf(c) } = {}) {
	const old = known[key]?.facts ?? {}, here = factsOf(c), listed = new Set(here.map((f) => f.id));
	// O já revelado fica como foi (a ficha pode estar com efeito agora), e o que esta tela não lista não se perde
	const facts = { ...Object.fromEntries(Object.entries(old).filter(([id]) => !listed.has(id))), ...Object.fromEntries(here.filter((f) => ids.includes(f.id)).map((f) => [f.id, old[f.id] ?? { label: f.label, text: f.text }])) }, next = { ...known }; // key: código sem pista do que a criatura é, porque este ajuste chega a todos
	if (!ids.includes("name") && !look && !Object.keys(facts).length) { delete next[key]; return next; }
	next[key] = { name: ids.includes("name") ? name.trim() || c.name : "Criatura desconhecida", named: ids.includes("name"), ...(ids.includes("name") && c.img ? { img: c.img } : {}), look: look.trim().slice(0, 600), facts, t: now }; return next;
}
export { ABILITY };
