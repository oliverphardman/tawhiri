import { describe, expect, it } from "vitest";
import { predictionQuery } from "../src/prediction/query.ts";
import { NOW, settings } from "./fixtures.ts";

const query = (overrides = {}) =>
	Object.fromEntries(predictionQuery(settings(overrides), NOW));

describe("predictionQuery", () => {
	it("leaves the time and altitude to the API when launching now", () => {
		expect(query()).toEqual({
			launch_latitude: "52.2",
			launch_longitude: "0.1",
			ascent_rate: "5",
			burst_altitude: "30000",
			descent_rate: "6",
			include_params: "true",
		});
	});

	it("sends a chosen time, altitude and forecast", () => {
		expect(
			query({
				time: new Date("2026-05-02T09:05:00Z"),
				altitude: 120,
				providers: ["ecmwf", "noaa"],
				pointSeconds: 30,
			}),
		).toMatchObject({
			commence_window_start_date: "2026-05-02",
			commence_window_start_time: "09:05",
			launch_altitude: "120",
			dataset_providers: "ecmwf,noaa",
			trajectory_prediction_interval: "30",
		});
	});

	it("ends a float a day after launch", () => {
		const float = query({ profile: "float", targetAltitude: 20_000 });
		expect(float).toMatchObject({
			profile: "float",
			float_altitude: "20000",
			conclude_datetime: "2026-05-02T10:16:00.000Z",
		});
		expect(float).not.toHaveProperty("burst_altitude");
	});

	it("asks for a reverse prediction", () => {
		const reverse = query({ profile: "reverse", altitude: 5000 });
		expect(reverse).toMatchObject({ time_direction: "-1" });
		expect(reverse).not.toHaveProperty("descent_rate");
	});

	it.each([
		[1, "2026-05-02"],
		[3, "2026-05-04"],
		[7, "2026-05-08"],
	] as const)(
		"covers %i days with a daily window that wraps round the clock",
		(windowDays, end) => {
			expect(
				query({
					frequency: "3_hour",
					windowDays,
					time: new Date("2026-05-02T09:00:00Z"),
				}),
			).toMatchObject({
				commence_window_start_date: "2026-05-02",
				commence_window_start_time: "09:00",
				commence_window_end_date: end,
				commence_window_end_time: "06:00",
				commence_interval: "10800",
			});
		},
	);

	it("predicts a single launch for a daily frequency over today", () => {
		const single = query({ frequency: "daily", windowDays: 1 });
		expect(single).not.toHaveProperty("commence_window_end_date");
		expect(single).not.toHaveProperty("commence_interval");
	});

	it("starts a series that begins now a little ahead", () => {
		expect(query({ frequency: "1_hour", windowDays: 7 })).toMatchObject({
			commence_window_start_time: "10:17",
			commence_window_end_time: "09:17",
		});
	});

	it("repeats a daily series at one time of day", () => {
		const daily = query({ frequency: "daily", windowDays: 7 });
		expect(daily).toMatchObject({ commence_window_end_date: "2026-05-07" });
		expect(daily).not.toHaveProperty("commence_window_end_time");
		expect(daily).not.toHaveProperty("commence_interval");
	});

	it.each([
		[{ latitude: Number.NaN }, "number"],
		[{ targetAltitude: Number.NaN }, "number"],
		[{ profile: "reverse" }, "altitude"],
		[
			{ profile: "float", frequency: "daily", windowDays: 3 },
			"standard profile",
		],
		[{ profile: "float", frequency: "1_hour" }, "standard profile"],
		[{ time: new Date("2026-05-01T10:14:59Z") }, "past"],
		[{ pointSeconds: 1 }, "spacing"],
	] as const)("rejects %o", (overrides, message) => {
		expect(() => query(overrides)).toThrow(message);
	});

	it.each([
		[
			{ latitude: Number.NaN, descentRate: Number.NaN },
			["latitude", "descentRate"],
		],
		[{ profile: "reverse", altitude: null }, ["altitude"]],
		[{ time: new Date("2026-05-01T10:14:59Z") }, ["time"]],
		[{ pointSeconds: 1 }, ["pointSeconds"]],
	] as const)("names the settings %o that failed", (overrides, fields) => {
		expect(() => query(overrides)).toThrow(expect.objectContaining({ fields }));
	});

	it("accepts the current minute", () => {
		expect(() =>
			query({ time: new Date("2026-05-01T10:15:00Z") }),
		).not.toThrow();
	});
});
