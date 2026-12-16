import type { PredictionMap } from "../map/predictionMap.ts";
import { Playback, type FrameScheduler } from "../playback/playback.ts";
import type { PreferenceStore } from "../preferences/preferences.ts";
import type { Flight } from "../prediction/flight.ts";
import type { Prediction } from "../prediction/prediction.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { byId, create } from "../ui/dom.ts";
import { TimeNavigator } from "../ui/timeNavigator.ts";

export class FlightViewer {
	private readonly navigator: TimeNavigator;
	private readonly playback: Playback;
	private readonly dock = byId("dock");
	private flights: readonly Flight[] = [];
	private index = 0;
	private time = 0;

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
		this.navigator = new TimeNavigator(
			{
				select: (index) => this.select(index),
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

	show({ flights, attributions }: Prediction): void {
		this.flights = flights;
		this.dock.hidden = false;
		byId("data-credits").replaceChildren(
			...attributions.map((text) => create("span", { textContent: text })),
		);
		this.navigator.show(flights);
		this.map.showFlights(flights, (index) => this.select(index));
		this.select(0);
	}

	/** Writes the times out again, after the time zone changes. */
	refresh(): void {
		const flight = this.selected;
		if (flight) {
			this.navigator.show(this.flights);
			this.navigator.select(flight, this.index);
			this.map.select(this.index, false);
			this.playback.seek(this.time);
		}
	}

	clear(): void {
		this.playback.pause();
		this.flights = [];
		this.index = 0;
		this.dock.hidden = true;
		this.map.clear();
	}

	private select(index: number): void {
		const flight = this.flights[index];
		if (!flight) {
			return;
		}
		this.index = index;
		this.map.select(index, this.preferences.get("animate"));
		this.navigator.select(flight, index);
		this.playback.load(flight.start.time.getTime(), flight.end.time.getTime());
	}

	private showPayload(time: number, playing: boolean): void {
		const flight = this.selected;
		if (!flight || (!playing && time === flight.start.time.getTime())) {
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
