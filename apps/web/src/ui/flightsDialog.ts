import type { SavedFlight } from "../flights/flightRepository.ts";
import type { SavedFlights } from "../flights/savedFlights.ts";
import { settingsFromLink } from "../prediction/permalink.ts";
import type { Prediction } from "../prediction/prediction.ts";
import { providerLabel } from "../prediction/providers.ts";
import { StorageFull } from "../storage/storedList.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { byId, create } from "./dom.ts";
import { formatPosition } from "./format.ts";

export interface FlightActions {
	current(): Prediction | null;
	run(flight: SavedFlight): void;
}

export class FlightsDialog {
	private readonly dialog = byId<HTMLDialogElement>("flights-dialog");
	private readonly name = byId<HTMLInputElement>("flight-name");
	private readonly save = byId<HTMLButtonElement>("save-flight");
	private readonly list = byId("saved-flights");
	private readonly error = byId("flight-error");

	constructor(
		private readonly flights: SavedFlights,
		private readonly actions: FlightActions,
		private readonly zone: TimeZone,
	) {
		byId("open-flights").addEventListener("click", () => {
			this.save.disabled = !actions.current();
			this.error.hidden = true;
			this.render();
			this.dialog.showModal();
		});
		byId("flight-form").addEventListener("submit", (event) => {
			event.preventDefault();
			this.saveCurrent();
		});
	}

	private saveCurrent(): void {
		const prediction = this.actions.current();
		const name = this.name.value.trim();
		if (!prediction || !name) {
			return;
		}
		try {
			this.flights.save(name, prediction);
		} catch (error) {
			if (!(error instanceof StorageFull)) {
				throw error;
			}
			this.error.textContent = error.message;
			this.error.hidden = false;
			return;
		}
		this.error.hidden = true;
		this.name.value = "";
		this.render();
	}

	private render(): void {
		this.list.replaceChildren(
			...this.flights.list().map((flight) => this.item(flight)),
		);
	}

	private item(flight: SavedFlight): HTMLLIElement {
		const run = create("button", { type: "button", textContent: "Run" });
		run.addEventListener("click", () => {
			this.dialog.close();
			this.actions.run(flight);
		});
		const remove = create("button", { type: "button", textContent: "Delete" });
		remove.addEventListener("click", () => {
			this.flights.remove(flight.name);
			this.render();
		});
		return create("li", {}, [
			create("span", {}, [
				create("strong", { textContent: flight.name }),
				create("small", { textContent: this.describe(flight) }),
			]),
			run,
			remove,
		]);
	}

	private describe({ link }: SavedFlight): string {
		const settings = settingsFromLink(link);
		return [
			settings.time ? this.zone.format(settings.time) : "Launches now",
			formatPosition(settings),
			settings.providers.map(providerLabel).join(", ") || "All providers",
			settings.individual ? "Individual" : "Combined",
		].join(" · ");
	}
}
