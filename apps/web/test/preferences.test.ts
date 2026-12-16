import { beforeEach, expect, it } from "vitest";
import { PreferenceStore } from "../src/preferences/preferences.ts";

beforeEach(() => window.localStorage.clear());

it("starts without animation when less motion is asked for", () => {
	expect(new PreferenceStore(window.localStorage, true).get("animate")).toBe(
		false,
	);
});

it("remembers choices", () => {
	const first = new PreferenceStore(window.localStorage, false);
	first.set("playbackSpeed", 4);
	first.set("panelCollapsed", true);
	first.set("timeZone", "Asia/Tokyo");
	const next = new PreferenceStore(window.localStorage, false);
	expect(next.get("playbackSpeed")).toBe(4);
	expect(next.get("panelCollapsed")).toBe(true);
	expect(next.get("timeZone")).toBe("Asia/Tokyo");
});

it.each([
	"nonsense",
	'{"animate":"yes","playbackSpeed":99,"timeZone":"Mars/Olympus"}',
])("ignores stored %s", (stored) => {
	window.localStorage.setItem("tawhiri.preferences", stored);
	const preferences = new PreferenceStore(window.localStorage, false);
	expect(preferences.get("animate")).toBe(true);
	expect(preferences.get("playbackSpeed")).toBe(1);
	expect(preferences.get("timeZone")).toBeNull();
});
