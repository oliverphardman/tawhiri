import { describe, expect, it } from "vitest";
import { toCsv, toKml } from "../src/prediction/export.ts";
import { Flight, normaliseLongitude } from "../src/prediction/flight.ts";
import { distanceKm } from "../src/prediction/geography.ts";
import { entry } from "./fixtures.ts";

const path: [number, number][] = [
	[0, 100],
	[1, 20_000],
	[2, 30_000],
	[3, 50],
];

describe("Flight", () => {
	it("takes the burst from the apex", () => {
		const flight = Flight.fromEntry(entry(path, 2), "standard", 0);
		expect(flight?.turningPoint?.altitude).toBe(30_000);
		expect(flight?.start.altitude).toBe(100);
		expect(flight?.end.altitude).toBe(50);
		expect(flight?.durationSeconds).toBe(3 * 3600);
	});

	it("finds where a float levels off", () => {
		const flight = Flight.fromEntry(entry(path), "float", 20_000);
		expect(flight?.turningPoint?.longitude).toBe(1);
	});

	it("puts a reverse prediction in the order it was flown", () => {
		const flight = Flight.fromEntry(entry(path), "reverse", 0);
		expect(flight?.start.altitude).toBe(50);
		expect(flight?.turningPoint).toBeNull();
	});

	it("keeps a path across the antimeridian continuous", () => {
		const flight = Flight.fromEntry(
			entry([
				[179, 0],
				[181, 0],
			]),
			"standard",
			0,
		);
		expect(flight?.points.map((point) => point.longitude)).toEqual([179, 181]);
		expect(normaliseLongitude(181)).toBe(-179);
	});

	it("is absent when the prediction failed", () => {
		const failed = { commence_datetime: "", warnings: [] };
		expect(Flight.fromEntry(failed, "standard", 0)).toBeNull();
	});
});

describe("exports", () => {
	const flight = Flight.fromEntry(entry(path, 2), "standard", 0) as Flight;

	it("writes a CSV row for each point", () => {
		const lines = toCsv([flight]).trim().split("\n");
		expect(lines).toHaveLength(5);
		expect(lines[1]).toBe(
			"2026-05-01T10:15:30.000Z,2026-05-01T10:15:30.000Z,52.000000,0.000000,100.0",
		);
	});

	it("writes KML with escaped attributions", () => {
		const kml = toKml([flight], ["Data & <credit>"]);
		expect(kml).toContain("Data &amp; &lt;credit>");
		expect(kml).toContain("<coordinates>0,52,100 1,52,20000");
		const document = new DOMParser().parseFromString(kml, "application/xml");
		expect(document.querySelector("parsererror")).toBeNull();
	});
});

it("measures great circle distance", () => {
	const degree = distanceKm(
		{ latitude: 0, longitude: 0 },
		{ latitude: 0, longitude: 1 },
	);
	expect(degree).toBeCloseTo(111.19, 2);
});
