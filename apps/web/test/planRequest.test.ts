import { describe, expect, it } from "vitest";
import type { Weekday } from "../src/api/types.ts";
import {
	newCircle,
	newRule,
	newTest,
	newWhenLimit,
	type PlanDraft,
	type WindowDraft,
} from "../src/plans/draft.ts";
import { buildPlanRequest } from "../src/plans/planRequest.ts";
import { buildWindow } from "../src/plans/window.ts";
import { InvalidSettings } from "../src/prediction/settings.ts";
import { TimeZone } from "../src/time/timeZone.ts";
import { buildCondition, condition, rowsOf } from "./conditions.ts";
import { NOW } from "./fixtures.ts";
import { utc } from "./page.ts";

const zone = (name: string) => new TimeZone(() => name);
const pacific = zone("America/Los_Angeles");
const auckland = zone("Pacific/Auckland");

function window(overrides: Partial<WindowDraft> = {}): WindowDraft {
	return {
		startDate: "",
		endDate: "",
		startTime: "",
		endTime: "",
		weekdays: [],
		intervalMinutes: "60",
		...overrides,
	};
}

function draft(overrides: Partial<PlanDraft> = {}): PlanDraft {
	return {
		latitude: 52.2,
		longitude: 0.1,
		altitude: null,
		profile: "standard",
		ascentRate: { min: "4", max: "6" },
		targetAltitude: { min: "28000", max: "32000" },
		descentRate: { min: "5", max: "" },
		floatDuration: { min: "1", max: "2" },
		window: window(),
		rules: [],
		providers: [],
		pointSeconds: 60,
		...overrides,
	};
}

const build = (overrides?: Partial<PlanDraft>) =>
	buildPlanRequest(draft(overrides), utc, NOW);

describe("parameters", () => {
	it("sends ranges, and a number when the maximum is blank or equal", () => {
		const request = build({
			ascentRate: { min: "5", max: "5" },
			descentRate: { min: "5", max: "" },
		});

		expect(request.ascent_rate).toBe(5);
		expect(request.descent_rate).toBe(5);
		expect(request.burst_altitude).toEqual({ min: 28_000, max: 32_000 });
	});

	it("describes a float flight in seconds", () => {
		const request = build({ profile: "float" });

		expect(request.float_altitude).toEqual({ min: 28_000, max: 32_000 });
		expect(request.float_duration).toEqual({ min: 3600, max: 7200 });
		expect(request).not.toHaveProperty("burst_altitude");
		expect(request).not.toHaveProperty("descent_rate");
	});

	it("includes the launch altitude, providers and point spacing when set", () => {
		const request = build({
			altitude: 120,
			providers: ["noaa", "ecmwf"],
			pointSeconds: 30,
		});

		expect(request).toMatchObject({
			launch_altitude: 120,
			dataset_providers: "noaa,ecmwf",
			trajectory_prediction_interval: 30,
		});
		expect(build()).not.toHaveProperty("dataset_providers");
		expect(build()).not.toHaveProperty("launch_altitude");
	});

	it.each([
		[{ ascentRate: { min: "", max: "" } }, /Ascent rate must be a number/],
		[{ ascentRate: { min: "6", max: "4" } }, /minimum must not exceed/],
		[{ descentRate: { min: "x", max: "" } }, /Descent rate must be a number/],
		[{ profile: "reverse" as const }, /Reverse predictions cannot be searched/],
		[{ latitude: Number.NaN }, /launch position/],
	])("rejects %j", (overrides, message) => {
		expect(() => build(overrides)).toThrow(InvalidSettings);
		expect(() => build(overrides)).toThrow(message);
	});
});

