/**
 * O sistema funciona sem módulo nenhum. Se achar um ligado que faz a mesma coisa, conta ao mestre o que se repete e o que
 * desligar; quem escolhe é ele. Cada aviso pode ser dispensado e não volta.
 */
const KNOWN = {
	"midi-qol": { name: "Midi QOL", does: "aplica dano e testes sozinho, e foi feito para D&D 5e. Pode aplicar dano em dobro: desligue o módulo, ou use o modo Manual em Automações." },
	autoanimations: { name: "Automated Animations", does: "anima golpes e magias. As animações do sistema ficam desligadas enquanto ele estiver ativo." },
	"dae": { name: "Dynamic Active Effects", does: "muda como os efeitos somam na ficha. As contas do sistema já fazem isso." },
	"times-up": { name: "Times Up", does: "encerra efeitos com duração. O sistema já conta as rodadas." },
	"combat-utility-belt": { name: "Combat Utility Belt", does: "cuida de condições e de 0 PV. O sistema já faz os dois: desligue essas partes no módulo." },
	"dnd5e-custom-skills": { name: "Custom Skills 5e", does: "muda a lista de perícias, que aqui é a do livro." },
	"tidy5e-sheet": { name: "Tidy 5e Sheet", does: "troca a ficha por uma de D&D 5e, sem as regras de Tormenta." },
	"token-action-hud-dnd5e": { name: "Token Action HUD D&D 5e", does: "lê a ficha de D&D 5e e pode mostrar ações erradas." },
	"active-auras": { name: "Active Auras", does: "aplica auras. O sistema já faz: desligue “Auras pela distância” em Automações, ou o módulo." },
};
/** Módulos ligados que repetem o sistema. @param {{get:(id:string)=>any}} modules @param {string[]} quiet  já dispensados */
export const conflicts = (modules, quiet = []) => Object.entries(KNOWN).filter(([id]) => modules?.get?.(id)?.active && !quiet.includes(id)).map(([id, k]) => ({ id, ...k }));

/** Ao abrir o mundo, só para o mestre. */
export async function warnModules() {
	if (!game.user.isGM) return;
	const quiet = game.settings.get("trpg", "quietModules") ?? [];
	const list = conflicts(game.modules, quiet);
	if (!list.length) return;
	const esc = foundry.utils.escapeHTML;
	const ok = await foundry.applications.api.DialogV2.prompt({
		window: { title: "Módulos que fazem o mesmo que o sistema", icon: "fas fa-puzzle-piece" }, position: { width: 520 }, rejectClose: false,
		content: `<p>O sistema funciona sem módulos. Estes estão ligados e repetem algo:</p><ul>${list.map((m) => `<li><strong>${esc(m.name)}</strong> ${esc(m.does)}</li>`).join("")}</ul>`,
		ok: { label: "Entendi, não avisar de novo", icon: "fas fa-check" },
	});
	if (ok) await game.settings.set("trpg", "quietModules", [...new Set([...quiet, ...list.map((m) => m.id)])]);
}
