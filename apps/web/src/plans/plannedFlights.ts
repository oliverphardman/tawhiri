import type {
	FlightSetResponse,
	PlanRequest,
	SetFlight,
} from "../api/types.ts";
import { predictionOfFlight } from "../flights/flightPrediction.ts";
import type { Flight } from "../prediction/flight.ts";
import type { Prediction } from "../prediction/prediction.ts";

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
	/** Each flight on its own, as exported. */
	predictions: Prediction[];
}

export function plannedFlights(
	set: FlightSetResponse,
	request: PlanRequest,
): PlannedFlights {
	const adjusted = Object.keys(LABELS).filter((name) => {
		const value = request[name as keyof PlanRequest];
		return typeof value === "object" && value !== null && "min" in value;
	});
	const planned = set.flights
		.map((plan) => {
			const prediction = predictionOfFlight(plan);
			return { plan, prediction, flight: prediction.flights[0] };
		})
		.filter(
			(
				entry,
			): entry is {
				plan: SetFlight;
				prediction: Prediction;
				flight: Flight;
			} => entry.flight !== undefined,
		)
		.sort(
			(a, b) => a.flight.start.time.getTime() - b.flight.start.time.getTime(),
		);
	return {
		flights: planned.map(({ flight }) => flight),
		notes: planned.map(({ plan }) => describe(plan, adjusted)),
		attributions: set.attributions,
		predictions: planned.map(({ prediction }) => prediction),
	};
}

function describe(plan: SetFlight, adjusted: readonly string[]): string {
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
