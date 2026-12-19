import type { PredictionEntry, PredictionResponse } from "../src/api/types.ts";
import type { LaunchSettings } from "../src/prediction/settings.ts";

export const NOW = new Date("2026-05-01T10:15:30Z");

export function settings(
	overrides: Partial<LaunchSettings> = {},
): LaunchSettings {
	return {
		latitude: 52.2,
		longitude: 0.1,
		altitude: null,
		time: null,
		ascentRate: 5,
		targetAltitude: 30_000,
		descentRate: 6,
		profile: "standard",
		frequency: "daily",
		windowDays: 1,
		providers: [],
		individual: false,
		pointSeconds: 60,
		...overrides,
	};
}

export function predictions(...entries: PredictionEntry[]): PredictionResponse {
	return {
		params: { datasets: { noaa: "2026-05-01T06:00:00Z" } },
		output: { predictions: entries, attributions: ["Data from NOAA."] },
	};
}

export const failed: PredictionEntry = {
	commence_datetime: NOW.toISOString(),
	error: { title: "Prediction failed", detail: "Outside the forecast." },
	warnings: [],
};

export function entry(
	positions: [longitude: number, altitude: number][],
	apex?: number,
): PredictionEntry {
	return {
		commence_datetime: NOW.toISOString(),
		trajectory: {
			apex,
			points: positions.map(([longitude, altitude], index) => ({
				datetime: new Date(NOW.getTime() + index * 3_600_000).toISOString(),
				latitude: 52,
				longitude,
				altitude,
			})),
		},
		warnings: [],
	};
}
