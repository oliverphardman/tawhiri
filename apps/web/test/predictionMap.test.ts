import type L from "leaflet";
import { describe, expect, it, vi } from "vitest";
import { PredictionMap } from "../src/map/predictionMap.ts";
import { FakeFrames } from "./frames.ts";
import { utc } from "./page.ts";

function setUp() {
	const element = document.createElement("div");
	document.body.replaceChildren(element);
	const map = new PredictionMap(
		element,
		() => ({ top: 0, right: 0, bottom: 0, left: 0 }),
		new FakeFrames(),
		utc,
	);
	const leaflet = (map as unknown as { map: L.Map }).map;
	const click = (lat: number, lng: number) =>
		leaflet.fire("click", { latlng: { lat, lng } } as L.LeafletMouseEvent);
	return { map, element, click };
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
