import { describe, expect, it } from "vitest";
import { plannedFlights } from "../src/plans/plannedFlights.ts";
import { flightId, planFlight, planRequest, planResponse } from "./plans.ts";

const request = planRequest;

describe("plannedFlights", () => {
	it("orders the flights by launch time, whatever order they were ranked in", () => {
		const { flights, notes } = plannedFlights(
			planResponse(
				planFlight(5, { parameters: { descent_rate: 8 } }),
				planFlight(1, { parameters: { descent_rate: 6 } }),
			),
			request(),
		);

		expect(flights[0]?.start.time.getTime()).toBeLessThan(
			flights[1]?.start.time.getTime() as number,
		);
		expect(notes).toEqual(["Descent 6 m/s", "Descent 8 m/s"]);
	});

	it("takes the burst point from the apex", () => {
		const [flight] = plannedFlights(
			planResponse(planFlight(0)),
			request(),
		).flights;

		expect(flight?.turningPoint?.altitude).toBe(30_000);
		expect(flight?.provider).toBeNull();
	});

	it("notes only the parameters that were left for the search to choose", () => {
		const { notes } = plannedFlights(
			planResponse(planFlight(0)),
			request({
				ascent_rate: { min: 4, max: 6 },
				burst_altitude: { min: 28_000, max: 32_000 },
			}),
		);

		expect(notes).toEqual(["Ascent 5 m/s · Burst 30000 m · Descent 7.3 m/s"]);
	});

	it("shows a float duration in hours", () => {
		const flight = planFlight(0, {
			profile: "float",
			parameters: { float_altitude: 12_000, float_duration: 5400 },
			trajectory: {
				apex: null,
				points: [
					{
						datetime: "2026-05-01T10:15:30Z",
						latitude: 52,
						longitude: 0,
						altitude: 100,
					},
					{
						datetime: "2026-05-01T11:15:30Z",
						latitude: 52,
						longitude: 0.4,
						altitude: 12_000,
					},
					{
						datetime: "2026-05-01T12:15:30Z",
						latitude: 52,
						longitude: 0.8,
						altitude: 12_000,
					},
				],
			},
		});

		const planned = plannedFlights(
			planResponse(flight),
			request({
				profile: "float",
				float_altitude: { min: 11_000, max: 13_000 },
				float_duration: { min: 3600, max: 7200 },
			}),
		);

		expect(planned.notes).toEqual(["Float 12000 m · Float for 1.5 h"]);
		expect(planned.flights[0]?.turningPoint?.altitude).toBe(12_000);
	});

	it("passes on the credits and has nothing to say when nothing was adjusted", () => {
		const planned = plannedFlights(
			planResponse(planFlight(0)),
			request({ descent_rate: 7 }),
		);

		expect(planned.attributions).toEqual(["Data from NOAA."]);
		expect(planned.notes).toEqual([""]);
	});

	it("skips a flight without a path", () => {
		const empty = planFlight(0, { trajectory: { points: [] } });

		expect(plannedFlights(planResponse(empty), request()).flights).toEqual([]);
	});

	it("gives each flight an identifier and a prediction of its own to export", () => {
		const planned = plannedFlights(
			planResponse(planFlight(1), planFlight(0)),
			request(),
		);

		expect(planned.flights.map((flight) => flight.id)).toEqual([
			flightId(0),
			flightId(1),
		]);
		expect(planned.predictions.map((p) => p.flights.length)).toEqual([1, 1]);
		expect(planned.predictions[0]?.flights[0]).toBe(planned.flights[0]);
		expect(planned.predictions[0]?.response.output.predictions[0]?.id).toBe(
			flightId(0),
		);
	});
});
