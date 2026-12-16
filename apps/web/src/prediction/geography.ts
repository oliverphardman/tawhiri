const EARTH_RADIUS_KM = 6371;

export interface Position {
	latitude: number;
	longitude: number;
}

const NUMBER = String.raw`(-?\d+(?:\.\d+)?)`;
// Anything after a second comma, such as a map's zoom level, is ignored.
const COORDINATES = new RegExp(
	String.raw`^\s*@?\s*${NUMBER}\s*,\s*${NUMBER}\s*(?:,.*)?$`,
);

/** Reads "latitude, longitude", with or without what a map's address adds. */
export function parseCoordinates(text: string): Position | null {
	const match = COORDINATES.exec(text);
	if (!match) {
		return null;
	}
	const position = {
		latitude: Number(match[1]),
		longitude: Number(match[2]),
	};
	return isPosition(position) ? position : null;
}

export function isPosition({ latitude, longitude }: Position): boolean {
	return Math.abs(latitude) <= 90 && longitude >= -180 && longitude < 360;
}

export function distanceKm(from: Position, to: Position): number {
	const radians = Math.PI / 180;
	const latitude = (to.latitude - from.latitude) * radians;
	const longitude = (to.longitude - from.longitude) * radians;
	const haversine =
		Math.sin(latitude / 2) ** 2 +
		Math.cos(from.latitude * radians) *
			Math.cos(to.latitude * radians) *
			Math.sin(longitude / 2) ** 2;
	return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(haversine)));
}
