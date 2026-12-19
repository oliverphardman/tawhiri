import type { Flight } from "../prediction/flight.ts";
import { PLAYBACK_SPEEDS } from "../preferences/preferences.ts";
import type { Direction, PlaybackState } from "../playback/playback.ts";
import { distanceKm } from "../prediction/geography.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { byId, create } from "./dom.ts";
import { formatDuration } from "./format.ts";
import { fractionOf, nearestIndex, timeAt, type Span } from "./timeline.ts";

export interface NavigatorActions {
	select(index: number): void;
	seek(time: number): void;
	play(direction: Direction): void;
	pause(): void;
	setSpeed(speed: number): void;
}

/**
 * Two tracks: every launch time across the forecast window, and the selected flight
 * enlarged for playback.
 */
export class TimeNavigator {
	private readonly windowTrack = byId("window-track");
	private readonly flightTrack = byId("flight-track");
	private readonly ticks = byId("window-ticks");
	private readonly journey = byId("journey");
	private readonly play = byId<HTMLButtonElement>("play");
	private readonly reverse = byId<HTMLButtonElement>("reverse");
	private starts: number[] = [];
	private window: Span = { start: 0, end: 0 };
	private flight: Flight | null = null;
	private index = 0;
	private direction: Direction | null = null;
	private time = 0;

	constructor(
		private readonly actions: NavigatorActions,
		private readonly zone: TimeZone,
		speed: number,
	) {
		const speeds = byId<HTMLSelectElement>("speed");
		speeds.replaceChildren(
			...PLAYBACK_SPEEDS.map((value) =>
				create("option", { value: String(value), textContent: `${value}x` }),
			),
		);
		speeds.value = String(speed);
		speeds.addEventListener("change", () =>
			actions.setSpeed(Number(speeds.value)),
		);
		this.play.addEventListener("click", () =>
			this.direction === null ? actions.play(1) : actions.pause(),
		);
		this.reverse.addEventListener("click", () =>
			this.direction === -1 ? actions.pause() : actions.play(-1),
		);
		this.dragJourney();
		this.scrubFlight();
	}

	/** Lays out the flights, which must be in launch order. */
	show(flights: readonly Flight[]): void {
		this.starts = flights.map((flight) => flight.start.time.getTime());
		this.window = {
			start: Math.min(...this.starts),
			end: Math.max(...flights.map((flight) => flight.end.time.getTime())),
		};
		this.ticks.replaceChildren(
			...this.starts.map((start) => {
				const tick = create("span", { className: "tick" });
				place(tick, fractionOf(this.window, start));
				return tick;
			}),
		);
		// One launch time leaves nothing to choose between.
		this.windowTrack.hidden = flights.length < 2;
		byId("window-start").textContent = this.zone.format(
			new Date(this.window.start),
		);
		byId("window-end").textContent = this.zone.format(
			new Date(this.window.end),
		);
		byId("window-range").hidden = this.windowTrack.hidden;
	}

	select(flight: Flight, index: number): void {
		this.flight = flight;
		this.index = index;
		const start = fractionOf(this.window, flight.start.time.getTime());
		const end = fractionOf(this.window, flight.end.time.getTime());
		place(this.journey, start, end - start);
		place(byId("start-handle"), start);
		place(byId("finish-handle"), end);
		const launch = this.zone.format(flight.start.time);
		byId("flight-start").textContent = `Start ${launch}`;
		byId("flight-finish").textContent =
			`Finish ${this.zone.format(flight.end.time)}`;
		byId("flight-stats").textContent =
			`${formatDuration(flight.durationSeconds)} · ` +
			`${distanceKm(flight.start, flight.end).toFixed(1)} km`;
		describeSlider(this.windowTrack, index, this.starts.length - 1, launch);

		const event = byId("event-marker");
		const turning = flight.turningPoint;
		event.hidden = !turning;
		if (turning) {
			const name = flight.profile === "float" ? "Float" : "Burst";
			place(event, fractionOf(spanOf(flight), turning.time.getTime()));
			event.textContent = name;
			event.title = `${name} ${this.zone.format(turning.time)}`;
		}
	}

