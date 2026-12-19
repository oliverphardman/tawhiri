import { describe, expect, it } from "vitest";
import { descentRate, PARACHUTES } from "../src/calc/parachutes.ts";

function parachute(id: string) {
	const found = PARACHUTES.find((candidate) => candidate.id === id);
	if (!found) {
		throw new Error(id);
	}
	return found;
}

describe("descentRate", () => {
	it.each([
		["r48", 1500, 5.1],
		["s72", 1000, 2.48],
		["s18", 500, 7.03],
	] as const)("matches for %s carrying %i g", (id, grams, expected) => {
		expect(descentRate(parachute(id), grams, 1.21, 9.81)).toBeCloseTo(
			expected,
			1,
		);
	});

	it("falls faster with more mass and slower under a larger parachute", () => {
		const small = parachute("s24");
		const large = parachute("s48");

		expect(descentRate(small, 800, 1.205, 9.80665)).toBeGreaterThan(
			descentRate(small, 400, 1.205, 9.80665),
		);
		expect(descentRate(large, 800, 1.205, 9.80665)).toBeLessThan(
			descentRate(small, 800, 1.205, 9.80665),
		);
	});
});
