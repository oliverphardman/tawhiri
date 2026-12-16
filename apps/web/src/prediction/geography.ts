const EARTH_RADIUS_KM = 6371;

export interface Position {
	latitude: number;
	longitude: number;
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
