import type { Insets } from "../map/predictionMap.ts";

export function mapInsets(map: DOMRect, panel: DOMRect, dock: DOMRect): Insets {
	// A panel about as wide as the map is a sheet along the bottom.
	if (panel.width > map.width / 2) {
		return { top: dock.height, right: 0, bottom: panel.height, left: 0 };
	}
	// A collapsed panel is too short to be worth steering clear of.
	const tall = panel.height > map.height / 3;
	return {
		top: 0,
		right: 0,
		bottom: dock.height,
		left: tall ? panel.right : 0,
	};
}
