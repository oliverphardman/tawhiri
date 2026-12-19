import type { FlightSet } from "../player/flightViewer.ts";
import { flightColour } from "../map/colours.ts";
import type { Flight } from "../prediction/flight.ts";
import {
	bearingDegrees,
	compassPoint,
	distanceKm,
} from "../prediction/geography.ts";
import { providerLabel } from "../prediction/providers.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { byId, create } from "./dom.ts";
import { formatDuration } from "./format.ts";

export interface FlightListActions {
	select(index: number): void;
	clear(): void;
}

/** Every flight predicted together, to pick the one to look at. */
export class FlightList {
	private readonly panel = byId("flight-list");
	private readonly rows = byId("flight-rows");
	private readonly summary = byId("flight-count");
	private readonly toggle = byId<HTMLButtonElement>("toggle-flight-list");
	private set: FlightSet | null = null;
	private selected = 0;
	private open = true;

	constructor(
		private readonly zone: TimeZone,
		private readonly actions: FlightListActions,
	) {
		this.toggle.addEventListener("click", () => this.setOpen(!this.open));
		byId("clear-flights").addEventListener("click", () => this.actions.clear());
		this.rows.addEventListener("click", (event) => {
			const row = (event.target as Element).closest<HTMLElement>(
				"[data-index]",
			);
			if (row) {
				this.actions.select(Number(row.dataset.index));
			}
		});
		this.rows.addEventListener("keydown", (event) => this.step(event));
	}

	/** Lists the flights, unless there is only one and nothing to say about it. */
	show(set: FlightSet): void {
		this.set = set;
		this.selected = 0;
		this.render();
		this.panel.hidden = set.flights.length < 2 && !set.notes;
		this.setOpen(true);
	}

	select(index: number): void {
		this.selected = index;
		this.rows.querySelectorAll("li").forEach((row, position) => {
			const current = position === index;
			row.firstElementChild?.setAttribute("aria-current", String(current));
			if (current) {
				row.scrollIntoView?.({ block: "nearest" });
			}
		});
	}

	/** Gives the flight's row the keyboard, so that the arrow keys step from it. */
	focus(index: number): void {
		this.rows
			.querySelector<HTMLElement>(`[data-index="${index}"]`)
			?.focus({ preventScroll: true });
	}

	clear(): void {
		this.set = null;
		this.panel.hidden = true;
		this.rows.replaceChildren();
		document.body.classList.remove("has-flight-list");
	}

	/** Writes the times out again, after the time zone changes. */
	refresh(): void {
		this.render();
	}

	/** Moves to the flight above or below the focused one. */
	private step(event: KeyboardEvent): void {
		const direction = { ArrowUp: -1, ArrowDown: 1 }[event.key];
		const row = (event.target as Element).closest<HTMLElement>("[data-index]");
		if (!direction || !row) {
			return;
		}
		event.preventDefault();
		const next = Number(row.dataset.index) + direction;
		const button = this.rows.querySelector<HTMLElement>(
			`[data-index="${next}"]`,
		);
		if (button) {
			this.actions.select(next);
			button.focus();
		}
	}

	private setOpen(open: boolean): void {
		this.open = open;
		this.panel.classList.toggle("collapsed", !open);
		this.toggle.setAttribute("aria-expanded", String(open));
		const label = open ? "Hide flights" : "Show flights";
		this.toggle.setAttribute("aria-label", label);
		this.toggle.title = label;
		document.body.classList.toggle(
			"has-flight-list",
			open && !this.panel.hidden,
		);
	}

	private render(): void {
		const set = this.set;
		if (!set) {
			return;
		}
		const count = set.flights.length;
		this.summary.textContent = `${count} ${count === 1 ? "flight" : "flights"}`;
		this.rows.replaceChildren(
			...set.flights.map((flight, index) =>
				this.row(flight, index, count, set.notes?.[index]),
			),
		);
		this.select(this.selected);
	}

	private row(
		flight: Flight,
		index: number,
		count: number,
		note: string | undefined,
	): HTMLElement {
		const bearing = bearingDegrees(flight.start, flight.end);
		const range = `${distanceKm(flight.start, flight.end).toFixed(1)} km ${compassPoint(bearing)}`;
		const swatch = create("span", { className: "swatch" });
		swatch.style.background = flightColour(flight, index, count);
		const details = [
			create("span", {
				className: "launch",
				textContent: this.zone.format(flight.start.time),
			}),
			create("span", {
				className: "range",
				textContent: `Lands ${range} · ${formatDuration(flight.durationSeconds)}`,
			}),
		];
		if (flight.provider) {
			details.unshift(
				create("span", {
					className: "provider",
					textContent: providerLabel(flight.provider),
				}),
			);
		}
		if (note) {
			details.push(create("span", { className: "note", textContent: note }));
		}
		const button = create("button", { type: "button" }, [
			swatch,
			create("span", { className: "details" }, details),
		]);
		button.dataset.index = String(index);
		return create("li", {}, [button]);
	}
}
