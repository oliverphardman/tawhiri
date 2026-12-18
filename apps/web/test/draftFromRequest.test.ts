import { describe, expect, it } from "vitest";
import type { PlanRequest } from "../src/api/types.ts";
import { draftFromRequest } from "../src/plans/draftFromRequest.ts";
import {
	newCircle,
	type PlanDraft,
	type RuleDraft,
} from "../src/plans/draft.ts";
import { buildPlanRequest } from "../src/plans/planRequest.ts";
import { TimeZone } from "../src/time/timeZone.ts";
import { condition, rowsOf } from "./conditions.ts";
import { NOW } from "./fixtures.ts";
import { utc } from "./page.ts";
import { planRequest } from "./plans.ts";

const zone = (name: string) => new TimeZone(() => name);

const rules: RuleDraft[] = [
	{
		conditions: rowsOf(
			condition({
				parameter: "altitude",
				comparator: "gte",
				value: "20000",
				when: { kind: "at", moment: { stage: "burst", offset: "-60" } },
				quantifier: "any",
			}),
			condition({
				parameter: "time_of_day",
				comparator: "between",
				value: "10:00",
				upper: "14:30",
				when: {
					kind: "clock",
					startTime: "09:00",
					endTime: "17:00",
					date: "2026-05-04",
					weekdays: ["mon", "wed"],
				},
			}),
		),
		requirements: rowsOf(
			condition({
				parameter: "distance",
				comparator: "lte",
				value: "10",
				reference: { type: "point", latitude: "51.5", longitude: "-0.1" },
				when: {
					kind: "between",
					start: { stage: "launch", offset: "0" },
					end: { stage: "land", offset: "0" },
				},
				where: {
					kind: "region",
					region: { ...newCircle(), minKm: "2", maxKm: "40" },
				},
			}),
			condition({
				parameter: "position",
				comparator: "inside",
				region: {
					shape: "polygon",
					vertices: [
						{ latitude: 52, longitude: 0 },
						{ latitude: 53, longitude: 0 },
						{ latitude: 53, longitude: 1 },
					],
				},
			}),
			condition({
				parameter: "position",
				comparator: "north_of",
				point: { type: "point", latitude: "51.5", longitude: "-0.1" },
				join: "or",
			}),
			condition({
				parameter: "position",
				comparator: "east_of",
				point: { type: "launch" },
			}),
			condition({
				parameter: "bearing",
				comparator: "not_between",
				value: "10",
				upper: "50",
				reference: { type: "burst" },
				quantifier: "all",
			}),
		),
	},
];

function draft(overrides: Partial<PlanDraft> = {}): PlanDraft {
	return {
		latitude: 52.2,
		longitude: 0.1,
		altitude: 15,
		profile: "standard",
		ascentRate: { min: "4", max: "6" },
		targetAltitude: { min: "28000", max: "32000" },
		descentRate: { min: "5", max: "" },
		floatDuration: { min: "1", max: "2" },
		window: {
			startDate: "2026-05-04",
			endDate: "2026-05-07",
			startTime: "09:30",
			endTime: "16:00",
			weekdays: ["mon", "thu"],
			intervalMinutes: "30",
		},
		rules,
		providers: ["noaa", "ecmwf"],
		pointSeconds: 30,
		...overrides,
	};
}

