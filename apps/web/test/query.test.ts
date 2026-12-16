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
			conclude_datetime: "2026-05-02T10:15:30.000Z",
		});
		expect(float).not.toHaveProperty("burst_altitude");
	});

	it("asks for a reverse prediction", () => {
		const reverse = query({ profile: "reverse", altitude: 5000 });
		expect(reverse).toMatchObject({ time_direction: "-1" });
		expect(reverse).not.toHaveProperty("descent_rate");
	});

	it("covers a week with a daily window that wraps round the clock", () => {
		expect(
			query({ repeat: "3_hour", time: new Date("2026-05-02T09:00:00Z") }),
		).toMatchObject({
			commence_window_start_date: "2026-05-02",
			commence_window_start_time: "09:00",
			commence_window_end_date: "2026-05-08",
			commence_window_end_time: "06:00",
			commence_interval: "10800",
		});
	});

	it("starts a series that begins now a little ahead", () => {
		expect(query({ repeat: "1_hour" })).toMatchObject({
			commence_window_start_time: "10:17",
			commence_window_end_time: "09:17",
		});
	});

	it("repeats a daily series at one time of day", () => {
		const daily = query({ repeat: "daily" });
		expect(daily).toMatchObject({ commence_window_end_date: "2026-05-07" });
		expect(daily).not.toHaveProperty("commence_window_end_time");
		expect(daily).not.toHaveProperty("commence_interval");
	});

	it.each([
		[{ latitude: Number.NaN }, "number"],
		[{ targetAltitude: Number.NaN }, "number"],
		[{ profile: "reverse" }, "altitude"],
		[{ profile: "float", repeat: "daily" }, "standard profile"],
		[{ time: new Date("2026-05-01T10:14:59Z") }, "past"],
		[{ pointSeconds: 1 }, "spacing"],
	] as const)("rejects %o", (overrides, message) => {
		expect(() => query(overrides)).toThrow(message);
	});

	it("accepts the current minute", () => {
		expect(() =>
			query({ time: new Date("2026-05-01T10:15:00Z") }),
		).not.toThrow();
	});
});
