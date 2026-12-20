import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PredictionMap } from "../src/map/predictionMap.ts";
import { BASE_RATE } from "../src/playback/playback.ts";
import { FlightViewer } from "../src/player/flightViewer.ts";
import { Prediction } from "../src/prediction/prediction.ts";
import { PreferenceStore } from "../src/preferences/preferences.ts";
import { byId } from "../src/ui/dom.ts";
import { entry, NOW, predictions, settings } from "./fixtures.ts";
import { FakeFrames } from "./frames.ts";
import { input, loadPage, type, utc } from "./page.ts";

const HOUR = 3_600_000;

function flight(hoursLater: number) {
	const base = entry(
		[
			[0, 0],
			[1, 30_000],
			[2, 0],
		],
		1,
	);
	for (const point of base.trajectory?.points ?? []) {
		point.datetime = new Date(
			Date.parse(point.datetime) + hoursLater * HOUR,
		).toISOString();
	}
	return base;
}

function setUp(...hours: number[]) {
	const map = {
		showFlights: vi.fn(),
		select: vi.fn(),
		showPayload: vi.fn(),
		onPayloadDrag: vi.fn(),
		clear: vi.fn(),
		retract: vi.fn(),
	};
	const frames = new FakeFrames();
	const preferences = new PreferenceStore(window.localStorage, false);
	const viewer = new FlightViewer(
		map as unknown as PredictionMap,
		preferences,
		frames,
		utc,
	);
	viewer.show(
		Prediction.fromResponse(predictions(...hours.map(flight)), settings()),
	);
	return { viewer, map, frames, preferences };
}

const key = (id: string, name: string) =>
	byId(id).dispatchEvent(
		new KeyboardEvent("keydown", { key: name, bubbles: true }),
	);

/** A pointer event at a fraction of a 100 pixel wide track. */
function pointer(element: HTMLElement, name: string, x: number) {
	element.dispatchEvent(new MouseEvent(name, { clientX: x, bubbles: true }));
}

beforeEach(() => {
	loadPage();
	for (const id of ["window-track", "flight-track"]) {
		byId(id).getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
	}
});