describe("draftFromRequest", () => {
	it.each([
		["UTC", utc],
		["Los Angeles", zone("America/Los_Angeles")],
		["Auckland", zone("Pacific/Auckland")],
		["Kiritimati", zone("Pacific/Kiritimati")],
	])("gives back the request that was built, in %s", (_name, timeZone) => {
		const request = buildPlanRequest(draft(), timeZone, NOW);

		const again = buildPlanRequest(
			draftFromRequest(request, timeZone, NOW),
			timeZone,
			NOW,
		);

		expect(again).toEqual(request);
	});

	it("gives back the fields as they were typed", () => {
		const request = buildPlanRequest(draft(), zone("Pacific/Auckland"), NOW);

		expect(draftFromRequest(request, zone("Pacific/Auckland"), NOW)).toEqual({
			...draft(),
			floatDuration: { min: "", max: "" },
		});
	});

	it("shows a float plan's duration in hours", () => {
		const request = buildPlanRequest(
			draft({ profile: "float", rules: [] }),
			utc,
			NOW,
		);

		const shown = draftFromRequest(request, utc, NOW);

		expect(shown.profile).toBe("float");
		expect(shown.floatDuration).toEqual({ min: "1", max: "2" });
		expect(shown.targetAltitude).toEqual({ min: "28000", max: "32000" });
	});

	it("reads the times the service sends back, with seconds", () => {
		const request = planRequest({
			window: {
				start_date: "2026-05-04",
				start_time: "09:00:00",
				end_time: "17:00:00",
				interval: 3600,
			},
			rules: [
				{
					if: [],
					then: [
						{
							parameter: "time_of_day",
							comparator: "gte",
							value: "10:00:00",
							when: {
								kind: "absolute",
								start_time: "09:00:00",
								end_time: "10:00:00",
							},
						},
					],
				},
			],
		});

		const shown = draftFromRequest(request, utc, NOW);

		expect(shown.window).toMatchObject({
			startDate: "2026-05-04",
			startTime: "09:00",
			endTime: "17:00",
			intervalMinutes: "60",
		});
		const [limit, test] = shown.rules[0]?.requirements ?? [];
		expect(limit).toMatchObject({
			kind: "when",
			when: { startTime: "09:00", endTime: "10:00" },
		});
		expect(test).toMatchObject({ kind: "test", value: "10:00" });
	});

	describe("limits", () => {
		const altitude = (extra: object) => ({
			parameter: "altitude",
			comparator: "gt",
			value: 1,
			...extra,
		});
		const at = (stage: string) => ({
			kind: "relative",
			start: { stage, offset: 0 },
		});
		const rowKinds = (then: object[]) =>
			draftFromRequest(
				planRequest({ rules: [{ if: [], then: then as never }] }),
				utc,
				NOW,
			).rules[0]?.requirements.map((row) => row.kind);

		it("adds no limit for conditions that are about the whole flight", () => {
			expect(rowKinds([altitude({}), altitude({})])).toEqual(["test", "test"]);
		});

		it("adds a limit where the conditions start to be about something else", () => {
			expect(
				rowKinds([
					altitude({ when: at("burst") }),
					altitude({ when: at("burst") }),
					altitude({ when: at("land") }),
				]),
			).toEqual(["when", "test", "test", "when", "test"]);
		});

		it("adds a limit that puts the flight back to the whole of it", () => {
			expect(rowKinds([altitude({ when: at("burst") }), altitude({})])).toEqual(
				["when", "test", "when", "test"],
			);
		});

		it("adds limits for where and how often, which are not about when", () => {
			const where = {
				shape: "circle",
				center: "launch",
				min_km: 0,
				max_km: 5,
			};
			expect(rowKinds([altitude({ where, quantifier: "all" })])).toEqual([
				"where",
				"quantifier",
				"test",
			]);
		});
	});

	it("keeps an end time that crosses midnight", () => {
		const request = planRequest({
			window: {
				start_date: "2026-05-04",
				start_time: "22:00",
				end_time: "02:00",
				interval: 3600,
			},
		});

		const shown = draftFromRequest(request, utc, NOW);

		expect(shown.window).toMatchObject({
			startTime: "22:00",
			endTime: "02:00",
		});
	});

	it("leaves the window blank when the plan has none", () => {
		const shown = draftFromRequest(
			planRequest({ window: { interval: 7200, weekdays: ["sat"] } }),
			utc,
			NOW,
		);

		expect(shown.window).toEqual({
			startDate: "",
			endDate: "",
			startTime: "",
			endTime: "",
			weekdays: ["sat"],
			intervalMinutes: "120",
		});
	});

	it("takes a time with no date as today's", () => {
		const request: PlanRequest = planRequest({
			window: { start_time: "18:00", interval: 3600 },
		});

		const shown = draftFromRequest(request, zone("Pacific/Auckland"), NOW);

		expect(shown.window.startDate).toBe("2026-05-02");
		expect(shown.window.startTime).toBe("06:00");
	});

	it("shows a fixed value in the minimum alone", () => {
		const shown = draftFromRequest(planRequest({ ascent_rate: 5 }), utc, NOW);
		expect(shown.ascentRate).toEqual({ min: "5", max: "" });
	});

	it("shows the providers, but not the default of using them all", () => {
		expect(
			draftFromRequest(planRequest({ dataset_providers: "combined" }), utc, NOW)
				.providers,
		).toEqual([]);
		expect(
			draftFromRequest(
				planRequest({ dataset_providers: "noaa,ecmwf" }),
				utc,
				NOW,
			).providers,
		).toEqual(["noaa", "ecmwf"]);
	});
});
