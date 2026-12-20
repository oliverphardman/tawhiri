import { describe, expect, it } from "vitest";
import {
	fromPermalink,
	settingsFromLink,
	toPermalink,
} from "../src/prediction/permalink.ts";
import { settings } from "./fixtures.ts";

describe("permalinks", () => {
	it.each([
		settings({ altitude: 10, time: new Date("2026-05-02T09:00:00Z") }),
		settings({ profile: "float", providers: ["noaa", "ecmwf"] }),
		settings({ pointSeconds: 30 }),
		settings({ frequency: "6_hour", windowDays: 3 }),
		settings({ frequency: "2_hour", windowDays: 7 }),
		settings({ frequency: "daily", windowDays: 14 }),
	])("round trip", (original) => {
		const restored = fromPermalink(toPermalink(original));
		expect({ ...settings(), ...restored }).toEqual({
			...original,
			descentRate: original.descentRate,
		});
	});

	it("reads a link from the original predictor", () => {
		const link = new URLSearchParams(
			"launch_datetime=now&launch_latitude=-34.03&launch_longitude=138.69" +
				"&profile=standard_profile&prediction_type=single&burst_altitude=25000",
		);
		expect(fromPermalink(link)).toEqual({
			latitude: -34.03,
			longitude: 138.69,
			profile: "standard",
			frequency: "daily",
			windowDays: 1,
			targetAltitude: 25_000,
		});
	});

	it("reads a week from a link without a window", () => {
		const link = new URLSearchParams("prediction_type=3_hour");
		expect(fromPermalink(link)).toEqual({
			frequency: "3_hour",
			windowDays: 7,
		});
	});

	it("ignores a frequency it does not offer", () => {
		expect(
			fromPermalink(new URLSearchParams("prediction_type=12_hour")),
		).toEqual({});
	});

	it("restores a whole flight, filling in what the link leaves out", () => {
		const link =
			"launch_latitude=1&launch_longitude=2&dataset_providers=combined";
		expect(settingsFromLink(link)).toMatchObject({
			latitude: 1,
			altitude: null,
			time: null,
			providers: [],
			pointSeconds: 60,
		});
	});

	it("ignores what it does not recognise", () => {
		const link = new URLSearchParams(
			"launch_latitude=north&profile=loop&prediction_type=toString",
		);
		expect(fromPermalink(link)).toEqual({});
	});
});