describe("FlightViewer", () => {
	it("counts the selected flight's warnings next to the clock", () => {
		const { viewer } = setUp(0, 1);
		const badge = byId("flight-warnings");
		expect(badge.hidden).toBe(true);

		const warned = flight(2);
		warned.warnings = ["One.", "Two."];
		const single = flight(3);
		single.warnings = ["Only."];
		viewer.show(
			Prediction.fromResponse(predictions(warned, single), settings()),
		);
		expect(badge.hidden).toBe(false);
		expect(badge.textContent).toBe("2 warnings");

		viewer.select(1);
		expect(badge.textContent).toBe("1 warning");
	});

	it("hands the warnings over when the badge is clicked", () => {
		const { viewer } = setUp();
		const warned = flight(0);
		warned.warnings = ["One.", "Two."];
		viewer.show(Prediction.fromResponse(predictions(warned), settings()));
		const heard = vi.fn();
		viewer.onWarnings(heard);

		byId("flight-warnings").click();

		expect(heard).toHaveBeenCalledWith(["One.", "Two."]);
	});

	it("starts on the first launch, with its credits", () => {
		const { viewer, map } = setUp(0, 6);
		expect(byId("dock").hidden).toBe(false);
		expect(byId("data-credits").textContent).toBe("Data from NOAA.");
		expect(viewer.selected?.start.time).toEqual(NOW);
		expect(map.select).toHaveBeenLastCalledWith(0, true);
		expect(byId("flight-start").textContent).toBe("Start 1 May, 10:15");
		expect(byId("flight-finish").textContent).toBe("Finish 1 May, 12:15");
		expect(byId("flight-stats").textContent).toMatch(
			/^2 h 00 min · [\d.]+ km$/,
		);
		expect(byId("event-marker").textContent).toBe("Burst");
		expect(byId("event-marker").style.left).toBe("50%");
		expect(byId("window-ticks").children).toHaveLength(2);
	});

	it("needs no launch window for one flight", () => {
		setUp(0);
		expect(byId("window-track").hidden).toBe(true);
		expect(byId("window-range").hidden).toBe(true);
	});

	it("snaps the journey to launch times", () => {
		const { viewer, map } = setUp(0, 6);
		const track = byId("window-track");
		pointer(track, "pointerdown", 90);
		expect(map.select).toHaveBeenLastCalledWith(1, false);
		pointer(track, "pointermove", 5);
		expect(viewer.selected?.start.time).toEqual(NOW);
		pointer(track, "pointerup", 5);
		pointer(track, "pointermove", 90);
		expect(viewer.selected?.start.time).toEqual(NOW);
		key("window-track", "End");
		expect(byId("window-track").getAttribute("aria-valuenow")).toBe("1");
		key("window-track", "ArrowLeft");
		expect(byId("journey").style.left).toBe("0%");
	});

	it("drags the journey from where it was held", () => {
		const { map } = setUp(0, 6);
		pointer(byId("journey"), "pointerdown", 20);
		expect(map.select).toHaveBeenCalledTimes(1);
		pointer(byId("window-track"), "pointermove", 95);
		expect(map.select).toHaveBeenLastCalledWith(1, false);
	});

	it("moves the line and the balloon together while playing", () => {
		const { map, frames } = setUp(0);
		byId("play").click();
		expect(byId("play").title).toBe("Pause");
		frames.run(0);
		frames.run(HOUR / BASE_RATE);
		expect(byId("flight-playhead").style.left).toBe("50%");
		expect(byId("clock").textContent).toMatch(
			/30000 m · ↓ [\d.]+ m\/s · [\d.]+ m\/s across$/,
		);
		expect(map.showPayload.mock.lastCall?.[0]).toMatchObject({ longitude: 1 });
		expect(map.showPayload.mock.lastCall?.[1]).toBe(true);
		byId("play").click();
		expect(byId("play").title).toBe("Play");
	});

	it("moves the balloon to where the payload is dragged", () => {
		const { map, frames } = setUp(0);
		byId("play").click();
		frames.run(0);
		const drag = map.onPayloadDrag.mock.calls[0]?.[0] as (t: number) => void;
		drag(Date.parse(flight(0).trajectory?.points[0]?.datetime ?? "") + HOUR);
		expect(byId("play").title).toBe("Play");
		expect(byId("flight-playhead").style.left).toBe("50%");
		expect(map.showPayload.mock.lastCall?.[0]).toMatchObject({ longitude: 1 });
	});

	it("plays in reverse at the chosen speed", () => {
		const { frames, preferences } = setUp(0);
		type("speed", "4", "change");
		expect(preferences.get("playbackSpeed")).toBe(4);
		byId("reverse").click();
		expect(byId("reverse").getAttribute("aria-pressed")).toBe("true");
		frames.run(0);
		frames.run(HOUR / BASE_RATE / 4);
		expect(byId("flight-playhead").style.left).toBe("50%");
		byId("reverse").click();
		expect(byId("reverse").getAttribute("aria-pressed")).toBe("false");
	});

	it("scrubs the flight by pointer and keyboard", () => {
		setUp(0);
		pointer(byId("flight-track"), "pointerdown", 25);
		expect(byId("flight-playhead").style.left).toBe("25%");
		key("flight-track", "ArrowRight");
		expect(byId("flight-playhead").style.left).toBe("26%");
		key("flight-track", "Home");
		expect(byId("flight-playhead").style.left).toBe("0%");
	});

	it("writes the times out again without losing its place", () => {
		const { viewer, map } = setUp(0, 6);
		key("window-track", "End");
		key("flight-track", "ArrowRight");
		viewer.refresh();
		expect(byId("window-track").getAttribute("aria-valuenow")).toBe("1");
		expect(byId("flight-playhead").style.left).toBe("1%");
		expect(map.select).toHaveBeenLastCalledWith(1, false);
	});

	it("keeps the timeline, dimmed and unusable, while busy", () => {
		const { viewer, frames } = setUp(0, 6);
		byId("play").click();
		viewer.setBusy(true);
		expect(byId("dock").hidden).toBe(false);
		expect(byId("dock").classList.contains("busy")).toBe(true);
		expect(byId("dock").inert).toBe(true);
		expect(frames.pending).toBe(0);
		viewer.setBusy(false);
		expect(byId("dock").classList.contains("busy")).toBe(false);
		expect(byId("dock").inert).toBe(false);
	});

	it("selects a flight clicked on the map, and says it was picked", () => {
		const { viewer, map } = setUp(0, 6);
		const picked = vi.fn();
		viewer.onPick(picked);

		map.showFlights.mock.lastCall?.[1](1);

		expect(map.select).toHaveBeenLastCalledWith(1, false);
		expect(picked).toHaveBeenCalledExactlyOnceWith(1);
	});

	it("does not call a selection from elsewhere a pick", () => {
		const { viewer } = setUp(0, 6);
		const picked = vi.fn();
		viewer.onPick(picked);

		viewer.select(1);

		expect(picked).not.toHaveBeenCalled();
	});

	it("draws the paths out when the next prediction starts", () => {
		const { viewer, map } = setUp(0, 6);

		viewer.setBusy(true);

		expect(map.retract).toHaveBeenCalledTimes(1);
	});

	it("leaves the paths be when animation is off", () => {
		const { viewer, map, preferences } = setUp(0, 6);
		preferences.set("animate", false);

		viewer.setBusy(true);

		expect(map.retract).not.toHaveBeenCalled();
	});

	it("puts everything away", () => {
		const { viewer, map, frames } = setUp(0);
		byId("play").click();
		viewer.clear();
		expect(byId("dock").hidden).toBe(true);
		expect(viewer.selected).toBeNull();
		expect(map.clear).toHaveBeenCalled();
		expect(frames.pending).toBe(0);
		expect(input("speed").value).toBe("1");
	});
});

