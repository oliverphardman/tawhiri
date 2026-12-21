import { beforeEach, describe, expect, it } from "vitest";
import { SplashIntro } from "../src/splash/splashIntro.ts";

type Size = { width: number; height: number };

function play({
	standalone = true,
	inner = { width: 390, height: 797 } as Size,
} = {}) {
	const element = document.createElement("div");
	document.body.append(element);
	new SplashIntro(element, {
		innerWidth: inner.width,
		innerHeight: inner.height,
		screen: { width: 390, height: 844 } as Screen,
		matchMedia: () => ({ matches: standalone }) as MediaQueryList,
	}).play();
	return element;
}

const viewBox = (element: HTMLElement) =>
	element.querySelector("svg")?.getAttribute("viewBox");

const endAnimation = (target: Element) =>
	target.dispatchEvent(new Event("animationend", { bubbles: true }));

describe("splash intro", () => {
	beforeEach(() => document.body.replaceChildren());

	it("is removed at once in a browser tab", () => {
		expect(play({ standalone: false }).isConnected).toBe(false);
	});

	it("draws at the screen's height, under the status bar too", () => {
		expect(viewBox(play())).toBe("0 0 390 844");
		expect(viewBox(play({ inner: { width: 844, height: 390 } }))).toBe(
			"0 0 844 390",
		);
	});

	it("draws at the window's size when narrower than the screen", () => {
		expect(viewBox(play({ inner: { width: 320, height: 600 } }))).toBe(
			"0 0 320 600",
		);
	});

	it("stays until the swipe ends, not just the balloon's flight", () => {
		const element = play();
		endAnimation(element.querySelector("svg") as Element);
		expect(element.isConnected).toBe(true);
		endAnimation(element);
		expect(element.isConnected).toBe(false);
	});

	it("can be skipped with a tap", () => {
		const element = play();
		element.click();
		expect(element.isConnected).toBe(false);
	});
});
