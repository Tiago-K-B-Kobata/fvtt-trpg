import { HP_MODES } from "./vida-token.js";
export function applyTrpgThemeSettings() {
	if (typeof document === "undefined" || !document.body) return;
	const theme = game.settings?.settings?.has("trpg.sheetTheme") ? game.settings.get("trpg", "sheetTheme") : "auto";
	const scale = game.settings?.settings?.has("trpg.fontScale") ? game.settings.get("trpg", "fontScale") : "normal";
	const idj = game.settings?.settings?.has("trpg.idjMode") ? game.settings.get("trpg", "idjMode") : false;
	document.body.dataset.trpgTheme = theme;
	document.body.dataset.trpgScale = scale;
	if (game.settings?.settings?.has("trpg.effects")) document.body.dataset.trpgFx = game.settings.get("trpg", "effects");
	document.body.classList.toggle("trpg-idj", Boolean(idj));
}

let WEATHER_KEY = "";
export const registerSystemSettings = function () {
	game.settings.register("trpg", "sheetTheme", {
		name: "SETTINGS.sheetThemeN",
		hint: "SETTINGS.sheetThemeL",
		scope: "client",
		config: true,
		default: "auto",
		type: String,
		choices: {
			auto: "SETTINGS.sheetThemeAuto",
			light: "SETTINGS.sheetThemeLight",
			dark: "SETTINGS.sheetThemeDark",
		},
		onChange: () => applyTrpgThemeSettings(),
	});

	game.settings.register("trpg", "fontScale", {
		name: "SETTINGS.fontScaleN",
		hint: "SETTINGS.fontScaleL",
		scope: "client",
		config: true,
		default: "normal",
		type: String,
		choices: {
			normal: "SETTINGS.fontScaleNormal",
			large: "SETTINGS.fontScaleLarge",
			xlarge: "SETTINGS.fontScaleXLarge",
		},
		onChange: () => applyTrpgThemeSettings(),
	});

	/**
	 * Track the system version upon which point a migration was last applied
	 */
	// Dano por turno (Flecha Ácida, Névoa Ácida…): rola sozinho; aplicar é um clique do mestre, ou automático
	game.settings.register("trpg", "dotAutoApply", {
		name: "SETTINGS.dotAutoApplyN",
		hint: "SETTINGS.dotAutoApplyL",
		scope: "world",
		config: true,
		default: false,
		type: Boolean,
	});

	game.settings.register("trpg", "systemMigrationVersion", {
		name: "System Migration Version",
		scope: "world",
		config: false,
		type: String,
		default: "",
	});

	// Números de cada personagem, para mostrar o que uma atualização mudou (module/copias.js)
	game.settings.register("trpg", "sheetNumbers", { scope: "world", config: false, type: Object, default: {} });

	/**
	 * Register resting variants
	 */
	// game.settings.register("trpg", "restVariant", {
	//   name: "SETTINGS.5eRestN",
	//   hint: "SETTINGS.5eRestL",
	//   scope: "world",
	//   config: true,
	//   default: "normal",
	//   type: String,
	//   choices: {
	//     "normal": "SETTINGS.5eRestPHB",
	//     "gritty": "SETTINGS.5eRestGritty",
	//     "epic": "SETTINGS.5eRestEpic",
	//   }
	// });

	/**
	 * Register diagonal movement rule setting
	 */
	// game.settings.register("trpg", "diagonalMovement", {
	//   name: "SETTINGS.5eDiagN",
	//   hint: "SETTINGS.5eDiagL",
	//   scope: "world",
	//   config: true,
	//   default: "MANH",
	//   type: String,
	//   choices: {
	// 		"MANH": "Manhattan",
	//     "555": "SETTINGS.5eDiagPHB",
	//     "5105": "SETTINGS.5eDiagDMG",
	//     "EUCL": "SETTINGS.5eDiagEuclidean",
	//   },
	//   onChange: rule => canvas.grid.diagonalRule = rule
	// });

	// Dano de arma automático (Tormenta RPG p. 223): soma ½ nível + For (corpo a corpo/arremesso)
	// ou ½ nível (disparo). Desligue se as armas da mesa já têm esses bônus digitados na fórmula.
	game.settings.register("trpg", "autoWeaponDamage", {
		name: "Dano de arma automático (½ nível + Força)",
		hint: "Soma ½ nível do personagem e o modificador de Força (corpo a corpo e arremesso) ou só ½ nível (disparo) ao dano das armas, como no livro (p. 223). Desligue se as fórmulas das armas já incluem esses bônus. Cada arma também pode desligar isso individualmente.",
		scope: "world",
		config: true,
		default: true,
		type: Boolean,
	});

	// Crítico: a mesa multiplica tudo (padrão). O livro (p. 223) multiplica os bônus mas não os dados extras.
	game.settings.register("trpg", "criticalMode", {
		name: "Dano crítico",
		hint: "Multiplicar tudo: dados e bônus da fórmula inteira (ex.: 1d8+5+1d6 ×2 = 2d8+10+2d6). Livro (p. 223): dado da arma e bônus multiplicam; dados extras (fogo, ataque furtivo…) não (2d8+10+1d6).",
		scope: "world",
		config: true,
		default: "all",
		type: String,
		choices: { all: "Multiplicar tudo", book: "Como no livro" },
	});

	game.settings.register("trpg", "idjMode", {
		name: "SETTINGS.idjModeN",
		hint: "SETTINGS.idjModeL",
		scope: "world",
		config: true,
		default: false,
		type: Boolean,
		onChange: () => applyTrpgThemeSettings(),
	});

	/**
	 * Register Initiative formula setting
	 */
	game.settings.register("trpg", "initiativeDexTiebreaker", {
		name: "SETTINGS.5eInitTBN",
		hint: "SETTINGS.5eInitTBL",
		scope: "world",
		config: true,
		default: false,
		type: Boolean,
	});

	/** Ferimentos (Básico p. 228 e 277) */
	const world = (key, name, hint, def = true, extra = {}) => game.settings.register("trpg", key, { name, hint, scope: "world", config: true, default: def, type: def === true || def === false ? Boolean : String, ...extra });
	world("autoVitals", "Cair e acordar sozinho", "Com 0 PV ou menos liga Inconsciente (e Sangrando); qualquer cura estanca, e com 1 PV ou mais o personagem acorda.");
	world("bleeding", "Sangramento", "No começo do turno de quem sangra, o chat traz o botão do teste de Constituição CD 15; se falhar, perde 1d4 PV.", "all", { choices: { all: "Todos, como no livro (NPC: aviso só ao mestre)", players: "Só personagens dos jogadores (NPC só cai)", off: "Desligado" } });
	world("trackActions", "Ações do turno", "No combate, a ficha mostra de quem é a vez, a ação padrão e a de movimento que restam, e os botões Preparar, Atrasar e Encerrar turno. Só lembra: nunca impede de agir.");
	world("actionPoints", "Pontos de ação", "Regra do livro (p. 124): cada personagem começa a sessão com 1 ponto e pode ganhar mais. Na ficha, no alto de \"No seu turno\"; o mestre dá pontos e começa a sessão no Resumo do grupo.");
	world("groupInitiative", "Iniciativa em grupo para os inimigos", "Regra opcional do livro (p. 224): ao rolar a iniciativa dos NPCs, um dado só, com o menor bônus entre eles.", false);
	game.settings.register("trpg", "groupChest", { scope: "world", config: false, type: Object, default: {}, onChange: () => Hooks.callAll("trpgChest") });
	world("chestFree", "Jogadores mexem no baú do grupo", "Ligado, cada jogador pega e guarda itens do baú sozinho, e o chat avisa. Desligado, eles só veem, e o mestre entrega.", false);
	world("magicLimit", "Limite de quatro itens mágicos", "Regra do livro (p. 251): entre armaduras, escudos e acessórios, o quinto item mágico em uso não faz efeito. Desligado, todos valem.");
	const redraw = () => { for (const t of canvas?.tokens?.placeables ?? []) { t.document.reset(); t.drawBars(); t.renderFlags?.set({ refreshState: true }); } };
	game.settings.register("trpg", "npcModels", { scope: "world", config: false, type: Object, default: { list: [] } }); // bases salvas do gerador de NPC
	game.settings.register("trpg", "knownCreatures", { scope: "world", config: false, type: Object, default: {}, onChange: () => Hooks.callAll("trpgKnown") }); // só o que já foi revelado
	world("autoBars", "Barra de vida nos tokens", "Todo token já nasce com a barra de PV à vista. Os heróis mostram a barra para o grupo todo. Desligado, vale o que está em cada token.", true, { onChange: redraw });
	world("enemyHp", "Vida dos inimigos para os jogadores", "O que os jogadores veem no token de criaturas e NPCs. A palavra é Ileso, Ferido, Muito ferido, Quase caindo ou Caído. O mestre sempre vê os PV. Para esconder uma só, abra a ficha dela, aba Notas.", "bar", { choices: HP_MODES, onChange: redraw });
	world("autoPosition", "Flanco e distância pela posição", "Com um alvo marcado, a janela de ataque já vem com Flanqueando, Alvo em corpo a corpo e a penalidade de distância conforme os tokens no mapa. Dá para desmarcar.");
	world("bookTalentos", "Compilado de Talentos", "Talentos de todos os livros (Combate, Devoto, Arcano, Malandro, Raças, Trilogia, regionais…) aparecem na criação e ao subir de nível. Desligado, só os do Módulo Básico; quem já tem não perde.");
	world("bookPrestigio", "Classes de Prestígio", "As classes de prestígio de todos os livros aparecem ao subir de nível, com os pré-requisitos conferidos. Desligado, elas somem da lista; quem já tem não perde.");
	game.settings.register("trpg", "houseBook", { scope: "world", config: false, type: Object, default: {}, onChange: () => Hooks.callAll("trpgHouse") });
	world("bookClasses", "Classes novas e variantes", "Cavaleiro, Lutador, Ninja, Nobre, Abençoado, Samaritano, Artífice e as variantes das classes do Básico (tribos, clãs, estilos, especialistas…) aparecem na criação e ao subir de nível.");
	game.settings.register("trpg", "quietModules", { scope: "world", config: false, type: Array, default: [] });
	world("bookRacas", "Raças de outros livros", "Centauro, medusa, orc, hobgoblin, sprite, moreau, nagah e outras aparecem na criação. Desligado, só as do Módulo Básico.");
	world("bookBestiario2", "Bestiário de Arton 2", "As criaturas do segundo bestiário aparecem no Bestiário do mestre. Desligado, só as do Módulo Básico e as da casa.");
	world("bookItens", "Itens mágicos de outros livros", "Os itens mágicos do Malandro, Devoto, Combate e Arcano aparecem na busca do Tesouro e na loja da criação. Desligado, só os do Módulo Básico.");
	world("drawbacks", "Desvantagens na criação", "Quantas desvantagens (Compilado de Talentos, p. 85) cada personagem pode pegar no 1º nível. Cada uma dá um talento a mais. 0 = não usar.", 0, { type: Number, range: { min: 0, max: 3, step: 1 } });
	world("autoAuras", "Auras pela distância", "Auras como a de Coragem do paladino valem sozinhas para quem está dentro do alcance no mapa, e somem ao se afastar.", true, { onChange: () => Hooks.callAll("trpgAuras") });
	world("moveColors", "Cores do movimento na régua", "Ao arrastar o próprio token: verde até o deslocamento, amarelo até o dobro, laranja correndo, vermelho além disso.");
	game.settings.register("trpg", "effects", { name: "Animações neste computador", hint: "Completo: projéteis e impactos no mapa. Equilibrado: só o impacto. Leve: nada no mapa, para computador mais fraco. Só muda para você.", scope: "client", config: true, default: "completo", type: String, choices: { completo: "Completo", equilibrado: "Equilibrado", leve: "Leve" }, onChange: (v) => { document.body.dataset.trpgFx = v; } });
	game.settings.register("trpg", "itemSounds", { name: "Sons das armas, magias e poderes", hint: "Toca o som que alguém pôs num item quando ele é usado. Só muda para você.", scope: "client", config: true, default: true, type: Boolean });
	game.settings.register("trpg", "journeyNotes", { scope: "user", config: false, type: Object, default: {} }); // só leitura: uma prévia guardou os eventos aqui
	game.settings.register("trpg", "journey", { scope: "world", config: false, type: Object, default: {}, onChange: () => {
		// Clima mudou: refaz as contas só de quem está em jogo
		const now = new Set([...(game.actors ?? []).filter((a) => a.hasPlayerOwner), ...(canvas?.tokens?.placeables ?? []).map((t) => t.actor)].filter(Boolean));
		const key = JSON.stringify([game.settings.get("trpg", "journey")?.active, game.settings.get("trpg", "journey")?.weather]);
		if (key !== WEATHER_KEY) { WEATHER_KEY = key; for (const a of now) { a.reset(); for (const app of Object.values(a.apps ?? {})) app.render?.(false); } }
		Hooks.callAll("trpgJourney");
	} });
	world("xpTable", "XP por diferença de nível (%)", "Quanto o XP rende quando o inimigo é 0, 1, 2, 3… níveis mais fraco que a média do grupo. Livro (p. 245): 100, 100, 100, 100, 100, 0.", "100, 100, 100, 100, 100, 0");
	world("castFlatFooted", "Lançar magia deixa desprevenido", "Regra do livro (p. 146): em combate, quem lança magia fica desprevenido até o próximo turno. Magias em Combate e magia de ação livre evitam.");
	world("autoVersus", "Bônus contra criatura marca sozinho", "Com alvo marcado, Inimigo Predileto, Anticriatura, Sagrada, Ataque Furtivo e outros já vêm marcados na janela quando o tipo, a tendência, o tamanho ou o estado do alvo combinam. Desligue se isso entrega segredo demais.");
	world("autoDiary", "Diário automático", "Nível, XP, dinheiro, itens, quedas, combates e descansos entram sozinhos no Diário da aba História. Desligado, o jogador ainda escreve à mão.");
	world("fastHealing", "Cura acelerada automática", "No começo do turno, recupera os PV escritos em Cura acelerada na ficha.");
	world("fastHealingCap", "Limite da cura acelerada", "Regra opcional: até descansar, o total curado não passa dos PV máximos.", false);

	/**
	 * Só o mestre edita fichas (modo jogar fixo para os jogadores)
	 */
	game.settings.register("trpg", "lockSheets", {
		name: "Só o mestre edita as fichas",
		hint: "Os jogadores ficam no modo jogar: mexem em PV, PM, usos, moedas e condições, mas não em nome, habilidades, máximos e bônus fixos. Criar e subir de nível pelo passo a passo continua liberado.",
		scope: "world",
		config: true,
		default: false,
		type: Boolean,
		onChange: () => { for (const app of foundry.applications.instances.values()) if (app.actor && app._sheetMode) void app.render(); },
	});

	/**
	 * Require Currency Carrying Weight
	 */
	game.settings.register("trpg", "loadPenalty", {
		name: "Penalidade de carga",
		hint: "Acima de 3 × Força em quilos: −2 em Acrobacia, Atletismo, Furtividade e Ladinagem e −3 m de deslocamento (Básico, p. 141). Desligue se a mesa não controla peso.",
		scope: "world",
		config: true,
		default: true,
		type: Boolean,
		requiresReload: true,
	});

	game.settings.register("trpg", "currencyWeight", {
		name: "SETTINGS.5eCurWtN",
		hint: "SETTINGS.5eCurWtL",
		scope: "world",
		config: true,
		default: true,
		type: Boolean,
	});

	/**
	 * Option to disable XP bar for session-based or story-based advancement.
	 */
	game.settings.register("trpg", "disableExperienceTracking", {
		name: "SETTINGS.5eNoExpN",
		hint: "SETTINGS.5eNoExpL",
		scope: "world",
		config: true,
		default: false,
		type: Boolean,
	});

	/**
	 * Option to automatically collapse Item Card descriptions
	 */
	game.settings.register("trpg", "autoCollapseItemCards", {
		name: "SETTINGS.5eAutoCollapseCardN",
		hint: "SETTINGS.5eAutoCollapseCardL",
		scope: "client",
		config: true,
		default: false,
		type: Boolean,
		onChange: (s) => {
			ui.chat.render();
		},
	});

	/**
	 * Option to allow GMs to restrict polymorphing to GMs only.
	 */
	game.settings.register("trpg", "allowPolymorphing", {
		name: "SETTINGS.5eAllowPolymorphingN",
		hint: "SETTINGS.5eAllowPolymorphingL",
		scope: "world",
		config: true,
		default: false,
		type: Boolean,
	});

	//Bonus Dice
	game.settings.register("trpg", "pontoDeAcao", {
		type: Object,
		default: {},
		scope: "world",
		config: false,
		restricted: false,
	});

	game.settings.register("trpg", "customizeSkills", {
		name: "SETTINGS.customizeSkillsN",
		hint: "SETTINGS.customizeSkillsL",
		scope: "client",
		config: true,
		default: true,
		type: Boolean,
	});
};