describe("FlightViewer with providers predicted apart", () => {
	const from = (provider: string, hours: number) => ({
		...flight(hours),
		provider,
	});

	it("keeps the timeline to one provider, chosen from the legend", () => {
		const { viewer, map } = setUp();
		viewer.show(
			Prediction.fromResponse(
				predictions(
					from("noaa", 0),
					from("noaa", 6),
					from("ecmwf", 0),
					from("ecmwf", 6),
				),
				settings({ individual: true }),
			),
		);
		expect(byId("window-ticks").children).toHaveLength(2);
		key("window-track", "ArrowRight");
		const [noaa, ecmwf] = byId("legend").querySelectorAll("button");
		expect(noaa?.getAttribute("aria-pressed")).toBe("true");
		ecmwf?.click();
		expect(map.select).toHaveBeenLastCalledWith(3, false);
		expect(viewer.selected?.provider).toBe("ecmwf");
		expect(ecmwf?.getAttribute("aria-pressed")).toBe("true");
	});

	it("has no legend for combined providers", () => {
		setUp(0);
		expect(byId("legend").hidden).toBe(true);
	});

	it("tells its listeners which flights are shown, which is selected, and when they go", () => {
		const { viewer } = setUp(0, 6);
		const shown = vi.fn();
		const selected = vi.fn();
		const cleared = vi.fn();
		viewer.onShow(shown);
		viewer.onSelect(selected);
		viewer.onClear(cleared);

		viewer.show(
			Prediction.fromResponse(
				predictions(flight(0), flight(3), flight(6)),
				settings(),
			),
		);
		expect(shown).toHaveBeenCalledTimes(1);
		expect(shown.mock.calls[0]?.[0].flights).toHaveLength(3);
		expect(selected).toHaveBeenLastCalledWith(0);

		viewer.select(2);
		expect(selected).toHaveBeenLastCalledWith(2);
		expect(viewer.selected?.start.time.getTime()).toBe(
			NOW.getTime() + 6 * HOUR,
		);

		viewer.clear();
		expect(cleared).toHaveBeenCalledTimes(1);
	});

	it("draws the first flight when a result appears, and later selections do not redraw", () => {
		const { viewer, map } = setUp(0, 6);
		expect(map.select).toHaveBeenLastCalledWith(0, true);

		viewer.select(1);
		viewer.select(0);

		expect(map.select.mock.calls).toEqual([
			[0, true],
			[1, false],
			[0, false],
		]);
	});

	it("does not redraw when a path on the map is clicked", () => {
		const { map } = setUp(0, 6);
		const picked = map.showFlights.mock.calls[0]?.[1] as (i: number) => void;

		picked(1);

		expect(map.select).toHaveBeenLastCalledWith(1, false);
	});

	it("does not draw the first flight when animation is off", () => {
		const { viewer, map, preferences } = setUp(0);
		preferences.set("animate", false);

		viewer.show(Prediction.fromResponse(predictions(flight(0)), settings()));

		expect(map.select).toHaveBeenLastCalledWith(0, false);
	});

	it("shows flights that are not a prediction", () => {
		const { viewer, map } = setUp(0);
		const set = Prediction.fromResponse(
			predictions(flight(0), flight(2)),
			settings(),
		);

		viewer.show({
			flights: set.flights,
			attributions: ["Credit."],
			notes: ["First", "Second"],
		});

		expect(byId("data-credits").textContent).toBe("Credit.");
		expect(map.showFlights).toHaveBeenLastCalledWith(
			set.flights,
			expect.any(Function),
		);
	});
});
