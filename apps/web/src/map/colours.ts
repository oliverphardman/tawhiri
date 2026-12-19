import type { Flight } from "../prediction/flight.ts";
import { providerColour } from "../prediction/providers.ts";

export const SINGLE_FLIGHT_COLOUR = "#ff6b35";

/** Providers keep their own colour; a series of launches runs from blue (earliest) through violet to red (latest). */
export function flightColour(
	flight: Flight,
	index: number,
	count: number,
): string {
	if (flight.provider) {
		return providerColour(flight.provider);
	}
	if (count < 2) {
		return SINGLE_FLIGHT_COLOUR;
	}
	return `hsl(${240 + (120 * index) / (count - 1)} 90% 50%)`;
}
