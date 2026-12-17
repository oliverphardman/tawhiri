import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type PlanClient } from "../src/api/tawhiriClient.ts";
import type { PlanRequest } from "../src/api/types.ts";
import { PlanApp } from "../src/plans/planApp.ts";
import type { FlightSet, FlightViewer } from "../src/player/flightViewer.ts";
import { byId } from "../src/ui/dom.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { PlanForm } from "../src/ui/planForm.ts";
import { ResultsPanel } from "../src/ui/resultsPanel.ts";
import { RuleBuilder } from "../src/ui/ruleBuilder.ts";
import { Toaster } from "../src/ui/toaster.ts";
import { NOW } from "./fixtures.ts";
import { loadPage, type, utc } from "./page.ts";
import { planFlight, planResponse } from "./plans.ts";

beforeEach(loadPage);

function setUp(
	searchPlans = vi.fn<PlanClient["searchPlans"]>(async () =>
		planResponse(planFlight(2), planFlight(0)),
	),
) {
	const form = new LaunchForm(utc);
	form.setPosition(52.2, 0.1, null);
	const rules = new RuleBuilder({ edit: vi.fn() });
	const plan = new PlanForm(form, rules, utc, NOW);
	const viewer = {
		show: vi.fn<(set: FlightSet) => void>(),
		clear: vi.fn(),
		setBusy: vi.fn<(busy: boolean) => void>(),
	};
	const app = new PlanApp(
		{ searchPlans },
		form,
		plan,
		new ResultsPanel(utc),
		new Toaster(byId("toasts")),
		viewer as unknown as FlightViewer,
		utc,
		() => NOW,
	);
	app.start();
	form.setMode("advanced");
	return { app, form, plan, rules, viewer, searchPlans };
}

const toasts = (kind: string) =>
	[...byId("toasts").querySelectorAll(`.toast.${kind} p`)].map(
		(toast) => toast.textContent,
	);

