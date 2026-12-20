import L from "leaflet";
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
	return { map, element, click, frames, leaflet };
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

	it("keeps the spotlight on the cursor while picking", () => {
		const { map, element, leaflet } = setUp();

		const stop = map.pick(vi.fn());
		leaflet.fire("mousemove", {
			containerPoint: { x: 40, y: 25 },
		} as L.LeafletMouseEvent);

		expect(element.style.getPropertyValue("--pick-x")).toBe("40px");
		expect(element.style.getPropertyValue("--pick-y")).toBe("25px");
		stop();
		expect(element.style.getPropertyValue("--pick-x")).toBe("");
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

describe("PredictionMap burst points", () => {
	beforeEach(() => {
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
				...[0, 10].map((longitude) =>
					entry(
						[
							[longitude, 0],
							[longitude + 1, 30_000],
							[longitude + 2, 0],
						],
						1,
					),
				),
			),
			settings(),
		).flights;

	const markers = (map: PredictionMap, layer: "flights" | "events") =>
		((map as unknown as Record<string, L.LayerGroup>)[layer] as L.LayerGroup)
			.getLayers()
			.filter((item): item is L.Marker => item instanceof L.Marker);

	it("shows the burst of every flight, the selected one with the rest of its details", () => {
		const { map } = setUp();
		map.showFlights(flights(), vi.fn());
		map.select(0, false);

		expect(markers(map, "flights")).toHaveLength(1);
		expect(markers(map, "events")).toHaveLength(3);

		map.select(1, false);

		expect(markers(map, "flights")).toHaveLength(1);
		expect(markers(map, "events")).toHaveLength(3);
	});

	it("selects the flight whose burst is clicked", () => {
		const { map } = setUp();
		const picked = vi.fn();
		map.showFlights(flights(), picked);
		map.select(0, false);

		markers(map, "flights")[0]?.fire("click");

		expect(picked).toHaveBeenCalledExactlyOnceWith(1);
	});
});

describe("PredictionMap hiding the other flights", () => {
	beforeEach(() => {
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
				...[0, 10, 20].map((longitude) =>
					entry(
						[
							[longitude, 0],
							[longitude + 1, 30_000],
							[longitude + 2, 0],
						],
						1,
					),
				),
			),
			settings(),
		).flights;

	const paths = (map: PredictionMap) => {
		const { flights, paths } = map as unknown as {
			flights: L.LayerGroup;
			paths: L.Polyline[];
		};
		return paths.filter((path) => flights.hasLayer(path));
	};

	it("toggles every flight but the selected one from the eye button", () => {
		const { map, element } = setUp();
		map.showFlights(flights(), vi.fn());
		map.select(1, false);
		const button = element.querySelector<HTMLButtonElement>(
			".others-toggle button",
		) as HTMLButtonElement;

		button.click();

		expect(paths(map)).toHaveLength(1);
		expect(button.getAttribute("aria-pressed")).toBe("true");

		button.click();

		expect(paths(map)).toHaveLength(3);
		expect(button.getAttribute("aria-pressed")).toBe("false");
	});

	it("keeps the others hidden when the selection changes", () => {
		const { map, element } = setUp();
		map.showFlights(flights(), vi.fn());
		map.select(0, false);
		element.querySelector<HTMLButtonElement>(".others-toggle button")?.click();

		map.select(2, false);

		expect(paths(map)).toHaveLength(1);
	});

	describe("eye button availability", () => {
		const toggle = (element: HTMLElement) =>
			element.querySelector<HTMLElement>(".others-toggle") as HTMLElement;

		it("is hidden until there are at least two flights", () => {
			const { map, element } = setUp();
			expect(toggle(element).style.display).toBe("none");

			map.showFlights(flights().slice(0, 1), vi.fn());
			expect(toggle(element).style.display).toBe("none");

			map.showFlights(flights(), vi.fn());
			expect(toggle(element).style.display).toBe("");
		});

		it("shows the flights again when it goes away", () => {
			const { map, element } = setUp();
			map.showFlights(flights(), vi.fn());
			map.select(0, false);
			element
				.querySelector<HTMLButtonElement>(".others-toggle button")
				?.click();

			map.showFlights(flights().slice(0, 1), vi.fn());

			expect(toggle(element).style.display).toBe("none");
			expect(paths(map)).toHaveLength(1);
		});
	});
});
