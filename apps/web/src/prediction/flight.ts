import type { PredictionEntry } from "../api/types.ts";
import type { Profile } from "./settings.ts";

export interface Point {
	time: Date;
	latitude: number;
	longitude: number;
	altitude: number;
}

/** A predicted flight, with its points in the order they are flown. */
export class Flight {
	private constructor(
		readonly profile: Profile,
		readonly points: readonly Point[],
		/** Where the balloon bursts or starts to float. */
		readonly turningPoint: Point | null,
		readonly warnings: readonly string[],
	) {}

	static fromEntry(
		entry: PredictionEntry,
		profile: Profile,
		floatAltitude: number,
	): Flight | null {
		const trajectory = entry.trajectory;
		if (!trajectory || trajectory.points.length === 0) {
			return null;
		}
		const points = unwrap(
			trajectory.points.map((point) => ({
				time: new Date(point.datetime),
				latitude: point.latitude,
				longitude: point.longitude,
				altitude: point.altitude,
			})),
		);
		if (profile === "reverse") {
			points.reverse();
		}
		let turningPoint: Point | null = null;
		if (profile === "standard") {
			turningPoint = points[trajectory.apex ?? -1] ?? null;
		} else if (profile === "float") {
			turningPoint =
				points.find((point) => point.altitude >= floatAltitude - 1) ?? null;
		}
		return new Flight(profile, points, turningPoint, entry.warnings);
	}

	get start(): Point {
		return this.points[0] as Point;
	}

	get end(): Point {
		return this.points[this.points.length - 1] as Point;
	}

	get durationSeconds(): number {
		return (this.end.time.getTime() - this.start.time.getTime()) / 1000;
	}
}

/** Keeps a path that crosses the antimeridian from jumping across the map. */
function unwrap(points: Point[]): Point[] {
	let previous: number | undefined;
	return points.map((point) => {
		let longitude = normaliseLongitude(point.longitude);
		if (previous !== undefined) {
			longitude += Math.round((previous - longitude) / 360) * 360;
		}
		previous = longitude;
		return { ...point, longitude };
	});
}

export function normaliseLongitude(longitude: number): number {
	return ((((longitude + 180) % 360) + 360) % 360) - 180;
}
