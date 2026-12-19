import { beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "../src/ui/dom.ts";
import { fillPosition } from "../src/ui/pointPicker.ts";
import { pointTool } from "./pointTool.ts";

function setUp() {
	const map = pointTool();
	const latitude = create("input", {});
	const longitude = create("input", {});
	const picked = vi.fn();
	const toggle = map.picker.toggle([latitude, longitude], picked);
	document.body.replaceChildren(toggle, latitude, longitude);
	return { map, toggle, latitude, longitude, picked };
}

beforeEach(() => {
	document.body.replaceChildren();
});

describe("PointPicker", () => {
	it("waits for a click once its toggle is pressed", () => {
		const { toggle, map } = setUp();

		expect(map.picking).toBe(false);
		expect(toggle.getAttribute("aria-pressed")).toBe("false");
		expect(toggle.getAttribute("aria-label")).toBe("Pick on map");
	});

	it("marks the fields and says what to do while picking", () => {
		const s = setUp();

		s.toggle.click();

		expect(s.map.picking).toBe(true);
		expect(s.toggle.getAttribute("aria-pressed")).toBe("true");
		expect(s.toggle.getAttribute("aria-label")).toBe("Click the map");
		expect(s.latitude.classList.contains("picking")).toBe(true);
		expect(s.longitude.classList.contains("picking")).toBe(true);
	});

	it("passes on one click, then stops until the toggle is pressed again", () => {
		const s = setUp();
		s.toggle.click();

		s.map.click({ latitude: 1, longitude: 2 });
		s.map.click({ latitude: 3, longitude: 4 });

		expect(s.picked.mock.calls).toEqual([[{ latitude: 1, longitude: 2 }]]);
		expect(s.map.picking).toBe(false);
		expect(s.toggle.getAttribute("aria-pressed")).toBe("false");
		expect(s.toggle.getAttribute("aria-label")).toBe("Pick on map");
		expect(s.latitude.classList.contains("picking")).toBe(false);

		s.toggle.click();
		s.map.click({ latitude: 5, longitude: 6 });

		expect(s.picked).toHaveBeenLastCalledWith({ latitude: 5, longitude: 6 });
	});

	it("stops when the toggle is pressed again", () => {
		const s = setUp();
		s.toggle.click();

		s.toggle.click();

		expect(s.map.picking).toBe(false);
		expect(s.map.stop).toHaveBeenCalledOnce();
		expect(s.latitude.classList.contains("picking")).toBe(false);
		expect(s.toggle.getAttribute("aria-label")).toBe("Pick on map");
	});

	it("stops on Escape, and ignores other keys", () => {
		const s = setUp();
		s.toggle.click();

		document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
		expect(s.map.picking).toBe(true);
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

		expect(s.map.picking).toBe(false);
	});

	it("hands over to another toggle, so only one is picking", () => {
		const s = setUp();
		const other = create("input", {});
		const otherToggle = s.map.picker.toggle([other], vi.fn());
		s.toggle.click();

		otherToggle.click();

		expect(s.toggle.getAttribute("aria-pressed")).toBe("false");
		expect(s.latitude.classList.contains("picking")).toBe(false);
		expect(otherToggle.getAttribute("aria-pressed")).toBe("true");
		expect(other.classList.contains("picking")).toBe(true);
		expect(s.map.stop).toHaveBeenCalledOnce();
	});

	it("tells listeners when picking starts, but not when it ends", () => {
		const s = setUp();
		const started = vi.fn();
		s.map.picker.onStart(started);

		s.toggle.click();
		s.toggle.click();

		expect(started).toHaveBeenCalledOnce();
	});

	it("can be stopped from outside, and does nothing when idle", () => {
		const s = setUp();
		s.map.picker.stop();
		s.toggle.click();

		s.map.picker.stop();

		expect(s.map.picking).toBe(false);
		expect(s.map.stop).toHaveBeenCalledOnce();
	});
});

describe("fillPosition", () => {
	it("types the position to four places, so every listener hears of it", () => {
		const latitude = create("input", {});
		const longitude = create("input", {});
		const heard: string[] = [];
		for (const input of [latitude, longitude]) {
			for (const type of ["input", "change"]) {
				input.addEventListener(type, () =>
					heard.push(`${type}:${input.value}`),
				);
			}
		}

		fillPosition(latitude, longitude, {
			latitude: 51.50074,
			longitude: -0.12463,
		});

		expect(latitude.value).toBe("51.5007");
		expect(longitude.value).toBe("-0.1246");
		expect(heard).toEqual([
			"input:51.5007",
			"change:51.5007",
			"input:-0.1246",
			"change:-0.1246",
		]);
	});
});
