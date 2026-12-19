import type L from "leaflet";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PredictionMap } from "../src/map/predictionMap.ts";
import { Prediction } from "../src/prediction/prediction.ts";
import { entry, predictions, settings } from "./fixtures.ts";
import { FakeFrames } from "./frames.ts";
import { utc } from "./page.ts";

function setUp() {
	const element = document.createElement("div");
	document.body.replaceChildren(element);
	const frames = new FakeFrames();
	const map = new PredictionMap(
		element,
		() => ({ top: 0, right: 0, bottom: 0, left: 0 }),
		frames,
		utc,
	);
	const leaflet = (map as unknown as { map: L.Map }).map;
	const click = (lat: number, lng: number) =>
		leaflet.fire("click", { latlng: { lat, lng } } as L.LeafletMouseEvent);
	return { map, element, click, frames };
}

describe("PredictionMap picking", () => {
	it("passes on clicks, with the longitude wrapped, until stopped", () => {
		const { map, element, click } = setUp();
		const picked = vi.fn();

		const stop = map.pick(picked);
		click(51.5, 190);
		stop();
		click(10, 10);

		expect(picked.mock.calls).toEqual([[{ latitude: 51.5, longitude: -170 }]]);
		expect(element.classList.contains("picking")).toBe(false);
	});

	it("changes the cursor while picking", () => {
		const { map, element } = setUp();

		const stop = map.pick(vi.fn());

		expect(element.classList.contains("picking")).toBe(true);
		stop();
	});

	it("keeps clicks from the other listeners while picking", () => {
		const { map, click } = setUp();
		const clicked = vi.fn();
		map.onClick(clicked);

		click(1, 2);
		const stop = map.pick(vi.fn());
		click(3, 4);
		stop();
		click(5, 6);

		expect(clicked.mock.calls).toEqual([
			[{ latitude: 1, longitude: 2 }],
			[{ latitude: 5, longitude: 6 }],
		]);
	});
});

describe("PredictionMap retracting", () => {
	beforeEach(() => {
		// jsdom has no canvas, which Leaflet draws the paths on.
		const context = new Proxy(
			{},
			{ get: () => () => undefined, set: () => true },
		);
		vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
			context as unknown as CanvasRenderingContext2D,
		);
	});

	const flights = () =>
		Prediction.fromResponse(
			predictions(
				entry([
					[0, 0],
					[1, 30_000],
					[2, 20_000],
					[3, 0],
				]),
			),
			settings(),
		).flights;

	const drawn = (map: PredictionMap) =>
		(map as unknown as { paths: L.Polyline[] }).paths.map(
			(path) => (path.getLatLngs() as L.LatLng[]).length,
		);

	const layers = (map: PredictionMap) =>
		(map as unknown as { flights: L.LayerGroup }).flights.getLayers().length;

	it("draws the paths back in until nothing is left", () => {
		const { map, frames } = setUp();
		map.showFlights(flights(), vi.fn());
		map.select(0, false);

		map.retract();
		frames.run(0);
		expect(drawn(map)).toEqual([4]);
		frames.run(700);
		expect(drawn(map)[0]).toBeLessThan(4);
		expect(layers(map)).toBe(1);
		frames.run(1400);

		expect(layers(map)).toBe(0);
		expect(frames.pending).toBe(0);
	});

	it("does nothing when no paths are shown", () => {
		const { map, frames } = setUp();

		map.retract();

		expect(frames.pending).toBe(0);
	});

	it("starts only once while it is leaving", () => {
		const { map, frames } = setUp();
		map.showFlights(flights(), vi.fn());

		map.retract();
		map.retract();

		expect(frames.pending).toBe(1);
	});

	it("gives way to the next prediction", () => {
		const { map, frames } = setUp();
		map.showFlights(flights(), vi.fn());
		map.retract();
		frames.run(0);

		map.showFlights(flights(), vi.fn());

		expect(frames.pending).toBe(0);
		expect(layers(map)).toBe(1);
		expect(drawn(map)).toEqual([4]);
	});
});
