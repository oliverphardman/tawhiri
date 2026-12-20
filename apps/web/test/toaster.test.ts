import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PreferenceStore } from "../src/preferences/preferences.ts";
import { byId } from "../src/ui/dom.ts";
import { INFORMATION_MILLISECONDS, Toaster } from "../src/ui/toaster.ts";
import { loadPage } from "./page.ts";

beforeEach(() => {
	vi.useFakeTimers();
	loadPage();
});

afterEach(() => vi.useRealTimers());

const preferences = () => new PreferenceStore(window.localStorage, false);
const toaster = () => new Toaster(byId("toasts"), preferences());
const mute = () =>
	byId("toasts").querySelector<HTMLElement>('[title="Don\'t show again"]');
const shown = () => [...byId("toasts").children];
const dismiss = () => byId("toasts").querySelector("button");
const finishAnimations = () => {
	for (const toast of shown()) {
		toast.dispatchEvent(new Event("animationend"));
	}
};
const send = (event: string) => shown()[0]?.dispatchEvent(new Event(event));

describe("Toaster", () => {
	it("offers to hide a recognised kind of notice for good", () => {
		const toasts = toaster();
		toasts.inform("Found 3 flights.", "found-flights");
		toasts.warn("The latest GFS forecast is out of date.", {
			dismissable: true,
		});
		toasts.warn("Something unfamiliar.", { dismissable: true });
		toasts.inform("Copied.");
		expect(
			shown().map((toast) => Boolean(toast.querySelector(".icon"))),
		).toEqual([true, true, false, false]);
	});

	it("can show a hidden kind again when asked to", () => {
		const first = toaster();
		first.warn("The latest GFS forecast is out of date.", {
			dismissable: true,
		});
		mute()?.click();
		finishAnimations();
		first.warn("The latest GFS forecast is out of date.", {
			dismissable: true,
			ignoreMuting: true,
		});
		expect(shown()).toHaveLength(1);
	});

	it("hides every toast of that kind and remembers the choice", () => {
		const toasts = toaster();
		toasts.warn("The latest GFS forecast is out of date.", {
			dismissable: true,
		});
		toasts.warn("The latest ICON forecast is out of date.", {
			dismissable: true,
		});
		mute()?.click();
		finishAnimations();
		expect(shown()).toEqual([]);
		expect(preferences().get("mutedNotices")).toEqual(["stale-forecast"]);

		const later = toaster();
		later.warn("The latest GFS forecast is out of date.", {
			dismissable: true,
		});
		later.warn("Something unfamiliar.", { dismissable: true });
		expect(shown()).toHaveLength(1);
	});

	it("labels each kind of toast and shows its text as text", () => {
		const toasts = toaster();
		toasts.inform("<b>Saved.</b>");
		toasts.warn("Out of date.", { dismissable: true });
		expect(
			shown().map((toast) => toast.querySelector("p")?.textContent),
		).toEqual(["<b>Saved.</b>", "Out of date."]);
		expect(
			shown().map((toast) => toast.querySelector("strong")?.textContent),
		).toEqual(["Information", "Warning"]);
	});

	it("keeps an error until it is dismissed", () => {
		toaster().fail("Down.");
		vi.advanceTimersByTime(INFORMATION_MILLISECONDS * 2);
		expect(shown()[0]?.className).toContain("error");
		expect(shown()[0]?.querySelector("strong")?.textContent).toBe("Error");
		dismiss()?.click();
		finishAnimations();
		expect(shown()).toEqual([]);
	});

	it("closes information by itself, but not warnings", () => {
		const toasts = toaster();
		toasts.inform("Copied.");
		toasts.warn("Out of date.", { dismissable: true });
		vi.advanceTimersByTime(INFORMATION_MILLISECONDS);
		finishAnimations();
		expect(shown()).toHaveLength(1);
		expect(shown()[0]?.className).toContain("warning");
	});

	it("waits while a toast is hovered over", () => {
		toaster().inform("Copied.");
		send("pointerenter");
		vi.advanceTimersByTime(INFORMATION_MILLISECONDS * 2);
		expect(shown()).toHaveLength(1);
		send("pointerleave");
		vi.advanceTimersByTime(INFORMATION_MILLISECONDS);
		finishAnimations();
		expect(shown()).toHaveLength(0);
	});

	it("waits while a toast has focus, even once the pointer leaves", () => {
		toaster().inform("Copied.");
		dismiss()?.focus();
		send("pointerleave");
		vi.advanceTimersByTime(INFORMATION_MILLISECONDS * 2);
		expect(shown()).toHaveLength(1);
		dismiss()?.blur();
		vi.advanceTimersByTime(INFORMATION_MILLISECONDS);
		finishAnimations();
		expect(shown()).toHaveLength(0);
	});

	it("offers a close button only on dismissable toasts", () => {
		const toasts = toaster();
		toasts.warn("Stays.", { dismissable: false });
		expect(dismiss()).toBeNull();
		toasts.warn("Goes.", { dismissable: true });
		dismiss()?.click();
		finishAnimations();
		expect(shown().map((toast) => toast.textContent)).toEqual([
			"WarningStays.",
		]);
	});

	it("does not stack the same message", () => {
		const toasts = toaster();
		toasts.inform("Copied.");
		toasts.inform("Copied.");
		expect(shown()).toHaveLength(1);
	});

	it("removes every toast when cleared", () => {
		const toasts = toaster();
		toasts.warn("Out of date.", { dismissable: true });
		toasts.clear();
		expect(shown()[0]?.classList).toContain("leaving");
		finishAnimations();
		expect(shown()).toHaveLength(0);
	});

	it("keeps a closed toast until its animation ends", () => {
		toaster().warn("Goes.", { dismissable: true });
		dismiss()?.click();
		dismiss()?.click();
		expect(shown()).toHaveLength(1);
		finishAnimations();
		expect(shown()).toHaveLength(0);
	});
});
