import { TRPG } from "../config.js";

export default class AbilityTemplate {
	static async place(item) {
		const target = item.areaTarget ?? item.system.target ?? {}; // com Ampliar Magia
		const shapeType = TRPG.areaTargetTypes[target.type];
		const distance = Number(target.value) * (target.units === "km" ? 1000 : 1);
		if (!canvas.ready || !shapeType || !Number.isFinite(distance) || distance <= 0) return null;

		const pixelsPerUnit = canvas.dimensions.distancePixels;
		const size = distance * pixelsPerUnit;
		let shape;
		switch (shapeType) {
			case "cone":
				shape = { type: "cone", x: 0, y: 0, radius: size, angle: 53.13, rotation: 0 };
				break;
			case "rect":
				shape = { type: "rectangle", x: 0, y: 0, width: size, height: size, anchorX: 0, anchorY: 0 };
				break;
			case "ray":
				shape = {
					type: "rectangle", x: 0, y: 0, width: size,
					height: (Number(target.width) || canvas.dimensions.distance) * pixelsPerUnit,
					anchorX: 0, anchorY: 0.5, rotation: 0,
				};
				break;
			default:
				shape = { type: "circle", x: 0, y: 0, radius: size };
		}

		const dot = item.dotData; // Névoa Ácida, Nuvem Incendiária…: a área machuca quem começa o turno nela
		const sheet = item.actor?.sheet;
		const restoreSheet = sheet?.rendered && !sheet.minimized;
		try {
			if (restoreSheet) await sheet.minimize();
			return await canvas.regions.placeRegion({
				name: item.name,
				color: game.user.color,
				shapes: [shape],
				// Sem isto a área só apareceria na camada de Regiões, e não na mesa
				visibility: CONST.REGION_VISIBILITY.ALWAYS,
				highlightMode: "coverage",
				displayMeasurements: true,
				ownership: { [game.user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
				...(canvas.level?.id ? { levels: [canvas.level.id] } : {}),
				flags: { trpg: { origin: item.uuid, ...(dot?.who === "area" ? { dot } : {}) } },
			});
		} catch (error) {
			ui.notifications.error(error.message);
			return null;
		} finally {
			if (restoreSheet && sheet.rendered) await sheet.maximize();
		}
	}
}
