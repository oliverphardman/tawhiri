import { describe, expect, it } from "vitest";
import {
	entryOfFlight,
	predictionOfFlight,
	settingsOfFlight,
} from "../src/flights/flightPrediction.ts";
import { isIdentifier } from "../src/flights/identifier.ts";
import { NOW } from "./fixtures.ts";
import { flightId, planFlight } from "./plans.ts";

describe("settingsOfFlight", () => {
	it("gives the settings that predict the flight again", () => {
		expect(settingsOfFlight(planFlight(0))).toEqual({
			latitude: 52,
			longitude: 0,
			altitude: 10,
			time: NOW,
			ascentRate: 5,
			targetAltitude: 30_000,
			descentRate: 7.25,
			profile: "standard",
			frequency: "daily",
			windowDays: 1,
			providers: ["noaa"],
			individual: false,
			pointSeconds: 60,
		});
	});

	it("takes a float flight's altitude as its target", () => {
		const flight = planFlight(0, {
			profile: "float",
			parameters: { float_altitude: 12_000, float_duration: 3600 },
		});
		expect(settingsOfFlight(flight)).toMatchObject({
			profile: "float",
			targetAltitude: 12_000,
			altitude: null,
		});
	});
});

describe("predictionOfFlight", () => {
	it("shows the flight, and exports it as the API described it", () => {
		const prediction = predictionOfFlight(planFlight(0));

		expect(prediction.flights).toHaveLength(1);
		expect(prediction.flights[0]?.id).toBe(flightId(0));
		expect(prediction.attributions).toEqual(["Data from NOAA."]);
		expect(prediction.response.params?.datasets).toEqual({
			noaa: "2026-05-01T06:00:00Z",
		});
		expect(prediction.response.output.predictions).toEqual([
			entryOfFlight(planFlight(0)),
		]);
	});

	it("has nothing to show for a flight that failed", () => {
		const failed = planFlight(0, {
			trajectory: undefined,
			error: { title: "Prediction failed", detail: "Outside the forecast." },
		});

		const prediction = predictionOfFlight(failed);

		expect(prediction.flights).toEqual([]);
		expect(prediction.failure).toBe("Outside the forecast.");
	});
});

describe("Prediction.only", () => {
	it("keeps just the flight asked for, in the flights and the response", () => {
		const prediction = predictionOfFlight(planFlight(0));
		expect(prediction.only(0).flights).toEqual(prediction.flights);
		expect(prediction.only(5)).toBe(prediction);
	});
});

describe("isIdentifier", () => {
	it.each([flightId(1), "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"])(
		"accepts %s",
		(id) => {
			expect(isIdentifier(id)).toBe(true);
		},
	);

	it.each([null, "", "../plans", "abc", `${flightId(1)}/x`, "g".repeat(36)])(
		"refuses %s",
		(id) => {
			expect(isIdentifier(id)).toBe(false);
		},
	);
});
