import { expect, it } from "vitest";
import { warningKind } from "../src/ui/noticeKinds.ts";

it.each([
	[
		"GFS data lacks coverage between 100 hPa and 50 hPa (16 to 20 km). You may notice an unexpected diversion.",
		"coverage-gap",
	],
	[
		"GFS data does not reach the highest part of this flight, so it was left out there.",
		"data-above-top",
	],
	[
		"GFS data does not cover the time of this whole flight, so it was left out for part of it.",
		"data-missing-time",
	],
	[
		"The trajectory went above the highest forecast wind level. Wind data will be unreliable there.",
		"above-all-levels",
	],
	["The latest GFS forecast is more than 12 hours old.", "stale-forecast"],
	["The latest GFS forecast is out of date.", "stale-forecast"],
	[
		"The search stopped after 2 of 4 launch times because it ran out of time.",
		"search-stopped",
	],
	[
		"Each launch time was tried at most 9 times because the window is large.",
		"search-budget",
	],
	["2 of 5 launch times could not be predicted.", "partial-failure"],
	[
		"3 flights tried could not be predicted and were skipped.",
		"partial-failure",
	],
])("recognises %s", (message, kind) => {
	expect(warningKind(message)).toBe(kind);
});

it("leaves an unfamiliar warning without a kind", () => {
	expect(warningKind("Something new.")).toBeUndefined();
});
