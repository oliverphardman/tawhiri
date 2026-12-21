import { beforeEach, describe, expect, it } from "vitest";
import { SplashIntro } from "../src/splash/splashIntro.ts";

function intro({ standalone = true, reducedMotion = false } = {}) {
	const element = document.createElement("div");
	document.body.append(element);
	const done = new SplashIntro(element, {
		innerWidth: 390,
		innerHeight: 844,
		matchMedia: (query: string) =>
			({
				matches: query.includes("standalone") ? standalone : reducedMotion,
			}) as MediaQueryList,
	}).play();
	return { element, done };
}

const endAnimation = (target: Element) =>
	target.dispatchEvent(new Event("animationend", { bubbles: true }));

describe("splash intro", () => {
	beforeEach(() => document.body.replaceChildren());

	it("is removed at once in a browser tab", async () => {
		const { element, done } = intro({ standalone: false });
		await done;
		expect(element.isConnected).toBe(false);
	});

	it("draws at the size of the window", () => {
		const svg = intro().element.querySelector("svg");
		expect(svg?.getAttribute("viewBox")).toBe("0 0 390 844");
	});

	it("wiggles the string unless motion is to be reduced", () => {
		expect(intro().element.querySelector("animate")).not.toBeNull();
		expect(
			intro({ reducedMotion: true }).element.querySelector("animate"),
		).toBeNull();
	});

	it("stays until the swipe ends, not just the balloon's flight", async () => {
		const { element, done } = intro();
		endAnimation(element.querySelector("svg") as Element);
		expect(element.isConnected).toBe(true);
		endAnimation(element);
		await done;
		expect(element.isConnected).toBe(false);
	});

	it("can be skipped with a tap", async () => {
		const { element, done } = intro();
		element.click();
		await done;
		expect(element.isConnected).toBe(false);
	});
});