const submit = () =>
	byId<HTMLFormElement>("launch-form").dispatchEvent(
		new Event("submit", { cancelable: true }),
	);

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("PlanApp", () => {
	it("searches when the form is submitted in the advanced tab", async () => {
		const { searchPlans } = setUp();

		submit();
		await settle();

		expect(searchPlans).toHaveBeenCalledTimes(1);
	});

	it("sends the launch, the ranges and the window", async () => {
		const { searchPlans } = setUp();
		type("plan-ascent-min", "4", "input");
		type("plan-ascent-max", "6", "input");
		type("plan-start-date", "2026-05-04");
		type("plan-end-date", "2026-05-06");

		submit();
		await settle();

		const [request] = searchPlans.mock.calls[0] as [PlanRequest];
		expect(request).toMatchObject({
			profile: "standard",
			launch_latitude: 52.2,
			launch_longitude: 0.1,
			ascent_rate: { min: 4, max: 6 },
			burst_altitude: 30_000,
			descent_rate: 5,
			window: {
				start_date: "2026-05-04",
				start_time: "09:00",
				end_time: "17:00",
				end_date: "2026-05-06",
				interval: 3600,
			},
			rules: [],
		});
		expect(request).not.toHaveProperty("float_altitude");
	});

	it("shows the flights in launch order, with what was chosen for each", async () => {
		const { viewer } = setUp();

		submit();
		await settle();

		const [set] = viewer.show.mock.calls[0] as [FlightSet];
		expect(set.flights.map((flight) => flight.start.time.getTime())).toEqual([
			NOW.getTime(),
			NOW.getTime() + 2 * 3_600_000,
		]);
		expect(set.attributions).toEqual(["Data from NOAA."]);
		expect(toasts("information")).toEqual([
			"Found 2 flights that satisfy the rules.",
		]);
	});

	it("says when only some of the flights are shown", async () => {
		const response = planResponse(planFlight(0));
		response.summary.matched = 80;
		setUp(vi.fn(async () => response));

		submit();
		await settle();

		expect(toasts("information")).toEqual([
			"Showing 1 of 80 flights that satisfy the rules.",
		]);
	});

	it("passes on the warnings", async () => {
		const response = planResponse(planFlight(0));
		response.warnings = ["The search stopped early."];
		setUp(vi.fn(async () => response));

		submit();
		await settle();

		expect(toasts("warning")).toEqual(["The search stopped early."]);
	});

	it("says when no flight satisfies the rules", async () => {
		const { viewer } = setUp(vi.fn(async () => planResponse()));

		submit();
		await settle();

		expect(viewer.show).not.toHaveBeenCalled();
		expect(viewer.clear).toHaveBeenCalled();
		expect(toasts("error")[0]).toMatch(
			/No flight satisfied the rules, from 5 launch times/,
		);
	});

	it("reports what the service refused", async () => {
		const { viewer } = setUp(
			vi.fn(async () => {
				throw new ApiError("Must not be in the past.");
			}),
		);

		submit();
		await settle();

		expect(toasts("error")).toEqual(["Must not be in the past."]);
		expect(viewer.clear).toHaveBeenCalled();
		expect(byId<HTMLButtonElement>("run").disabled).toBe(false);
	});

	it("reports a plan that is not valid without asking the service", async () => {
		const { searchPlans, viewer } = setUp();
		type("plan-ascent-min", "");

		submit();
		await settle();

		expect(searchPlans).not.toHaveBeenCalled();
		expect(viewer.setBusy).not.toHaveBeenCalled();
		expect(toasts("error")).toEqual(["Ascent rate must be a number."]);
	});

	it("names the rule that is not valid", async () => {
		const { rules, searchPlans } = setUp();
		byId("add-rule").click();
		expect(rules.read()).toHaveLength(1);

		submit();
		await settle();

		expect(searchPlans).not.toHaveBeenCalled();
		expect(toasts("error")).toEqual([
			"Rule 1, then 1: The value must be a number.",
		]);
	});

	it("is busy while it searches", async () => {
		let finish: (() => void) | undefined;
		const { viewer } = setUp(
			vi.fn(
				() =>
					new Promise((resolve) => {
						finish = () => resolve(planResponse(planFlight(0)));
					}),
			),
		);

		submit();
		await settle();
		expect(byId<HTMLButtonElement>("run").disabled).toBe(true);
		expect(viewer.setBusy).toHaveBeenLastCalledWith(true);

		finish?.();
		await settle();
		expect(byId<HTMLButtonElement>("run").disabled).toBe(false);
		expect(viewer.setBusy).toHaveBeenLastCalledWith(false);
	});

	it("shows only the latest search", async () => {
		const finishers: (() => void)[] = [];
		const { viewer, app } = setUp(
			vi.fn(
				() =>
					new Promise((resolve) => {
						finishers.push(() =>
							resolve(planResponse(planFlight(finishers.length))),
						);
					}),
			),
		);

		const first = app.search();
		const second = app.search();
		finishers[1]?.();
		await second;
		finishers[0]?.();
		await first;

		expect(viewer.show).toHaveBeenCalledTimes(1);
	});

	it("does not search for a reverse prediction", async () => {
		const { searchPlans } = setUp();
		type("profile", "reverse", "change");

		submit();
		await settle();

		expect(searchPlans).not.toHaveBeenCalled();
		expect(toasts("error")[0]).toMatch(
			/Reverse predictions cannot be searched/,
		);
	});

	it("lets the plan float", async () => {
		const { searchPlans } = setUp();
		type("profile", "float", "change");
		type("plan-target-min", "12000");

		submit();
		await settle();

		const [request] = searchPlans.mock.calls[0] as [PlanRequest];
		expect(request).toMatchObject({
			profile: "float",
			float_altitude: 12_000,
			float_duration: 3600,
		});
		expect(request).not.toHaveProperty("descent_rate");
	});
});
