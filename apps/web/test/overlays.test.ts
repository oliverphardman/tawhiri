import { describe, expect, it } from "vitest";
import { overlays } from "../src/plans/overlays.ts";
import {
	newCircle,
	newTest,
	type TestDraft,
	type ConditionDraft,
	type RuleDraft,
} from "../src/plans/draft.ts";

const launch = { latitude: 52, longitude: 0.1 };
const rule = (...conditions: ConditionDraft[]): RuleDraft => ({
	conditions: [],
	requirements: conditions,
});
const polygon = (count: number) => ({
	shape: "polygon" as const,
	vertices: Array.from({ length: count }, (_, index) => ({
		latitude: index,
		longitude: index,
	})),
});

describe("overlays", () => {
	it("draws a circle around the launch site for position tests", () => {
		const condition = {
			...newTest(),
			parameter: "position",
			comparator: "inside",
			region: { ...newCircle(), maxKm: "5", minKm: "1" },
		};

		expect(overlays([rule(condition)], launch)).toEqual([
			{ shape: "circle", center: launch, minKm: 1, maxKm: 5 },
		]);
	});

	it("draws regions that limit where a condition applies", () => {
		const limit: ConditionDraft = {
			kind: "where",
			where: { kind: "region", region: { ...newCircle(), maxKm: "20" } },
		};

		expect(overlays([rule(limit, newTest())], launch)).toHaveLength(1);
	});

	it("draws nothing for limits on when, or on how often", () => {
		expect(
			overlays(
				[
					rule(
						{ kind: "when", when: { kind: "always" } },
						{ kind: "quantifier", quantifier: "all" },
						{ kind: "where", where: { kind: "anywhere" } },
					),
				],
				launch,
			),
		).toEqual([]);
	});

	it("draws circles around a fixed position", () => {
		const region = {
			...newCircle(),
			center: { type: "point" as const, latitude: "51", longitude: "-1" },
			maxKm: "3",
		};
		const condition = {
			...newTest(),
			parameter: "position",
			comparator: "outside",
			region,
		};

		expect(overlays([rule(condition)], launch)).toEqual([
			{
				shape: "circle",
				center: { latitude: 51, longitude: -1 },
				minKm: 0,
				maxKm: 3,
			},
		]);
	});

	it("draws drawn areas once they have a corner", () => {
		const condition = (count: number): TestDraft => ({
			...newTest(),
			parameter: "position",
			comparator: "inside",
			region: polygon(count),
		});

		expect(overlays([rule(condition(0))], launch)).toEqual([]);
		expect(overlays([rule(condition(3))], launch)).toHaveLength(1);
	});

	it("ignores regions it cannot place yet", () => {
		const unplaced = (region: TestDraft["region"]): TestDraft => ({
			...newTest(),
			parameter: "position",
			comparator: "inside",
			region,
		});
		const around = (center: TestDraft["reference"]) =>
			unplaced({ ...newCircle(), center });

		expect(
			overlays(
				[
					rule(
						unplaced({ ...newCircle(), maxKm: "" }),
						unplaced({ ...newCircle(), maxKm: "0" }),
						around({ type: "burst" }),
						around({ type: "landing" }),
						around({ type: "point", latitude: "", longitude: "5" }),
					),
				],
				launch,
			),
		).toEqual([]);
		expect(
			overlays([rule(unplaced(newCircle()))], {
				latitude: Number.NaN,
				longitude: Number.NaN,
			}),
		).toEqual([]);
	});

	it("ignores regions of conditions that do not use them", () => {
		expect(overlays([rule(newTest())], launch)).toEqual([]);
	});
});
