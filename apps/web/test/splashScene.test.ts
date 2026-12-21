import { describe, expect, it } from "vitest";
import { splashScene } from "../src/splash/splashScene.ts";

function parse(markup: string): Document {
	return new DOMParser().parseFromString(markup, "image/svg+xml");
}

describe("splash scene", () => {
	it("is well-formed SVG of the size asked for", () => {
		const svg = parse(splashScene(390, 844)).documentElement;
		expect(svg.nodeName).toBe("svg");
		expect(svg.getAttribute("viewBox")).toBe("0 0 390 844");
	});

	it("draws the same stars every time", () => {
		expect(splashScene(390, 844)).toBe(splashScene(390, 844));
	});

	it("leaves the balloon out of the still image", () => {
		expect(
			parse(splashScene(390, 844)).querySelector(".splash-balloon"),
		).toBeNull();
		expect(
			parse(splashScene(390, 844, { withBalloon: true })).querySelector(
				".splash-balloon",
			),
		).not.toBeNull();
	});

	it("loops the wiggle of the string without a jump", () => {
		const frames = parse(
			splashScene(390, 844, { withBalloon: true, wiggle: true }),
		)
			.querySelector("animate")
			?.getAttribute("values")
			?.split(";");
		expect(frames?.at(-1)).toBe(frames?.[0]);
		expect(frames?.[1]).not.toBe(frames?.[0]);
	});
});
