import type { PredictionEntry } from "../src/api/types.ts";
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
		repeat: "single",
		provider: "combined",
		...overrides,
	};
}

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
