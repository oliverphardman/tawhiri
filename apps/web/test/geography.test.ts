import { describe, expect, it } from "vitest";
import {
	bearingDegrees,
	compassPoint,
	parseCoordinates,
} from "../src/prediction/geography.ts";

describe("parseCoordinates", () => {
	it.each([
		["@51.4661533,-0.9822075,18.27z", 51.4661533, -0.9822075],
		["51.466111, 359.0175", 51.466111, 359.0175],
		["  -34.9499 ,138.5194 ", -34.9499, 138.5194],
	])("reads %s", (text, latitude, longitude) => {
		expect(parseCoordinates(text)).toEqual({ latitude, longitude });
	});

	it.each(["51.4661533", "91,0", "0,360", "north, south", "1,2 and more", ""])(
		"ignores %s",
		(text) => {
			expect(parseCoordinates(text)).toBeNull();
		},
	);
});

describe("bearingDegrees", () => {
	const origin = { latitude: 0, longitude: 0 };

	it.each([
		[{ latitude: 1, longitude: 0 }, 0],
		[{ latitude: 0, longitude: 1 }, 90],
		[{ latitude: -1, longitude: 0 }, 180],
		[{ latitude: 0, longitude: -1 }, 270],
	])("points from the origin to %j along %d", (to, expected) => {
		expect(bearingDegrees(origin, to)).toBeCloseTo(expected, 6);
	});

	it("goes the short way round the antimeridian", () => {
		expect(
			bearingDegrees(
				{ latitude: 0, longitude: 179.5 },
				{ latitude: 0, longitude: -179.5 },
			),
		).toBeCloseTo(90, 6);
	});
});

describe("compassPoint", () => {
	it.each([
		[0, "N"],
		[44, "NE"],
		[90, "E"],
		[181, "S"],
		[270, "W"],
		[359, "N"],
	])("names %d degrees %s", (bearing, name) => {
		expect(compassPoint(bearing)).toBe(name);
	});
});
