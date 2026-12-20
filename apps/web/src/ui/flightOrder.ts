import type { Flight } from "../prediction/flight.ts";
import { distanceKm } from "../prediction/geography.ts";

type Direction = "asc" | "desc";

interface Criterion {
	label: string;
	/** Null when the flight has no value, which sorts after the rest. */
	measure(flight: Flight): number | null;
}

const CRITERIA = {
	commenced: {
		label: "Commence time",
		measure: (flight) => flight.commenced.getTime(),
	},
	duration: {
		label: "Flight time",
		measure: (flight) => flight.durationSeconds,
	},
	displacement: {
		label: "Displacement",
		measure: (flight) => distanceKm(flight.start, flight.end),
	},
	burst: {
		label: "Burst altitude",
		measure: (flight) => flight.turningPoint?.altitude ?? null,
	},
} as const satisfies Record<string, Criterion>;

type CriterionName = keyof typeof CRITERIA;

export interface FlightOrder {
	criterion: CriterionName;
	direction: Direction;
}

export const DEFAULT_ORDER: FlightOrder = {
	criterion: "commenced",
	direction: "asc",
};

export const ORDER_OPTIONS = (
	Object.entries(CRITERIA) as [CriterionName, Criterion][]
).flatMap(([criterion, { label }]) =>
	(["asc", "desc"] as const).map((direction) => ({
		value: `${criterion}:${direction}`,
		label: `${label}, ${direction === "asc" ? "ascending" : "descending"}`,
	})),
);

export function parseOrder(value: string): FlightOrder {
	const [criterion, direction] = value.split(":");
	return criterion &&
		criterion in CRITERIA &&
		(direction === "asc" || direction === "desc")
		? { criterion: criterion as CriterionName, direction }
		: DEFAULT_ORDER;
}

export function orderValue(order: FlightOrder): string {
	return `${order.criterion}:${order.direction}`;
}

/** The indices of the flights, in the order to list them. */
export function orderedIndices(
	flights: readonly Flight[],
	{ criterion, direction }: FlightOrder,
): number[] {
	const { measure } = CRITERIA[criterion];
	const sign = direction === "asc" ? 1 : -1;
	return flights
		.map((flight, index) => ({ index, value: measure(flight) }))
		.sort((a, b) => {
			if (a.value === null || b.value === null) {
				return (
					Number(a.value === null) - Number(b.value === null) ||
					a.index - b.index
				);
			}
			return sign * (a.value - b.value) || a.index - b.index;
		})
		.map(({ index }) => index);
}
