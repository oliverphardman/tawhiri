import type { PredictionEntry, PredictionResponse } from "../api/types.ts";

type CompactPoint = [
	seconds: number,
	latitude: number,
	longitude: number,
	altitude: number,
];

type CompactEntry = Omit<PredictionEntry, "trajectory"> & {
	trajectory?: { apex?: number | null; points: CompactPoint[] };
};

/** A response small enough to keep many of in the browser's storage. */
export interface CompactResponse {
	predictions: CompactEntry[];
	attributions: string[];
}

export function compact({ output }: PredictionResponse): CompactResponse {
	return {
		attributions: output.attributions,
		predictions: output.predictions.map(({ trajectory, ...entry }) => ({
			...entry,
			trajectory: trajectory && {
				apex: trajectory.apex,
				points: trajectory.points.map((point) => [
					Math.round(Date.parse(point.datetime) / 1000),
					round(point.latitude, 5),
					round(point.longitude, 5),
					round(point.altitude, 1),
				]),
			},
		})),
	};
}

export function expand(
	response: CompactResponse,
	datasets: Record<string, string>,
): PredictionResponse {
	return {
		params: { datasets },
		output: {
			attributions: response.attributions,
			predictions: response.predictions.map(({ trajectory, ...entry }) => ({
				...entry,
				trajectory: trajectory && {
					apex: trajectory.apex,
					points: trajectory.points.map(
						([seconds, latitude, longitude, altitude]) => ({
							datetime: new Date(seconds * 1000).toISOString(),
							latitude,
							longitude,
							altitude,
						}),
					),
				},
			})),
		},
	};
}

function round(value: number, places: number): number {
	return Number(value.toFixed(places));
}
