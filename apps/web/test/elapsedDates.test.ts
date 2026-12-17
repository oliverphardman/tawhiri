import { describe, expect, it } from "vitest";
import { newCondition, type PlanDraft } from "../src/plans/draft.ts";
import { elapsedDates, hasElapsed } from "../src/plans/elapsedDates.ts";
import { TimeZone } from "../src/time/timeZone.ts";
import { NOW } from "./fixtures.ts";
import { utc } from "./page.ts";

function draft(window: Partial<PlanDraft["window"]> = {}): PlanDraft {
	return {
		latitude: 52,
		longitude: 0,
		altitude: null,
		profile: "standard",
		ascentRate: { min: "5", max: "" },
		targetAltitude: { min: "30000", max: "" },
		descentRate: { min: "5", max: "" },
		floatDuration: { min: "1", max: "" },
		window: {
			startDate: "",
			endDate: "",
			startTime: "",
			endTime: "",
			weekdays: [],
			intervalMinutes: "60",
			...window,
		},
		rules: [],
		providers: [],
		pointSeconds: 60,
	};
}

describe("elapsedDates", () => {
	it("finds nothing wrong with a window in the future", () => {
		const elapsed = elapsedDates(
			draft({ startDate: "2026-05-02", endDate: "2026-05-03" }),
			utc,
			NOW,
		);
		expect(elapsed).toEqual({ fields: [], whens: [] });
		expect(hasElapsed(elapsed)).toBe(false);
	});

	it("finds nothing wrong with a window that has no dates", () => {
		expect(hasElapsed(elapsedDates(draft(), utc, NOW))).toBe(false);
	});

	it("flags a start date before today", () => {
		expect(
			elapsedDates(draft({ startDate: "2026-04-30" }), utc, NOW).fields,
		).toEqual(["plan-start-date"]);
	});

	it("flags the start time too when the start is earlier today", () => {
		expect(
			elapsedDates(
				draft({ startDate: "2026-05-01", startTime: "09:00" }),
				utc,
				NOW,
			).fields,
		).toEqual(["plan-start-date", "plan-start-time"]);
	});

	it("accepts a start later today", () => {
		expect(
			hasElapsed(
				elapsedDates(
					draft({ startDate: "2026-05-01", startTime: "11:00" }),
					utc,
					NOW,
				),
			),
		).toBe(false);
	});

	it("flags an end date that has passed", () => {
		expect(
			elapsedDates(
				draft({ startDate: "2026-05-02", endDate: "2026-04-30" }),
				utc,
				NOW,
			).fields,
		).toEqual(["plan-end-date"]);
	});

	it("goes by the date in the chosen time zone", () => {
		const auckland = new TimeZone(() => "Pacific/Auckland");
		const window = { startDate: "2026-05-01", startTime: "23:00" };

		expect(hasElapsed(elapsedDates(draft(window), auckland, NOW))).toBe(false);
		expect(hasElapsed(elapsedDates(draft(window), utc, NOW))).toBe(false);
		expect(
			hasElapsed(
				elapsedDates(
					draft({ startDate: "2026-05-01", startTime: "22:00" }),
					auckland,
					NOW,
				),
			),
		).toBe(true);
	});

	it("flags the dates of rules, which are in UTC", () => {
		const past = newCondition();
		past.when = {
			kind: "clock",
			startTime: "10:00",
			endTime: "11:00",
			date: "2026-04-30",
			weekdays: [],
		};
		const today = newCondition();
		today.when = { ...past.when, date: "2026-05-01" };
		const every = newCondition();
		every.when = { ...past.when, date: "" };
		const plan = {
			...draft(),
			rules: [{ conditions: [past], requirements: [today, every] }],
		};

		const elapsed = elapsedDates(plan, utc, NOW);

		expect(elapsed.whens).toEqual([past.when]);
		expect(hasElapsed(elapsed)).toBe(true);
	});
});
