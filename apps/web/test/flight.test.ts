import { describe, expect, it } from "vitest";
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

	it("places the balloon between its points", () => {
		const flight = Flight.fromEntry(entry(path, 2), "standard", 0) as Flight;
		const start = flight.start.time.getTime();
		expect(flight.positionAt(start + 1_800_000)).toMatchObject({
			longitude: 0.5,
			altitude: 10_050,
		});
		expect(flight.positionAt(start - 1)).toBe(flight.start);
		expect(flight.positionAt(start + 3_600_000).longitude).toBe(1);
		expect(flight.positionAt(Number.MAX_SAFE_INTEGER)).toBe(flight.end);
	});

	describe("timeNearest", () => {
		const hour = 3_600_000;
		const project = (point: { longitude: number; altitude: number }) => ({
			x: point.longitude * 100,
			y: point.altitude / 100,
		});
		const flight = () =>
			Flight.fromEntry(entry(path, 2), "standard", 0) as Flight;

		it("finds the time part way along a segment", () => {
			const start = flight().start.time.getTime();
			expect(flight().timeNearest({ x: 50, y: 100.5 }, project)).toBeCloseTo(
				start + hour / 2,
				-1,
			);
		});

		it("holds at the ends of the path", () => {
			const { start, end } = flight();
			expect(flight().timeNearest({ x: -500, y: 0 }, project)).toBe(
				start.time.getTime(),
			);
			expect(flight().timeNearest({ x: 900, y: 0 }, project)).toBe(
				end.time.getTime(),
			);
		});

		it("takes the stretch the place is nearest to", () => {
			const start = flight().start.time.getTime();
			const time = flight().timeNearest({ x: 250, y: 300 }, project);
			expect(time).toBeGreaterThan(start + 2 * hour);
		});

		it("copes with a flight that stays in one place", () => {
			const still = Flight.fromEntry(
				entry([
					[0, 0],
					[0, 0],
				]),
				"standard",
				0,
			) as Flight;
			expect(still.timeNearest({ x: 5, y: 5 }, project)).toBe(
				still.start.time.getTime(),
			);
		});
	});

	it("gives the speed of the stretch the balloon is flying", () => {
		const flight = Flight.fromEntry(entry(path, 2), "standard", 0) as Flight;
		const start = flight.start.time.getTime();
		const across =
			(distanceKm(flight.start, { latitude: 52, longitude: 1 }) * 1000) / 3600;

		const climbing = flight.velocityAt(start + 1_800_000);
		expect(climbing.vertical).toBeCloseTo(19_900 / 3600, 5);
		expect(climbing.horizontal).toBeCloseTo(across, 5);
		expect(flight.velocityAt(start + 2.5 * 3_600_000).vertical).toBeCloseTo(
			-29_950 / 3600,
			5,
		);
		expect(flight.velocityAt(start - 1)).toEqual(climbing);
		expect(flight.velocityAt(Number.MAX_SAFE_INTEGER).vertical).toBeLessThan(0);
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

it("measures great circle distance", () => {
	const degree = distanceKm(
		{ latitude: 0, longitude: 0 },
		{ latitude: 0, longitude: 1 },
	);
	expect(degree).toBeCloseTo(111.19, 2);
});
