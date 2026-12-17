import type { PlanFlight, PlanRequest, PlanResponse } from "../api/types.ts";
import { Flight } from "../prediction/flight.ts";

const LABELS: Record<string, { label: string; unit: string; scale?: number }> =
	{
		ascent_rate: { label: "Ascent", unit: "m/s" },
		burst_altitude: { label: "Burst", unit: "m" },
		descent_rate: { label: "Descent", unit: "m/s" },
		float_altitude: { label: "Float", unit: "m" },
		float_duration: { label: "Float for", unit: "h", scale: 3600 },
	};

export interface PlannedFlights {
	/** In launch order. */
	flights: Flight[];
	/** The parameter values the search chose for each flight. */
	notes: string[];
	attributions: string[];
}

export function plannedFlights(
	response: PlanResponse,
	request: PlanRequest,
): PlannedFlights {
	const adjusted = Object.keys(LABELS).filter((name) => {
		const value = request[name as keyof PlanRequest];
		return typeof value === "object" && value !== null && "min" in value;
	});
	const planned = response.output.flights
		.map((plan) => ({ plan, flight: toFlight(plan, request.profile) }))
		.filter(
			(entry): entry is { plan: PlanFlight; flight: Flight } =>
				entry.flight !== null,
		)
		.sort(
			(a, b) => a.flight.start.time.getTime() - b.flight.start.time.getTime(),
		);
	return {
		flights: planned.map(({ flight }) => flight),
		notes: planned.map(({ plan }) => describe(plan, adjusted)),
		attributions: response.output.attributions,
	};
}

function toFlight(plan: PlanFlight, profile: PlanRequest["profile"]) {
	return Flight.fromEntry(
		{
			commence_datetime: plan.commence_datetime,
			trajectory: plan.trajectory,
			warnings: [],
		},
		profile,
		plan.parameters.float_altitude ?? 0,
	);
}

function describe(plan: PlanFlight, adjusted: readonly string[]): string {
	return adjusted
		.flatMap((name) => {
			const value = plan.parameters[name];
			const info = LABELS[name];
			if (value === undefined || !info) {
				return [];
			}
			const shown = value / (info.scale ?? 1);
			return `${info.label} ${Number(shown.toFixed(1))} ${info.unit}`;
		})
		.join(" · ");
}