describe("window", () => {
	it("leaves the API's defaults when nothing is chosen", () => {
		expect(buildWindow(window(), utc, NOW)).toEqual({ interval: 3600 });
	});

	it("keeps UTC times as they are", () => {
		expect(
			buildWindow(
				window({
					startDate: "2026-05-04",
					endDate: "2026-05-06",
					startTime: "10:00",
					endTime: "16:00",
					intervalMinutes: "30",
				}),
				utc,
				NOW,
			),
		).toEqual({
			interval: 1800,
			start_date: "2026-05-04",
			start_time: "10:00",
			end_time: "16:00",
			end_date: "2026-05-06",
		});
	});

	it("converts local times to UTC", () => {
		const result = buildWindow(
			window({
				startDate: "2026-05-04",
				endDate: "2026-05-05",
				startTime: "10:00",
				endTime: "16:00",
			}),
			pacific,
			NOW,
		);

		expect(result).toMatchObject({
			start_date: "2026-05-04",
			start_time: "17:00",
			end_time: "23:00",
			end_date: "2026-05-05",
		});
	});

	it("moves the dates when the local window starts on another UTC day", () => {
		const result = buildWindow(
			window({
				startDate: "2026-05-04",
				endDate: "2026-05-06",
				startTime: "09:00",
				endTime: "11:00",
			}),
			auckland,
			NOW,
		);

		expect(result).toMatchObject({
			start_date: "2026-05-03",
			start_time: "21:00",
			end_time: "23:00",
			end_date: "2026-05-05",
		});
	});

	it("carries a window that crosses midnight past it", () => {
		const result = buildWindow(
			window({ startDate: "2026-05-04", startTime: "22:00", endTime: "02:00" }),
			utc,
			NOW,
		);

		expect(result).toMatchObject({ start_time: "22:00", end_time: "02:00" });
	});

	it("covers whole local days when only dates are given", () => {
		const result = buildWindow(
			window({ startDate: "2026-05-04", endDate: "2026-05-05" }),
			pacific,
			NOW,
		);

		expect(result).toMatchObject({ start_time: "07:00", end_time: "06:59" });
	});

	it("launches once a day at the start time when there is no end time", () => {
		const result = buildWindow(
			window({ startDate: "2026-05-04", startTime: "09:30" }),
			utc,
			NOW,
		);

		expect(result).not.toHaveProperty("end_time");
	});

	it("starts today, in the chosen zone, when only a time is given", () => {
		const late = new Date("2026-05-01T03:00:00Z");
		const result = buildWindow(window({ startTime: "10:00" }), pacific, late);

		expect(result).toMatchObject({
			start_date: "2026-04-30",
			start_time: "17:00",
		});
	});

	it("shifts weekdays with the window's UTC day", () => {
		const days: Weekday[] = ["mon", "wed", "sun"];
		const local = { startDate: "2026-05-04", startTime: "09:00" };

		expect(
			buildWindow(window({ ...local, weekdays: days }), utc, NOW),
		).toMatchObject({
			weekdays: ["mon", "wed", "sun"],
		});
		expect(
			buildWindow(window({ ...local, weekdays: days }), auckland, NOW),
		).toMatchObject({ weekdays: ["sun", "tue", "sat"] });
		expect(buildWindow(window(), utc, NOW)).not.toHaveProperty("weekdays");
	});

	it.each([
		[{ intervalMinutes: "" }, /whole minutes/],
		[{ intervalMinutes: "2.5" }, /whole minutes/],
		[{ intervalMinutes: "4" }, /at least 5 minutes/],
		[{ startDate: "2026-05-04", startTime: "25:99" }, /not valid/],
		[
			{ startDate: "2026-05-04", endDate: "2026-05-03", startTime: "10:00" },
			/before the start/,
		],
	])("rejects %j", (overrides, message) => {
		expect(() => buildWindow(window(overrides), utc, NOW)).toThrow(message);
	});
});

