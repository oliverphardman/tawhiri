import { describe, expect, it } from "vitest";
import type { PlanRequest } from "../src/api/types.ts";
import { draftFromRequest } from "../src/plans/draftFromRequest.ts";
import type { PlanDraft, RuleDraft } from "../src/plans/draft.ts";
import { buildPlanRequest } from "../src/plans/planRequest.ts";
import { TimeZone } from "../src/time/timeZone.ts";
import { condition } from "./conditions.ts";
import { NOW } from "./fixtures.ts";
import { utc } from "./page.ts";
import { planRequest } from "./plans.ts";

const zone = (name: string) => new TimeZone(() => name);

const rules: RuleDraft[] = [
	{
		conditions: [
			condition({
				parameter: "stage",
				comparator: "eq",
				value: "ascent",
			}),
			condition({
				parameter: "time_of_day",
				comparator: "between",
				value: "10:00",
				upper: "14:30",
			}),
		],
		requirements: [
			condition({
				parameter: "distance",
				comparator: "lte",
				value: "10",
				reference: { type: "point", latitude: "51.5", longitude: "-0.1" },
				quantifier: "any",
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
			}),
		],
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
		expect(shown.rules[0]?.requirements).toMatchObject([{ value: "10:00" }]);
	});

	describe("conditions", () => {
		const altitude = (extra: object) => ({
			parameter: "altitude",
			comparator: "gt",
			value: 1,
			...extra,
		});
		const shown = (then: object[]) =>
			draftFromRequest(
				planRequest({ rules: [{ if: [], then: then as never }] }),
				utc,
				NOW,
			).rules[0]?.requirements;

		it("reads how often a condition must hold", () => {
			expect(
				shown([altitude({}), altitude({ quantifier: "any" })])?.map(
					(c) => c.quantifier,
				),
			).toEqual(["all", "any"]);
		});

		it("reads the target of proximity", () => {
			expect(
				shown([
					{
						parameter: "proximity",
						comparator: "gte",
						value: 20,
						target: "water",
					},
				]),
			).toMatchObject([
				{ parameter: "proximity", value: "20", target: "water" },
			]);
		});

		it("reads a named stage", () => {
			expect(
				shown([{ parameter: "stage", comparator: "eq", value: "descent" }]),
			).toMatchObject([{ parameter: "stage", value: "descent" }]);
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

	it("allows every day when the plan names none", () => {
		const everyDay = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

		expect(
			draftFromRequest(planRequest({ window: { interval: 7200 } }), utc, NOW)
				.window.weekdays,
		).toEqual(everyDay);
		expect(
			draftFromRequest(
				planRequest({
					window: { interval: 7200, start_time: "09:00" },
				}),
				utc,
				NOW,
			).window.weekdays,
		).toEqual(everyDay);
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
