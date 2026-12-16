import type { Position } from "../prediction/geography.ts";

export function partialPath(
	path: readonly Position[],
	fraction: number,
): Position[] {
	const reach = Math.min(1, Math.max(0, fraction)) * (path.length - 1);
	const whole = Math.floor(reach);
	const drawn = path.slice(0, whole + 1);
	const from = path[whole];
	const to = path[whole + 1];
	if (from && to && reach > whole) {
		const part = reach - whole;
		drawn.push({
			latitude: from.latitude + (to.latitude - from.latitude) * part,
			longitude: from.longitude + (to.longitude - from.longitude) * part,
		});
	}
	return drawn;
}
