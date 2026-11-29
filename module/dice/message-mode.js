const LEGACY_MODES = new Map([
	["roll", "public"], ["publicroll", "public"], ["gmroll", "gm"],
	["blindroll", "blind"], ["selfroll", "self"],
]);

export function getMessageMode(mode) {
	return LEGACY_MODES.get(mode) ?? mode ?? game.settings.get("core", "messageMode");
}
