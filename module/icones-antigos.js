/* Gerado por tools/build-icones.mjs. Ícones apagados do sistema que os compêndios ainda citam → ícones que vêm com o Foundry. */
export const OLD_ICONS = {
	"systems/trpg/icons/items/armor/leather.webp": "icons/equipment/chest/breastplate-quilted-brown.webp",
	"systems/trpg/icons/items/armor/plate.webp": "icons/equipment/chest/breastplate-cuirass-steel-grey.webp",
	"systems/trpg/icons/items/armor/scale.webp": "icons/equipment/chest/breastplate-metal-scaled-grey.webp",
	"systems/trpg/icons/items/armor/shield.webp": "icons/equipment/shield/oval-wooden-boss-steel.webp",
	"systems/trpg/icons/items/weapons/dagger.webp": "icons/weapons/daggers/dagger-jeweled-purple.webp",
	"systems/trpg/icons/items/weapons/sword-curved.webp": "icons/weapons/swords/sword-katana.webp",
	"systems/trpg/icons/items/weapons/sword-long.webp": "icons/weapons/swords/greatsword-crossguard-steel.webp",
	"systems/trpg/icons/skills/affliction_24.webp": "icons/skills/toxins/cup-goblet-poisoned-spilled.webp",
	"systems/trpg/icons/skills/armor_01.webp": "icons/skills/movement/feet-winged-boots-brown.webp",
	"systems/trpg/icons/skills/blue_13.webp": "icons/magic/air/wind-tornado-wall-blue.webp",
	"systems/trpg/icons/skills/blue_18.webp": "icons/magic/defensive/shield-barrier-glowing-blue.webp",
	"systems/trpg/icons/skills/blue_35.webp": "icons/magic/control/silhouette-hold-change-blue.webp",
	"systems/trpg/icons/skills/fire_08.webp": "icons/magic/earth/projectiles-magma-stone-orange.webp",
	"systems/trpg/icons/skills/gray_04.webp": "icons/skills/melee/strike-sword-stabbed-brown.webp",
	"systems/trpg/icons/skills/gray_08.webp": "icons/skills/melee/hand-grip-sword-red.webp",
	"systems/trpg/icons/skills/green_01.webp": "icons/weapons/bows/shortbow-recurve-yellow.webp",
	"systems/trpg/icons/skills/green_13.webp": "icons/creatures/mammals/elk-moose-marked-green.webp",
	"systems/trpg/icons/skills/light_04.webp": "icons/magic/life/ankh-gold-blue.webp",
	"systems/trpg/icons/skills/light_05.webp": "icons/skills/melee/weapons-crossed-swords-yellow-teal.webp",
	"systems/trpg/icons/skills/red_09.webp": "icons/magic/perception/third-eye-blue-red.webp",
	"systems/trpg/icons/skills/red_10.webp": "icons/creatures/abilities/mouth-teeth-human.webp",
	"systems/trpg/icons/skills/red_25.webp": "icons/sundries/books/book-red-exclamation.webp",
	"systems/trpg/icons/skills/weapon_01.webp": "icons/skills/melee/hand-grip-sword-orange.webp",
	"systems/trpg/icons/skills/weapon_22.webp": "icons/skills/melee/weapons-crossed-daggers-orange.webp",
	"systems/trpg/icons/skills/weapon_36.webp": "icons/skills/ranged/cannon-barrel-firing-yellow.webp",
	"systems/trpg/icons/skills/weapon_43.webp": "icons/skills/melee/strike-dagger-poison-dripping-green.webp",
	"systems/trpg/icons/skills/yellow_08.webp": "icons/skills/melee/unarmed-punch-fist.webp",
};

/** Caminho que funciona: troca o ícone apagado pelo equivalente; os outros passam iguais. */
export const currentIcon = (path) => OLD_ICONS[path] ?? path;
