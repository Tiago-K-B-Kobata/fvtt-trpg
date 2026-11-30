export function applyTrpgThemeSettings() {
	if (typeof document === "undefined" || !document.body) return;
	const theme = game.settings?.settings?.has("trpg.sheetTheme") ? game.settings.get("trpg", "sheetTheme") : "auto";
	const scale = game.settings?.settings?.has("trpg.fontScale") ? game.settings.get("trpg", "fontScale") : "normal";
	const idj = game.settings?.settings?.has("trpg.idjMode") ? game.settings.get("trpg", "idjMode") : false;
	document.body.dataset.trpgTheme = theme;
	document.body.dataset.trpgScale = scale;
	document.body.classList.toggle("trpg-idj", Boolean(idj));
}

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
	game.settings.register("trpg", "systemMigrationVersion", {
		name: "System Migration Version",
		scope: "world",
		config: false,
		type: String,
		default: "",
	});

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
		choices: { all: "Multiplicar tudo (dados e bônus)", book: "Como o livro (dados extras não multiplicam)" },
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

	/**
	 * Require Currency Carrying Weight
	 */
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
