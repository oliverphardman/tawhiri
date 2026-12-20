import type { PredictionMap } from "../map/predictionMap.ts";
import { Playback, type FrameScheduler } from "../playback/playback.ts";
import type { PreferenceStore } from "../preferences/preferences.ts";
import type { Flight } from "../prediction/flight.ts";
import { providerColour, providerLabel } from "../prediction/providers.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { byId, create } from "../ui/dom.ts";
import { TimeNavigator } from "../ui/timeNavigator.ts";

/** Flights to show together, in launch order. */
export interface FlightSet {
	flights: readonly Flight[];
	attributions: readonly string[];
	/** Something to say about each flight, in the same order. */
	notes?: readonly string[];
}

export class FlightViewer {
	private readonly navigator: TimeNavigator;
	private readonly playback: Playback;
	private readonly dock = byId("dock");
	private readonly legend = byId("legend");
	private flights: readonly Flight[] = [];
	private index = 0;
	/** The selected flight's provider's flights, which the timeline shows. */
	private timeline: readonly Flight[] = [];
	private time = 0;
	private readonly shown: ((set: FlightSet) => void)[] = [];
	private readonly selections: ((index: number) => void)[] = [];
	private readonly picks: ((index: number) => void)[] = [];
	private readonly cleared: (() => void)[] = [];
	private readonly warningListeners: ((warnings: readonly string[]) => void)[] =
		[];
	private readonly warningBadge = byId("flight-warnings");

	constructor(
		private readonly map: PredictionMap,
		private readonly preferences: PreferenceStore,
		scheduler: FrameScheduler,
		zone: TimeZone,
	) {
		this.playback = new Playback(scheduler, ({ time, direction }) => {
			this.time = time;
			this.navigator.showPlayback({ time, direction });
			this.showPayload(time, direction !== null);
		});
		this.playback.speed = preferences.get("playbackSpeed");
		map.onPayloadDrag((time) => {
			this.playback.pause();
			this.playback.seek(time);
		});
		this.warningBadge.addEventListener("click", () =>
			this.warningListeners.forEach((listener) =>
				listener(this.selected?.warnings ?? []),
			),
		);
		this.navigator = new TimeNavigator(
			{
				select: (index) => this.selectOnTimeline(index),
				seek: (time) => this.playback.seek(time),
				play: (direction) => this.playback.play(direction),
				pause: () => this.playback.pause(),
				setSpeed: (speed) => {
					this.playback.speed = speed;
					preferences.set("playbackSpeed", speed);
				},
			},
			zone,
			this.playback.speed,
		);
	}

	get selected(): Flight | null {
		return this.flights[this.index] ?? null;
	}

	onShow(listener: (set: FlightSet) => void): void {
		this.shown.push(listener);
	}

	onSelect(listener: (index: number) => void): void {
		this.selections.push(listener);
	}

	/** Called when a flight is chosen by clicking it on the map. */
	onPick(listener: (index: number) => void): void {
		this.picks.push(listener);
	}

	/** Called with the selected flight's warnings when its badge is clicked. */
	onWarnings(listener: (warnings: readonly string[]) => void): void {
		this.warningListeners.push(listener);
	}

	onClear(listener: () => void): void {
		this.cleared.push(listener);
	}

	show(set: FlightSet): void {
		const { flights, attributions } = set;
		this.flights = flights;
		this.dock.hidden = false;
		byId("data-credits").replaceChildren(
			...attributions.map((text) => create("span", { textContent: text })),
		);
		this.showLegend();
		this.map.showFlights(flights, (index) => {
			this.select(index);
			this.picks.forEach((listener) => listener(index));
		});
		this.shown.forEach((listener) => listener(set));
		this.choose(0, true);
	}

	/** Writes the times out again, after the time zone changes. */
	refresh(): void {
		const flight = this.selected;
		if (flight) {
			this.navigator.show(this.timeline);
			this.navigator.select(flight, this.timeline.indexOf(flight));
			this.map.select(this.index, false);
			this.playback.seek(this.time);
		}
	}

	/** Dims the timeline, which stays put while the next prediction loads. */
	setBusy(busy: boolean): void {
		if (busy) {
			this.playback.pause();
			if (this.preferences.get("animate")) {
				this.map.retract();
			}
		}
		this.dock.inert = busy;
		this.dock.classList.toggle("busy", busy);
	}

	clear(): void {
		this.setBusy(false);
		this.playback.pause();
		this.flights = [];
		this.index = 0;
		this.timeline = [];
		this.dock.hidden = true;
		this.map.clear();
		this.cleared.forEach((listener) => listener());
	}

	select(index: number): void {
		this.choose(index, false);
	}

	private choose(index: number, animate: boolean): void {
		const flight = this.flights[index];
		if (!flight) {
			return;
		}
		this.index = index;
		this.map.select(index, animate && this.preferences.get("animate"));
		if (!this.timeline.includes(flight)) {
			this.timeline = this.flights.filter(
				(other) => other.provider === flight.provider,
			);
			this.navigator.show(this.timeline);
		}
		this.navigator.select(flight, this.timeline.indexOf(flight));
		this.showWarningCount(flight);
		for (const button of this.legend.querySelectorAll("button")) {
			button.setAttribute(
				"aria-pressed",
				String(button.value === flight.provider),
			);
		}
		this.playback.load(flight.start.time.getTime(), flight.end.time.getTime());
		this.selections.forEach((listener) => listener(index));
	}

	private showWarningCount(flight: Flight): void {
		const count = flight.warnings.length;
		this.warningBadge.hidden = count === 0;
		this.warningBadge.textContent = `${count} ${count === 1 ? "warning" : "warnings"}`;
	}

	private selectOnTimeline(index: number): void {
		const flight = this.timeline[index];
		if (flight) {
			this.select(this.flights.indexOf(flight));
		}
	}

	private showLegend(): void {
		const providers = new Set(
			this.flights.flatMap((flight) => flight.provider ?? []),
		);
		this.legend.hidden = providers.size === 0;
		this.legend.replaceChildren(
			...[...providers].map((provider) => {
				const button = create("button", {
					type: "button",
					value: provider,
					textContent: providerLabel(provider),
				});
				button.style.setProperty("--provider", providerColour(provider));
				button.addEventListener("click", () => this.selectProvider(provider));
				return button;
			}),
		);
	}

	/** Moves to the provider's flight launching nearest the selected one. */
	private selectProvider(provider: string): void {
		const from = this.selected?.start.time.getTime() ?? 0;
		const distance = (flight: Flight) =>
			Math.abs(flight.start.time.getTime() - from);
		const [nearest] = this.flights
			.filter((flight) => flight.provider === provider)
			.sort((a, b) => distance(a) - distance(b));
		if (nearest) {
			this.select(this.flights.indexOf(nearest));
		}
	}

	private showPayload(time: number, playing: boolean): void {
		const flight = this.selected;
		if (!flight) {
			this.map.showPayload(null, false, false);
			return;
		}
		const { profile, turningPoint } = flight;
		this.map.showPayload(
			flight.positionAt(time),
			profile === "standard" &&
				turningPoint !== null &&
				time >= turningPoint.time.getTime(),
			playing && this.preferences.get("follow"),
		);
	}
}
