import { beforeEach, describe, expect, it } from "vitest";
import { SavedPlans } from "../src/plans/savedPlans.ts";
import { StorageFull } from "../src/storage/storedList.ts";
import { planRequest } from "./plans.ts";

beforeEach(() => window.localStorage.clear());

const plans = () => new SavedPlans(window.localStorage);

describe("SavedPlans", () => {
	it("keeps plans between visits", () => {
		plans().save({ name: "Morning", request: planRequest() });
		expect(plans().list()).toEqual([
			{ name: "Morning", request: planRequest() },
		]);
	});

	it("replaces a plan saved under the same name", () => {
		plans().save({ name: "Morning", request: planRequest() });
		plans().save({ name: "Evening", request: planRequest() });
		plans().save({
			name: "Morning",
			request: planRequest({ launch_latitude: 10 }),
		});

		expect(
			plans()
				.list()
				.map((plan) => plan.name),
		).toEqual(["Morning", "Evening"]);
		expect(plans().list()[0]?.request.launch_latitude).toBe(10);
	});

	it("deletes a plan", () => {
		plans().save({ name: "Morning", request: planRequest() });
		plans().save({ name: "Evening", request: planRequest() });

		plans().remove("Morning");

		expect(
			plans()
				.list()
				.map((plan) => plan.name),
		).toEqual(["Evening"]);
	});

	it("ignores what is not a plan", () => {
		window.localStorage.setItem(
			"tawhiri.plans",
			JSON.stringify([
				{ name: "Good", request: planRequest() },
				{ name: "Bad", request: { profile: "standard" } },
				"nonsense",
			]),
		);

		expect(
			plans()
				.list()
				.map((plan) => plan.name),
		).toEqual(["Good"]);
	});

	it("says when the browser has no room", () => {
		const full = {
			getItem: () => null,
			setItem: () => {
				throw new DOMException("full", "QuotaExceededError");
			},
		} as unknown as Storage;

		expect(() =>
			new SavedPlans(full).save({ name: "x", request: planRequest() }),
		).toThrow(StorageFull);
	});
});
