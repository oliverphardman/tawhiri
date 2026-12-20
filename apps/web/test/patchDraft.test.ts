import { describe, expect, it } from "vitest";
import type { PlanPatch } from "../src/api/types.ts";
import { draftFromRequest } from "../src/plans/draftFromRequest.ts";
import { patchDraft } from "../src/plans/patchDraft.ts";
import { condition } from "./conditions.ts";
import { NOW } from "./fixtures.ts";
import { utc } from "./page.ts";
import { planRequest } from "./plans.ts";

const current = draftFromRequest(
	planRequest({
		launch_altitude: 100,
		window: {
			start_date: "2026-05-02",
			start_time: "06:00",
			end_time: "09:00",
			interval: 3600,
		},
		dataset_providers: "noaa",
	}),
	utc,
	NOW,
);

const patched = (patch: PlanPatch) => patchDraft(current, patch, utc, NOW);

describe("patchDraft", () => {
	it("changes nothing for an empty patch", () => {
		expect(patched({})).toEqual(current);
	});

	it("changes only the fields that are mentioned", () => {
		const draft = patched({
			launch_latitude: 51.5,
			burst_altitude: { min: 25000, max: 28000 },
		});

		expect(draft).toEqual({
			...current,
			latitude: 51.5,
			targetAltitude: { min: "25000", max: "28000" },
		});
	});

	it("changes the profile and its parameters together", () => {
		const draft = patched({
			profile: "float",
			float_altitude: 20000,
			float_duration: 7200,
		});

		expect(draft).toMatchObject({
			profile: "float",
			targetAltitude: { min: "20000", max: "" },
			floatDuration: { min: "2", max: "" },
			ascentRate: current.ascentRate,
			descentRate: current.descentRate,
		});
	});

	it("replaces the rules when they are mentioned", () => {
		const rule = {
			if: [],
			then: [
				{
					parameter: "stage",
					comparator: "eq",
					value: "ascent",
				},
			],
		};

		expect(patched({ rules: [rule] }).rules).toHaveLength(1);
		expect(patched({ rules: [] }).rules).toEqual([]);
		expect(
			patchDraft(
				{
					...current,
					rules: [{ conditions: [], requirements: [condition()] }],
				},
				{ launch_latitude: 1 },
				utc,
				NOW,
			).rules,
		).toHaveLength(1);
	});

	it("takes a rule the API sent without an if", () => {
		const rule = {
			then: [{ parameter: "stage", comparator: "eq", value: "ascent" }],
		};

		expect(patched({ rules: [rule] }).rules).toEqual([
			{ conditions: [], requirements: [expect.anything()] },
		]);
	});

	it("changes only the interval when the window dates are not mentioned", () => {
		expect(patched({ window: { interval: 1800 } }).window).toEqual({
			...current.window,
			intervalMinutes: "30",
		});
	});

	it("keeps the rest of the window when some of it is mentioned", () => {
		const { window } = patched({ window: { start_time: "07:30" } });

		expect(window).toMatchObject({
			startDate: "2026-05-02",
			startTime: "07:30",
			endTime: "09:00",
			intervalMinutes: "60",
		});
	});

	it("keeps the providers and trajectory interval unless they are mentioned", () => {
		expect(patched({ launch_latitude: 1 })).toMatchObject({
			providers: ["noaa"],
			pointSeconds: 60,
		});
		expect(patched({ dataset_providers: "combined" }).providers).toEqual([]);
	});
});
