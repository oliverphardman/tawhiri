import type {
	FlightSetResponse,
	PlanRequest,
	PlanStatus,
	SetFlight,
} from "../src/api/types.ts";
import { NOW } from "./fixtures.ts";

const HOUR = 3_600_000;

export const PLAN_ID = "11111111-1111-4111-8111-111111111111";
export const SET_ID = "22222222-2222-4222-8222-222222222222";

export const flightId = (hoursLater: number) =>
	`33333333-3333-4333-8333-${String(hoursLater).padStart(12, "0")}`;

/** A flight that lands east of the launch site, an hour after each launch. */
export function planFlight(
	hoursLater: number,
	overrides: Partial<SetFlight> = {},
): SetFlight {
	const start = NOW.getTime() + hoursLater * HOUR;
	return {
		id: flightId(hoursLater),
		profile: "standard",
		commence_datetime: new Date(start).toISOString(),
		parameters: {
			launch_latitude: 52,
			launch_longitude: 0,
			launch_altitude: 10,
			trajectory_prediction_interval: 60,
			ascent_rate: 5,
			burst_altitude: 30_000,
			descent_rate: 7.25,
		},
		datasets: { noaa: "2026-05-01T06:00:00Z" },
		attributions: ["Data from NOAA."],
		warnings: [],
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

export function planResponse(...flights: SetFlight[]): FlightSetResponse {
	return {
		id: SET_ID,
		plan_id: PLAN_ID,
		datasets: { noaa: "2026-05-01T06:00:00Z" },
		attributions: ["Data from NOAA."],
		warnings: [],
		summary: {
			launch_times: 6,
			skipped: 1,
			evaluations: 40,
			matched: flights.length,
		},
		flights,
	};
}

export function planRequest(overrides: Partial<PlanRequest> = {}): PlanRequest {
	return {
		profile: "standard",
		launch_latitude: 52,
		launch_longitude: 0,
		ascent_rate: 5,
		burst_altitude: 30_000,
		descent_rate: { min: 4, max: 10 },
		window: { interval: 3600 },
		rules: [],
		max_results: 50,
		trajectory_prediction_interval: 60,
		...overrides,
	};
}

export function planStatus(overrides: Partial<PlanStatus> = {}): PlanStatus {
	return {
		id: PLAN_ID,
		status: "complete",
		created: NOW.toISOString(),
		request: planRequest(),
		flight_set_id: SET_ID,
		...overrides,
	};
}
