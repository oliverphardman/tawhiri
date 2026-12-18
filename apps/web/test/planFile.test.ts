import { describe, expect, it } from "vitest";
import {
	isPlanRequest,
	parsePlan,
	serialisePlan,
} from "../src/plans/planFile.ts";
import { InvalidSettings } from "../src/prediction/settings.ts";
import { planRequest } from "./plans.ts";

describe("plan files", () => {
	it("gives back the plan that was written", () => {
		const request = planRequest({ dataset_providers: "noaa" });
		expect(parsePlan(serialisePlan(request))).toEqual(request);
	});

	it("writes JSON that says what it is", () => {
		const file = JSON.parse(serialisePlan(planRequest()));
		expect(file).toMatchObject({ format: "tawhiri-plan", version: 1 });
		expect(file.plan.launch_latitude).toBe(52);
	});

	it("reads a request as the API takes it", () => {
		const request = planRequest();
		expect(parsePlan(JSON.stringify(request))).toEqual(request);
	});

	it.each([
		["not JSON", "{"],
		["not an object", "[1]"],
		["an unrelated object", '{"hello":"world"}'],
		["a plan with no rules", JSON.stringify({ ...planRequest(), rules: 3 })],
		[
			"a plan with no ascent rate",
			JSON.stringify({ ...planRequest(), ascent_rate: undefined }),
		],
		["a plan in a file with none", '{"plan":"x"}'],
	])("refuses %s", (_name, text) => {
		expect(() => parsePlan(text)).toThrow(InvalidSettings);
	});

	it("recognises the parts every plan has", () => {
		expect(isPlanRequest(planRequest())).toBe(true);
		expect(isPlanRequest({ ...planRequest(), profile: "reverse" })).toBe(false);
		expect(isPlanRequest(null)).toBe(false);
	});
});
