import type { PlanFlight, PlanResponse } from "../src/api/types.ts";
import { NOW } from "./fixtures.ts";

const HOUR = 3_600_000;

/** A flight that lands east of the launch site, an hour after each launch. */
export function planFlight(
	hoursLater: number,
	overrides: Partial<PlanFlight> = {},
): PlanFlight {
	const start = NOW.getTime() + hoursLater * HOUR;
	return {
		commence_datetime: new Date(start).toISOString(),
		parameters: { ascent_rate: 5, burst_altitude: 30_000, descent_rate: 7.25 },
		adjustment: 0.3,
		rules: [{ applied: true }],
		trajectory: {
			apex: 1,
			points: [
				{ longitude: 0, altitude: 100 },
				{ longitude: 0.5, altitude: 30_000 },
				{ longitude: 1, altitude: 100 },
			].map((point, index) => ({
				datetime: new Date(start + index * HOUR).toISOString(),
				latitude: 52,
				...point,
			})),
		},
		...overrides,
	};
}

export function planResponse(...flights: PlanFlight[]): PlanResponse {
	return {
		datasets: { noaa: "2026-05-01T06:00:00Z" },
		summary: {
			launch_times: 6,
			skipped: 1,
			evaluations: 40,
			matched: flights.length,
		},
		warnings: [],
		output: { flights, attributions: ["Data from NOAA."] },
	};
}
