import type { Insets } from "../map/predictionMap.ts";

export function mapInsets(
	map: DOMRect,
	panel: DOMRect,
	dock: DOMRect,
	list?: DOMRect,
): Insets {
	// A list that is hidden or slid away covers none of the map.
	const right = list && list.width > 0 ? Math.max(0, map.right - list.left) : 0;
	// A panel about as wide as the map is a sheet along the bottom.
	if (panel.width > map.width / 2) {
		const top = Math.max(0, dock.bottom - map.top);
		return { top, right, bottom: panel.height, left: 0 };
	}
	// A panel too short to be worth steering clear of leaves the map clear.
	const tall = panel.height > map.height / 3;
	return {
		top: 0,
		right,
		bottom: dock.height,
		left: tall ? panel.right : 0,
	};
}
