import { describe, expect, it } from "vitest";
import { BALLOONS, GASES } from "../src/calc/balloons.ts";
import { calculateBurst, type Target } from "../src/calc/burstCalculator.ts";

function calculate(
	balloonId: string,
	payloadGrams: number,
	target: Target,
	gasDensity: number = GASES[0].density,
) {
	const balloon = BALLOONS.find((candidate) => candidate.id === balloonId);
	if (!balloon) {
		throw new Error(balloonId);
	}
	return calculateBurst(
		{ payloadGrams, balloonGrams: balloon.massGrams },
		target,
		{
			gasDensity,
			airDensity: 1.205,
			airDensityScale: 7238.3,
			gravity: 9.80665,
			burstDiameter: balloon.burstDiameter,
			dragCoefficient: balloon.dragCoefficient,
		},
	);
}

// Expected values come from the original calculator.
describe("calculateBurst", () => {
	it.each([
		["k1000", 1500, { burstAltitude: 33_000 }, 2.33, 33_000, 1733, 2.66],
		["k1000", 1500, { ascentRate: 5 }, 5, 30_532, 2843, 3.74],
		["k350", 500, { ascentRate: 4 }, 4, 25_082, 825, 1.14],
		["h1600", 2000, { burstAltitude: 30_000 }, 8.04, 30_000, 6918, 8.3],
	] as const)(
		"matches for %s carrying %i g to %o",
		(balloon, payload, target, rate, altitude, lift, volume) => {
			const result = calculate(balloon, payload, target);
			expect(result.ascentRate).toBeCloseTo(rate, 2);
			expect(result.burstAltitude).toBeCloseTo(altitude, -0.5);
			expect(result.neckLiftGrams).toBeCloseTo(lift, -0.5);
			expect(result.launchVolume).toBeCloseTo(volume, 2);
		},
	);

	it("matches for hydrogen", () => {
		const result = calculate("k100", 100, { ascentRate: 3 }, GASES[1].density);
		expect(result.burstAltitude).toBeCloseTo(20_359, -0.5);
		expect(result.minutesToBurst).toBeCloseTo(113, 0);
	});

	it.each([
		["k200", 1500, { burstAltitude: 38_000 }, "Unreachable"],
		["k1000", 10, { burstAltitude: 30_000 }, "payload"],
		["k1000", 1500, { burstAltitude: 50_000 }, "burst altitude"],
		["k1000", 1500, { ascentRate: 0 }, "ascent rate"],
		["k1000", 1500, { ascentRate: Number.NaN }, "ascent rate"],
	] as const)(
		"rejects %s carrying %i g to %o",
		(balloon, payload, target, message) => {
			expect(() => calculate(balloon, payload, target)).toThrow(message);
		},
	);

	it("rejects a gas heavier than air", () => {
		expect(() => calculate("k1000", 1500, { ascentRate: 5 }, 2)).toThrow(
			"lighter than air",
		);
	});
});
