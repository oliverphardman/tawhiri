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
		/** The requested time: the launch, or for reverse when the balloon was seen. */
		readonly commenced: Date,
		readonly points: readonly Point[],
		/** Where the balloon bursts or starts to float. */
		readonly turningPoint: Point | null,
		readonly warnings: readonly string[],
		/** Null averages the providers. */
		readonly provider: string | null,
		/** Null for a flight that was saved before they had them. */
		readonly id: string | null,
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
		return new Flight(
			profile,
			new Date(entry.commence_datetime),
			points,
			turningPoint,
			entry.warnings,
			entry.provider ?? null,
			entry.id ?? null,
		);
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

	/** Where the balloon is at a time, held at either end outside the flight. */
	positionAt(time: number): Point {
		const next = this.indexAfter(time);
		const from = this.points[next - 1];
		const to = this.points[next];
		if (!from || !to) {
			return to ? this.start : this.end;
		}
		const fraction =
			(time - from.time.getTime()) / (to.time.getTime() - from.time.getTime());
		const between = (a: number, b: number) => a + (b - a) * fraction;
		return {
			time: new Date(time),
			latitude: between(from.latitude, to.latitude),
			longitude: between(from.longitude, to.longitude),
			altitude: between(from.altitude, to.altitude),
		};
	}

	private indexAfter(time: number): number {
		let low = 0;
		let high = this.points.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if ((this.points[middle] as Point).time.getTime() <= time) {
				low = middle + 1;
			} else {
				high = middle;
			}
		}
		return low;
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
