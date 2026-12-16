import { describe, expect, it } from "vitest";
import { parseCoordinates } from "../src/prediction/geography.ts";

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
