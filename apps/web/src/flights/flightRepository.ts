import { StoredList } from "../storage/storedList.ts";
import type { CompactResponse } from "./compactResponse.ts";

export interface SavedFlight {
	name: string;
	/** The launch settings, as permalink parameters. */
	link: string;
	/** The forecast run used from each provider. */
	datasets: Record<string, string>;
	response: CompactResponse;
}

export class FlightRepository {
	private readonly flights: StoredList<SavedFlight>;

	constructor(storage: Storage) {
		this.flights = new StoredList(storage, "tawhiri.flights", isSavedFlight);
	}

	list(): SavedFlight[] {
		return this.flights.read();
	}

	/** Adds a flight, replacing any saved under the same name. */
	save(flight: SavedFlight): void {
		const flights = this.list();
		const index = flights.findIndex((saved) => saved.name === flight.name);
		flights.splice(index < 0 ? flights.length : index, 1, flight);
		this.flights.write(flights);
	}

	remove(name: string): void {
		this.flights.write(this.list().filter((flight) => flight.name !== name));
	}
}

function isSavedFlight(value: unknown): value is SavedFlight {
	const flight = value as Partial<SavedFlight> | null;
	return (
		typeof flight?.name === "string" &&
		typeof flight.link === "string" &&
		typeof flight.datasets === "object" &&
		flight.datasets !== null &&
		Array.isArray(flight.response?.predictions) &&
		Array.isArray(flight.response.attributions)
	);
}