describe("conditions", () => {
	it.each(["north_of", "south_of", "east_of", "west_of"])(
		"compares a position with a point, for %s",
		(comparator) => {
			expect(
				buildCondition(
					condition({
						parameter: "position",
						comparator,
						point: { type: "point", latitude: "51.5", longitude: "-0.1" },
					}),
				),
			).toMatchObject({
				parameter: "position",
				comparator,
				value: { latitude: 51.5, longitude: -0.1 },
			});
		},
	);

	it("compares a position with a stage of the flight", () => {
		expect(
			buildCondition(
				condition({
					parameter: "position",
					comparator: "west_of",
					point: { type: "burst" },
				}),
			).value,
		).toBe("burst");
	});

	it("needs a point that is a position", () => {
		const unset = condition({ parameter: "position", comparator: "north_of" });

		expect(() => buildCondition(unset)).toThrow(
			"The latitude must be a number.",
		);
		expect(() =>
			buildCondition({
				...unset,
				test: {
					...unset.test,
					point: { type: "point", latitude: "91", longitude: "0" },
				},
			}),
		).toThrow("not a valid position");
	});

	it("writes the distance from the launch point at landing", () => {
		expect(
			buildCondition(
				condition({
					parameter: "distance",
					comparator: "lte",
					value: "5",
				}),
			),
		).toEqual({
			parameter: "distance",
			comparator: "lte",
			value: 5,
			when: {
				kind: "relative",
				start: { stage: "land", offset: 0 },
			},
		});
	});

	it("omits what applies everywhere and always", () => {
		const built = buildCondition(
			condition({
				parameter: "east_velocity",
				comparator: "gte",
				value: "0",
				when: { kind: "always" },
			}),
		);

		expect(built).toEqual({
			parameter: "east_velocity",
			comparator: "gte",
			value: 0,
		});
	});

	it("takes a range for between", () => {
		const built = buildCondition(
			condition({
				parameter: "course",
				comparator: "between",
				value: "300",
				upper: "60",
				when: { kind: "always" },
			}),
		);

		expect(built.value).toEqual([300, 60]);
	});

	it("keeps clock times as text", () => {
		const built = buildCondition(
			condition({
				parameter: "time_of_day",
				comparator: "between",
				value: "10:00",
				upper: "14:30",
				when: { kind: "at", moment: { stage: "launch", offset: "0" } },
			}),
		);

		expect(built.value).toEqual(["10:00", "14:30"]);
	});

	it("measures from a chosen reference", () => {
		expect(
			buildCondition(condition({ value: "2", reference: { type: "burst" } }))
				.reference,
		).toBe("burst");
		expect(
			buildCondition(
				condition({
					value: "2",
					reference: { type: "point", latitude: "51.5", longitude: "-0.1" },
				}),
			).reference,
		).toEqual({ latitude: 51.5, longitude: -0.1 });
		expect(
			buildCondition(
				condition({
					parameter: "altitude",
					value: "2",
					reference: { type: "burst" },
				}),
			),
		).not.toHaveProperty("reference");
	});

	it("describes a span between two stages, with offsets", () => {
		const built = buildCondition(
			condition({
				parameter: "altitude",
				comparator: "gt",
				value: "1000",
				when: {
					kind: "between",
					start: { stage: "burst", offset: "-600" },
					end: { stage: "land", offset: "0" },
				},
				quantifier: "all",
			}),
		);

		expect(built.when).toEqual({
			kind: "relative",
			start: { stage: "burst", offset: -600 },
			end: { stage: "land", offset: 0 },
		});
		expect(built.quantifier).toBe("all");
	});

	it("describes a time of day, optionally on a date or weekdays", () => {
		const built = buildCondition(
			condition({
				parameter: "altitude",
				comparator: "gt",
				value: "0",
				when: {
					kind: "clock",
					startTime: "9:00",
					endTime: "14:00",
					date: "2026-05-04",
					weekdays: ["mon", "thu"],
				},
			}),
		);

		expect(built.when).toEqual({
			kind: "absolute",
			start_time: "09:00",
			end_time: "14:00",
			dates: ["2026-05-04"],
			weekdays: ["mon", "thu"],
		});
	});

	it("describes a circle or a drawn area for position", () => {
		const circle = buildCondition(
			condition({
				parameter: "position",
				comparator: "inside",
				region: { ...newCircle(), maxKm: "5", minKm: "1" },
			}),
		);
		expect(circle.value).toEqual({
			shape: "circle",
			center: "launch",
			min_km: 1,
			max_km: 5,
		});

		const polygon = buildCondition(
			condition({
				parameter: "position",
				comparator: "outside",
				region: {
					shape: "polygon",
					vertices: [
						{ latitude: 1, longitude: 1 },
						{ latitude: 1, longitude: 2 },
						{ latitude: 2, longitude: 2 },
					],
				},
			}),
		);
		expect(polygon.value).toMatchObject({ shape: "polygon" });
	});

	it("limits where in the flight a condition applies", () => {
		const built = buildCondition(
			condition({
				parameter: "altitude",
				comparator: "gte",
				value: "10000",
				where: { kind: "region", region: { ...newCircle(), maxKm: "20" } },
			}),
		);

		expect(built.where).toMatchObject({ shape: "circle", max_km: 20 });
	});

	it.each([
		[{ value: "" }, /must be a number/],
		[{ value: "far" }, /must be a number/],
		[{ parameter: "time_of_day", value: "late" }, /The time must be a number/],
		[
			{
				value: "5",
				when: {
					kind: "at" as const,
					moment: { stage: "land" as const, offset: "" },
				},
			},
			/offset must be a number/,
		],
		[
			{
				value: "1",
				reference: { type: "point" as const, latitude: "91", longitude: "0" },
			},
			/not a valid position/,
		],
		[
			{
				parameter: "position",
				comparator: "inside",
				region: { shape: "polygon" as const, vertices: [] },
			},
			/at least 3 corners/,
		],
		[
			{
				parameter: "position",
				comparator: "inside",
				region: { ...newCircle(), maxKm: "0" },
			},
			/distances must run/,
		],
		[
			{
				parameter: "position",
				comparator: "inside",
				region: { ...newCircle(), minKm: "9", maxKm: "5" },
			},
			/distances must run/,
		],
		[
			{
				value: "5",
				when: {
					kind: "clock" as const,
					startTime: "late",
					endTime: "14:00",
					date: "",
					weekdays: [],
				},
			},
			/HH:MM/,
		],
	])("rejects %j", (overrides, message) => {
		expect(() => buildCondition(condition(overrides))).toThrow(message);
	});
});

