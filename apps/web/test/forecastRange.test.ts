import { beforeEach, describe, expect, it } from "vitest";
import { TimeZone } from "../src/time/timeZone.ts";
import { limitDates } from "../src/ui/forecastRange.ts";
import { NOW } from "./fixtures.ts";
import { input, loadPage, utc } from "./page.ts";

beforeEach(loadPage);

describe("limitDates", () => {
	it.each(["date", "plan-start-date", "plan-end-date"])(
		"limits %s to today and the next 14 days",
		(id) => {
			limitDates(utc, NOW);

			expect(input(id).min).toBe("2026-05-01");
			expect(input(id).max).toBe("2026-05-15");
		},
	);

	it("counts days in the chosen time zone", () => {
		limitDates(
			new TimeZone(() => "Pacific/Auckland"),
			new Date("2026-05-01T20:00:00Z"),
		);

		expect(input("date").min).toBe("2026-05-02");
		expect(input("date").max).toBe("2026-05-16");
	});
});
