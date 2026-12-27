// Every book loaded the way the game loads it, plus a stand-in sheet that computes creature numbers.
import fs from "node:fs";
import { Actor5e, deepMerge, systemFor, template } from "./fake-foundry.mjs";
import { live } from "./ficha.mjs";
import { prepareLibrary } from "../../module/assistente.js";
const json = (p) => JSON.parse(fs.readFileSync(new URL(`../../data/${p}`, import.meta.url), "utf8")), read = (f) => json(`livros/${f}.json`);
Object.getPrototypeOf(Actor5e.prototype).prepareData = () => {};
export const lib = prepareLibrary({ ...read("basico-racas"), ...read("basico-classes"), ...read("basico-talentos"), gear: read("basico-itens"), allies: read("basico-aliados"), hazards: read("basico-perigos"), treasure: read("basico-tesouro"), creatures: read("basico-criaturas").creatures, more: ["compilado-talentos", "classes-prestigio", "classes-novas", "racas-outros", "itens-outros", "bestiario-2"].map(read), forge: json("forja.json"), spells: json("acervo-magias.json").spells });
export const draft = (d) => { const a = live({ type: "npc", effects: d.effects, system: deepMerge(systemFor("npc", template.Actor), structuredClone(d.system)), flags: structuredClone(d.flags), items: d.items.map((i, n) => ({ ...structuredClone(i), flags: { trpg: structuredClone(i.flags?.trpg ?? {}) }, _id: `i${n}` })) }); a.prepareData(); return a; };