	showPlayback({ time, direction }: PlaybackState): void {
		this.time = time;
		this.direction = direction;
		setPressed(this.play, direction !== null, "Pause", "Play");
		this.reverse.setAttribute("aria-pressed", String(direction === -1));
		const flight = this.flight;
		if (!flight) {
			return;
		}
		const span = spanOf(flight);
		const progress = fractionOf(span, time);
		place(byId("window-playhead"), fractionOf(this.window, time));
		place(byId("flight-playhead"), progress);
		const { altitude } = flight.positionAt(time);
		const { vertical, horizontal } = flight.velocityAt(time);
		const instant = new Date(time);
		const clock =
			`${this.zone.format(instant)} ${this.zone.abbreviation(instant)} · ` +
			`${altitude.toFixed(0)} m · ` +
			`${vertical < 0 ? "↓" : "↑"} ${Math.abs(vertical).toFixed(1)} m/s · ` +
			`${horizontal.toFixed(1)} m/s across`;
		byId("clock").textContent = clock;
		describeSlider(this.flightTrack, Math.round(progress * 100), 100, clock);
	}

	private dragJourney(): void {
		let grabbedAt = 0;
		const choose = (fraction: number) => {
			const index = nearestIndex(
				this.starts,
				timeAt(this.window, fraction) - grabbedAt,
			);
			if (index !== this.index) {
				this.actions.select(index);
			}
		};
		onDrag(
			this.windowTrack,
			(fraction, target) => {
				// Holding the journey keeps the same part of it under the pointer.
				grabbedAt =
					target === this.journey
						? timeAt(this.window, fraction) - (this.starts[this.index] ?? 0)
						: 0;
				choose(fraction);
			},
			choose,
		);
		onArrows(this.windowTrack, (step) => {
			const index = Math.min(
				this.starts.length - 1,
				Math.max(0, this.index + step),
			);
			this.actions.select(index);
		});
	}

	private scrubFlight(): void {
		const seek = (fraction: number) => {
			if (this.flight) {
				this.actions.seek(timeAt(spanOf(this.flight), fraction));
			}
		};
		onDrag(this.flightTrack, seek, seek);
		onArrows(this.flightTrack, (step) => {
			if (this.flight) {
				const hundredth = this.flight.durationSeconds * 10;
				this.actions.seek(this.time + step * hundredth);
			}
		});
	}
}

function spanOf(flight: Flight): Span {
	return { start: flight.start.time.getTime(), end: flight.end.time.getTime() };
}

function place(element: HTMLElement, left: number, width?: number): void {
	element.style.left = `${left * 100}%`;
	if (width !== undefined) {
		element.style.width = `${width * 100}%`;
	}
}

function describeSlider(
	slider: HTMLElement,
	value: number,
	max: number,
	text: string,
): void {
	slider.setAttribute("aria-valuemin", "0");
	slider.setAttribute("aria-valuemax", String(max));
	slider.setAttribute("aria-valuenow", String(value));
	slider.setAttribute("aria-valuetext", text);
}

function setPressed(
	button: HTMLButtonElement,
	pressed: boolean,
	whenPressed: string,
	otherwise: string,
): void {
	button.classList.toggle("active", pressed);
	button.setAttribute("aria-label", pressed ? whenPressed : otherwise);
	button.title = pressed ? whenPressed : otherwise;
}

function onDrag(
	track: HTMLElement,
	begin: (fraction: number, target: EventTarget | null) => void,
	move: (fraction: number) => void,
): void {
	const fraction = (event: PointerEvent) => {
		const { left, width } = track.getBoundingClientRect();
		return width > 0 ? (event.clientX - left) / width : 0;
	};
	let dragging = false;
	track.addEventListener("pointerdown", (event) => {
		dragging = true;
		track.setPointerCapture(event.pointerId);
		begin(fraction(event), event.target);
	});
	track.addEventListener("pointermove", (event) => {
		if (dragging) {
			move(fraction(event));
		}
	});
	for (const type of ["pointerup", "pointercancel"] as const) {
		track.addEventListener(type, () => (dragging = false));
	}
}

function onArrows(track: HTMLElement, step: (steps: number) => void): void {
	const steps: Record<string, number> = {
		ArrowLeft: -1,
		ArrowRight: 1,
		PageDown: -10,
		PageUp: 10,
		Home: -Number.MAX_SAFE_INTEGER,
		End: Number.MAX_SAFE_INTEGER,
	};
	track.addEventListener("keydown", (event) => {
		const distance = steps[event.key];
		if (distance !== undefined) {
			event.preventDefault();
			step(distance);
		}
	});
}
