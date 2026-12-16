import { describe, expect, it } from "vitest";
import { isTimeZone, TimeZone } from "../src/time/timeZone.ts";

const zone = (name: string) => new TimeZone(() => name);

describe("TimeZone", () => {
	it("shows an instant in its zone", () => {
		const instant = new Date("2026-05-01T23:30:00Z");
		expect(zone("UTC").format(instant)).toBe("1 May, 23:30");
		expect(zone("Europe/London").format(instant)).toBe("2 May, 00:30");
		expect(zone("Europe/London").abbreviation(instant)).toBe("BST");
		expect(zone("Asia/Kolkata").wallClock(instant)).toEqual({
			date: "2026-05-02",
			time: "05:00",
		});
	});

	it.each([
		["UTC", "2026-05-01", "10:15", "2026-05-01T10:15:00.000Z"],
		["Europe/London", "2026-01-01", "10:15", "2026-01-01T10:15:00.000Z"],
		["Europe/London", "2026-03-29", "02:30", "2026-03-29T01:30:00.000Z"],
		["Europe/London", "2026-03-29", "00:30", "2026-03-29T00:30:00.000Z"],
		["America/New_York", "2026-03-08", "03:00", "2026-03-08T07:00:00.000Z"],
		["Australia/Adelaide", "2026-05-01", "00:00", "2026-04-30T14:30:00.000Z"],
	])("reads a time in %s on %s at %s", (name, date, time, expected) => {
		expect(zone(name).instant(date, time).toISOString()).toBe(expected);
	});

	it("is invalid until both the date and time are given", () => {
		expect(zone("UTC").instant("2026-05-01", "").getTime()).toBeNaN();
	});

	it("recognises zone names", () => {
		expect(isTimeZone("Europe/London")).toBe(true);
		expect(isTimeZone("Europe/Nowhere")).toBe(false);
	});
});