describe("rules", () => {
	it("writes or for the conditions that ask for it, but never for the first", () => {
		const first = condition({ value: "5", join: "or" });
		const second = condition({ value: "6", join: "or" });
		const third = condition({ value: "7" });

		const [built] = build({
			rules: [{ conditions: [], requirements: rowsOf(first, second, third) }],
		}).rules;

		expect(built?.then.map((c) => c.join)).toEqual([
			undefined,
			"or",
			undefined,
		]);
	});

	it("chains the conditions of if and then", () => {
		const rule = {
			conditions: rowsOf(
				condition({
					parameter: "weekday",
					comparator: "eq",
					value: "0",
					when: { kind: "always" },
				}),
				condition({
					parameter: "altitude",
					comparator: "gt",
					value: "1",
					when: { kind: "always" },
				}),
			),
			requirements: rowsOf(condition({ value: "5" })),
		};

		const [built] = build({ rules: [rule] }).rules;

		expect(built?.if).toHaveLength(2);
		expect(built?.then).toHaveLength(1);
	});

	it("says which condition is wrong", () => {
		const rules = [
			newRule(),
			{
				conditions: [],
				requirements: rowsOf(
					condition({ value: "5" }),
					condition({ value: "" }),
				),
			},
		];

		expect(() => build({ rules })).toThrow(
			"Rule 1, then 1: The value must be a number.",
		);
		expect(() =>
			build({
				rules: [
					{ ...newRule(), requirements: rowsOf(condition({ value: "5" })) },
					rules[1] as never,
				],
			}),
		).toThrow("Rule 2, then 2: The value must be a number.");
	});

	it("limits the number of rules and conditions", () => {
		const ok = {
			conditions: [],
			requirements: rowsOf(condition({ value: "5" })),
		};

		expect(() => build({ rules: Array(11).fill(ok) })).toThrow(
			/at most 10 rules/,
		);
		expect(() =>
			build({
				rules: [
					{
						...ok,
						conditions: Array(11).fill({ ...newTest(), value: "1" }),
					},
				],
			}),
		).toThrow(/at most 10 if conditions/);
	});

	it("applies a limit to the conditions below it, until another replaces it", () => {
		const rule = {
			conditions: [],
			requirements: [
				newWhenLimit({ kind: "at", moment: { stage: "burst", offset: "0" } }),
				{ ...newTest(), value: "1" },
				{ ...newTest(), value: "2" },
				newWhenLimit({ kind: "always" }),
				{ kind: "quantifier", quantifier: "any" },
				{
					kind: "where",
					where: { kind: "region", region: { ...newCircle(), maxKm: "5" } },
				},
				{ ...newTest(), value: "3" },
			],
		} as const;

		const [built] = build({ rules: [rule as never] }).rules;

		expect(built?.then.map((c) => c.when?.kind)).toEqual([
			"relative",
			"relative",
			undefined,
		]);
		expect(built?.then.map((c) => c.quantifier)).toEqual([
			undefined,
			undefined,
			"any",
		]);
		expect(built?.then.map((c) => c.where?.shape)).toEqual([
			undefined,
			undefined,
			"circle",
		]);
	});

	it("builds a condition from each test only, not from a limit", () => {
		const rule = {
			conditions: [newWhenLimit(), { ...newTest(), value: "1" }],
			requirements: [{ ...newTest(), value: "1" }],
		};

		const [built] = build({ rules: [rule] }).rules;

		expect(built?.if).toHaveLength(1);
		expect(built?.then[0]?.when).toBeUndefined();
	});

	it("needs a then condition, not only a limit", () => {
		expect(() =>
			build({
				rules: [{ conditions: [], requirements: [newWhenLimit()] }],
			}),
		).toThrow(/needs a "then"/);
	});

	it("needs a then condition", () => {
		expect(() =>
			build({ rules: [{ conditions: [], requirements: [] }] }),
		).toThrow(/needs a "then"/);
	});
});
