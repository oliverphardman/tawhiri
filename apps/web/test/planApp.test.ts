import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type PlanClient } from "../src/api/tawhiriClient.ts";
import type { PlanRequest, PlanStatus } from "../src/api/types.ts";
import { PlanApp, type PlanTiming } from "../src/plans/planApp.ts";
import type { FlightSet, FlightViewer } from "../src/player/flightViewer.ts";
import { PreferenceStore } from "../src/preferences/preferences.ts";
import { byId } from "../src/ui/dom.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { PlanForm } from "../src/ui/planForm.ts";
import { ResultsPanel } from "../src/ui/resultsPanel.ts";
import { RuleBuilder } from "../src/ui/ruleBuilder.ts";
import { Toaster } from "../src/ui/toaster.ts";
import { NOW } from "./fixtures.ts";
import { loadPage, type, utc } from "./page.ts";
import {
	PLAN_ID,
	SET_ID,
	flightId,
	planFlight,
	planRequest,
	planResponse,
	planStatus,
} from "./plans.ts";
import { viewerStub } from "./viewerStub.ts";
import { pointTool } from "./pointTool.ts";

beforeEach(loadPage);

const pending = (status: PlanStatus["status"] = "pending") =>
	planStatus({ status, flight_set_id: undefined });

function setUp(overrides: Partial<Record<keyof PlanClient, unknown>> = {}) {
	const client = {
		createPlan: vi.fn<PlanClient["createPlan"]>(async () => pending()),
		draftPlan: vi.fn<PlanClient["draftPlan"]>(async () => ({
			launch_latitude: 52,
		})),
		plan: vi.fn<PlanClient["plan"]>(async () => planStatus()),
		flightSet: vi.fn<PlanClient["flightSet"]>(async () =>
			planResponse(planFlight(2), planFlight(0)),
		),
		flight: vi.fn<PlanClient["flight"]>(),
		latestDatasets: vi.fn<PlanClient["latestDatasets"]>(async () => [
			dataset("2026-05-01T06:00:00Z"),
		]),
		...overrides,
	} as PlanClient & {
		createPlan: ReturnType<typeof vi.fn<PlanClient["createPlan"]>>;
		plan: ReturnType<typeof vi.fn<PlanClient["plan"]>>;
		flightSet: ReturnType<typeof vi.fn<PlanClient["flightSet"]>>;
		latestDatasets: ReturnType<typeof vi.fn<PlanClient["latestDatasets"]>>;
	};
	const form = new LaunchForm(utc);
	form.setPosition(52.2, 0.1, null);
	const rules = new RuleBuilder({ edit: vi.fn() }, pointTool().picker);
	const plan = new PlanForm(form, rules, utc, NOW);
	const viewer = viewerStub();
	const tabs = { set: vi.fn() };
	const history = { replaceState: vi.fn<History["replaceState"]>() };
	const sleep = vi.fn<PlanTiming["sleep"]>(async () => {});
	const app = new PlanApp(
		client,
		form,
		plan,
		new ResultsPanel(utc),
		new Toaster(
			byId("toasts"),
			new PreferenceStore(window.localStorage, false),
		),
		viewer as unknown as FlightViewer,
		utc,
		tabs,
		history,
		{ clock: () => NOW, sleep },
	);
	app.start();
	form.setMode("advanced");
	return { app, client, form, plan, rules, viewer, tabs, history, sleep };
}

const dataset = (run: string) => ({
	provider: "noaa",
	dataset: run,
	version: run,
	forecast_start: "",
	forecast_end: "",
	stale: false,
});

const toasts = (kind: string) =>
	[...byId("toasts").querySelectorAll(`.toast.${kind} p`)].map(
		(toast) => toast.textContent,
	);

const submit = () =>
	byId<HTMLFormElement>("launch-form").dispatchEvent(
		new Event("submit", { cancelable: true }),
	);

const settle = () => new Promise((resolve) => setTimeout(resolve));
const invalid = (id: string) =>
	byId(id).getAttribute("aria-invalid") === "true";

describe("PlanApp drafting", () => {
	it("returns the plan a description implies", async () => {
		const { app, client } = setUp();

		await expect(app.draft("From Reading")).resolves.toEqual({
			launch_latitude: 52,
		});

		expect(client.draftPlan).toHaveBeenCalledWith("From Reading");
	});

	it("says why a description could not be used", async () => {
		const { app } = setUp({
			draftPlan: vi.fn(async () => {
				throw new ApiError("The service ran into a problem.", {
					status: 502,
				});
			}),
		});

		await expect(app.draft("Hello")).resolves.toBeNull();

		expect(toasts("error")).toEqual([
			"That description could not be turned into a flight plan. Try rephrasing it.",
		]);
	});

	it("reports other failures as they are", async () => {
		const { app } = setUp({
			draftPlan: vi.fn(async () => {
				throw new ApiError("Too many requests.", { status: 429 });
			}),
		});

		await expect(app.draft("Hello")).resolves.toBeNull();

		expect(toasts("error")).toEqual(["Too many requests."]);
	});
});

describe("PlanApp applying a description", () => {
	it("changes only the fields the description mentions", () => {
		const { app, plan, tabs } = setUp();
		app.load(planRequest({ rules: [] }), false);
		const before = plan.read();

		app.apply({ ascent_rate: { min: 4, max: 6 }, launch_longitude: -1.5 });

		expect(tabs.set).toHaveBeenCalledWith("advanced");
		expect(plan.read()).toEqual({
			...before,
			longitude: -1.5,
			ascentRate: { min: "4", max: "6" },
		});
	});
});

describe("PlanApp searching", () => {
	it("creates a plan when the form is submitted in the advanced tab", async () => {
		const { client } = setUp();

		submit();
		await settle();

		expect(client.createPlan).toHaveBeenCalledTimes(1);
	});

	describe("searching for flights that are already shown", () => {
		const searchTwice = async (
			app: ReturnType<typeof setUp>,
			change?: () => void,
		) => {
			submit();
			await settle();
			app.client.latestDatasets.mockClear();
			change?.();
			submit();
			await settle();
		};

		it("does nothing when neither the plan nor the forecast changed", async () => {
			const context = setUp();
			await searchTwice(context);
			expect(context.client.latestDatasets).toHaveBeenCalledTimes(1);
			expect(context.client.createPlan).toHaveBeenCalledTimes(1);
		});

		it("reports whether searching would repeat the shown flights", async () => {
			const context = setUp();
			expect(await context.app.isRedundant()).toBe(false);
			submit();
			await settle();
			expect(await context.app.isRedundant()).toBe(true);
			type("plan-ascent-min", "4", "input");
			expect(await context.app.isRedundant()).toBe(false);
			type("plan-ascent-min", "", "input");
			expect(await context.app.isRedundant()).toBe(false);
			context.client.latestDatasets.mockResolvedValue([
				dataset("2026-05-01T12:00:00Z"),
			]);
			expect(await context.app.isRedundant()).toBe(false);
		});

		it("searches again once the plan changes", async () => {
			const context = setUp();
			await searchTwice(context, () => type("plan-ascent-min", "4", "input"));
			expect(context.client.createPlan).toHaveBeenCalledTimes(2);
		});

		it("searches again once a newer forecast is out", async () => {
			const context = setUp();
			await searchTwice(context, () =>
				context.client.latestDatasets.mockResolvedValue([
					dataset("2026-05-01T12:00:00Z"),
				]),
			);
			expect(context.client.createPlan).toHaveBeenCalledTimes(2);
		});

		it("searches again when the forecasts cannot be checked", async () => {
			const context = setUp();
			await searchTwice(context, () =>
				context.client.latestDatasets.mockRejectedValue(new ApiError("Down")),
			);
			expect(context.client.createPlan).toHaveBeenCalledTimes(2);
		});
	});

	it("sends the launch, the ranges and the window", async () => {
		const { client } = setUp();
		type("plan-ascent-min", "4", "input");
		type("plan-ascent-max", "6", "input");
		type("plan-start-date", "2026-05-04");
		type("plan-end-date", "2026-05-06");

		submit();
		await settle();

		const [request] = client.createPlan.mock.calls[0] as [PlanRequest];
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

	it("polls for the plan, waiting longer each time, until it is complete", async () => {
		const { client, sleep } = setUp();
		client.createPlan.mockResolvedValue(pending());
		client.plan
			.mockResolvedValueOnce(pending("running"))
			.mockResolvedValueOnce(pending("running"))
			.mockResolvedValue(planStatus());

		submit();
		await settle();

		expect(client.plan).toHaveBeenCalledTimes(3);
		expect(client.plan).toHaveBeenCalledWith(PLAN_ID);
		expect(client.flightSet).toHaveBeenCalledWith(SET_ID);
		expect(sleep.mock.calls.map((call) => call[0])).toEqual([1000, 1500, 2250]);
	});

	it("gives up on a plan that never finishes", async () => {
		const { client, viewer } = setUp();
		client.plan.mockResolvedValue(pending("running"));

		submit();
		await settle();

		expect(toasts("error")).toEqual([
			"The search is taking too long. Try it again.",
		]);
		expect(client.flightSet).not.toHaveBeenCalled();
		expect(viewer.clear).toHaveBeenCalled();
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
		response.summary = {
			launch_times: 6,
			skipped: 1,
			evaluations: 40,
			matched: 80,
		};
		setUp({ flightSet: vi.fn(async () => response) });

		submit();
		await settle();

		expect(toasts("information")).toEqual([
			"Showing 1 of 80 flights that satisfy the rules.",
		]);
	});

	it("passes on the warnings", async () => {
		const response = planResponse(planFlight(0));
		response.warnings = ["The search stopped early."];
		setUp({ flightSet: vi.fn(async () => response) });

		submit();
		await settle();

		expect(toasts("warning")).toEqual(["The search stopped early."]);
	});

	it("says when no flight satisfies the rules", async () => {
		const { viewer } = setUp({ flightSet: vi.fn(async () => planResponse()) });

		submit();
		await settle();

		expect(viewer.show).not.toHaveBeenCalled();
		expect(viewer.clear).toHaveBeenCalled();
		expect(toasts("error")[0]).toMatch(
			/No flight satisfied the rules, from 5 launch times/,
		);
	});

	it("reports a plan that failed", async () => {
		const { viewer, client } = setUp();
		client.plan.mockResolvedValue(
			planStatus({
				status: "failed",
				flight_set_id: undefined,
				error: "No launch time in the window is covered by the forecast.",
			}),
		);

		submit();
		await settle();

		expect(toasts("error")).toEqual([
			"No launch time in the window is covered by the forecast.",
		]);
		expect(viewer.clear).toHaveBeenCalled();
		expect(byId<HTMLButtonElement>("run").disabled).toBe(false);
	});

	it("reports what the service refused", async () => {
		const { viewer } = setUp({
			createPlan: vi.fn(async () => {
				throw new ApiError("Must not be in the past.");
			}),
		});

		submit();
		await settle();

		expect(toasts("error")).toEqual(["Must not be in the past."]);
		expect(viewer.clear).toHaveBeenCalled();
		expect(byId<HTMLButtonElement>("run").disabled).toBe(false);
	});

	it("reports a plan that is not valid without asking the service", async () => {
		const { client, viewer } = setUp();
		type("plan-ascent-min", "");

		submit();
		await settle();

		expect(client.createPlan).not.toHaveBeenCalled();
		expect(viewer.setBusy).not.toHaveBeenCalled();
		expect(toasts("error")).toEqual(["Ascent rate must be a number."]);
	});

	it("names the rule that is not valid", async () => {
		const { rules, client } = setUp();
		byId("add-rule").click();
		expect(rules.read()).toHaveLength(1);

		submit();
		await settle();

		expect(client.createPlan).not.toHaveBeenCalled();
		expect(toasts("error")).toEqual([
			"Rule 1, then 1: The value must be a number.",
		]);
	});

	it("is busy while it searches", async () => {
		let finish: (() => void) | undefined;
		const { viewer } = setUp({
			flightSet: vi.fn(
				() =>
					new Promise((resolve) => {
						finish = () => resolve(planResponse(planFlight(0)));
					}),
			),
		});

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
		const { viewer, app } = setUp({
			flightSet: vi.fn(
				() =>
					new Promise((resolve) => {
						finishers.push(() =>
							resolve(planResponse(planFlight(finishers.length))),
						);
					}),
			),
		});

		const first = app.search();
		await settle();
		const second = app.search();
		await settle();
		finishers[1]?.();
		await second;
		finishers[0]?.();
		await first;

		expect(viewer.show).toHaveBeenCalledTimes(1);
	});

	it("does not search for a reverse prediction", async () => {
		const { client } = setUp();
		type("profile", "reverse", "change");

		submit();
		await settle();

		expect(client.createPlan).not.toHaveBeenCalled();
		expect(toasts("error")[0]).toMatch(
			/Reverse predictions cannot be searched/,
		);
	});

	it("lets the plan float", async () => {
		const { client } = setUp();
		type("profile", "float", "change");
		type("plan-target-min", "12000");

		submit();
		await settle();

		const [request] = client.createPlan.mock.calls[0] as [PlanRequest];
		expect(request).toMatchObject({
			profile: "float",
			float_altitude: 12_000,
			float_duration: 3600,
		});
		expect(request).not.toHaveProperty("descent_rate");
	});
});

describe("PlanApp links and export", () => {
	it("puts the plan and the selected flight in the URL", async () => {
		const { viewer, history } = setUp();

		submit();
		await settle();

		expect(history.replaceState).toHaveBeenLastCalledWith(
			null,
			"",
			`?plan=${PLAN_ID}&flight=${flightId(0)}`,
		);
		viewer.select(1);
		expect(history.replaceState).toHaveBeenLastCalledWith(
			null,
			"",
			`?plan=${PLAN_ID}&flight=${flightId(2)}`,
		);
	});

	it("offers the selected flight for export, and only that one", async () => {
		const { viewer } = setUp();
		const exportButton = byId<HTMLButtonElement>("open-export");

		submit();
		await settle();
		expect(exportButton.disabled).toBe(false);

		let text = "";
		const original = URL.createObjectURL;
		URL.createObjectURL = (blob: Blob | MediaSource) => {
			void (blob as Blob).text().then((value) => (text = value));
			return "blob:flight";
		};
		viewer.select(1);
		byId("export-formats").querySelectorAll("button")[1]?.click();
		await settle();
		URL.createObjectURL = original;

		const rows = text.trim().split("\n");
		expect(rows[0]).toBe("launch_time,time,latitude,longitude,altitude");
		expect(rows).toHaveLength(4);
		expect(rows[1]).toContain(
			new Date(NOW.getTime() + 2 * 3_600_000).toISOString(),
		);
	});

	it("does not offer anything to export when a search finds nothing", async () => {
		setUp({ flightSet: vi.fn(async () => planResponse()) });

		submit();
		await settle();

		expect(byId<HTMLButtonElement>("open-export").disabled).toBe(true);
	});
});

describe("PlanApp elapsed dates", () => {
	it("highlights a start date that has passed and does not search", async () => {
		const { client } = setUp();
		type("plan-start-date", "2026-04-30");

		submit();
		await settle();

		expect(client.createPlan).not.toHaveBeenCalled();
		expect(invalid("plan-start-date")).toBe(true);
		expect(invalid("plan-end-date")).toBe(false);
		expect(toasts("error")).toEqual([
			"Some dates have passed. Update the highlighted dates, then find flights.",
		]);
	});

	it("highlights the start time as well when the start is today", async () => {
		setUp();
		type("plan-start-date", "2026-05-01");
		type("plan-start-time", "09:00");

		submit();
		await settle();

		expect(invalid("plan-start-date")).toBe(true);
		expect(invalid("plan-start-time")).toBe(true);
	});

	it("highlights an end date that has passed", async () => {
		setUp();
		type("plan-start-date", "2026-05-02");
		type("plan-end-date", "2026-04-30");

		submit();
		await settle();

		expect(invalid("plan-start-date")).toBe(false);
		expect(invalid("plan-end-date")).toBe(true);
	});

	it("stops highlighting a field once it is changed, and then searches", async () => {
		const { client } = setUp();
		type("plan-start-date", "2026-04-30");
		submit();
		await settle();

		type("plan-start-date", "2026-05-03");
		type("plan-end-date", "2026-05-04");
		expect(invalid("plan-start-date")).toBe(false);
		submit();
		await settle();

		expect(client.createPlan).toHaveBeenCalledTimes(1);
	});
});

describe("PlanApp opening a plan", () => {
	const shared = planRequest({
		ascent_rate: { min: 4, max: 6 },
		window: {
			start_date: "2026-05-04",
			start_time: "09:00:00",
			end_time: "17:00:00",
			interval: 1800,
		},
	});

	it("fills in the form from the plan and shows its flights", async () => {
		const { app, client, tabs, viewer } = setUp();
		client.plan.mockResolvedValue(planStatus({ request: shared }));

		await app.open(PLAN_ID, null);

		expect(tabs.set).toHaveBeenCalledWith("advanced");
		expect(byId<HTMLInputElement>("plan-ascent-min").value).toBe("4");
		expect(byId<HTMLInputElement>("plan-ascent-max").value).toBe("6");
		expect(byId<HTMLInputElement>("plan-start-date").value).toBe("2026-05-04");
		expect(byId<HTMLInputElement>("plan-start-time").value).toBe("09:00");
		expect(byId<HTMLSelectElement>("plan-interval").value).toBe("30");
		expect(client.createPlan).not.toHaveBeenCalled();
		expect(viewer.show).toHaveBeenCalledTimes(1);
	});

	it("selects the flight in the link", async () => {
		const { app, viewer } = setUp();

		await app.open(PLAN_ID, flightId(2));

		expect(viewer.select).toHaveBeenCalledWith(1);
		expect(viewer.selected?.start.time.getTime()).toBe(
			NOW.getTime() + 2 * 3_600_000,
		);
	});

	it("selects the first flight if the link names one that is not there", async () => {
		const { app, viewer } = setUp();

		await app.open(PLAN_ID, flightId(9));

		expect(viewer.select).not.toHaveBeenCalled();
		expect(viewer.selected?.start.time.getTime()).toBe(NOW.getTime());
	});

	it("waits for a plan that is still running", async () => {
		const { app, client } = setUp();
		client.plan
			.mockResolvedValueOnce(pending("running"))
			.mockResolvedValue(planStatus());

		await app.open(PLAN_ID, null);

		expect(client.flightSet).toHaveBeenCalledTimes(1);
	});

	it("finds the flights again when the forecast has replaced the old ones", async () => {
		const { app, client, viewer } = setUp();
		client.flightSet
			.mockRejectedValueOnce(
				new ApiError("Predict them again.", { status: 410 }),
			)
			.mockResolvedValue(planResponse(planFlight(0)));
		client.createPlan.mockResolvedValue(
			planStatus({ id: "44444444-4444-4444-8444-444444444444" }),
		);
		client.plan.mockResolvedValue(
			planStatus({ id: "44444444-4444-4444-8444-444444444444" }),
		);
		client.plan.mockResolvedValueOnce(planStatus());

		await app.open(PLAN_ID, null);

		expect(client.createPlan).toHaveBeenCalledTimes(1);
		expect(viewer.show).toHaveBeenCalledTimes(1);
	});

	it("highlights dates that have passed instead of finding the flights again", async () => {
		const { app, client, viewer } = setUp();
		client.plan.mockResolvedValue(
			planStatus({
				request: planRequest({
					window: { start_date: "2026-04-01", interval: 3600 },
				}),
			}),
		);
		client.flightSet.mockRejectedValue(new ApiError("Gone.", { status: 410 }));

		await app.open(PLAN_ID, null);

		expect(client.createPlan).not.toHaveBeenCalled();
		expect(viewer.show).not.toHaveBeenCalled();
		expect(invalid("plan-start-date")).toBe(true);
	});

	it("says when the plan has expired", async () => {
		const { app, client } = setUp();
		client.plan.mockRejectedValue(
			new ApiError("No such plan exists, or it has expired.", { status: 404 }),
		);

		await app.open(PLAN_ID, null);

		expect(toasts("error")).toEqual([
			"No such plan exists, or it has expired.",
		]);
		expect(byId<HTMLButtonElement>("run").disabled).toBe(false);
	});

	it("fills in the form for a plan that failed, and says why", async () => {
		const { app, client, viewer } = setUp();
		client.plan.mockResolvedValue(
			planStatus({
				status: "failed",
				flight_set_id: undefined,
				error: "The search could not be completed.",
				request: shared,
			}),
		);

		await app.open(PLAN_ID, null);

		expect(byId<HTMLInputElement>("plan-ascent-min").value).toBe("4");
		expect(toasts("error")).toEqual(["The search could not be completed."]);
		expect(viewer.show).not.toHaveBeenCalled();
	});
});

describe("PlanApp loading a saved plan", () => {
	const request = planRequest({
		ascent_rate: { min: 3, max: 7 },
		window: { start_date: "2026-05-04", start_time: "10:00", interval: 3600 },
	});

	it("fills in the form without searching", async () => {
		const { app, client, tabs } = setUp();

		await app.load(request, false);

		expect(tabs.set).toHaveBeenCalledWith("advanced");
		expect(byId<HTMLInputElement>("plan-ascent-max").value).toBe("7");
		expect(client.createPlan).not.toHaveBeenCalled();
	});

	it("searches when asked to run it", async () => {
		const { app, client } = setUp();

		await app.load(request, true);

		expect(client.createPlan).toHaveBeenCalledTimes(1);
	});

	it("highlights what needs updating, and does not run it", async () => {
		const { app, client } = setUp();

		await app.load(
			{ ...request, window: { ...request.window, start_date: "2026-01-01" } },
			true,
		);

		expect(invalid("plan-start-date")).toBe(true);
		expect(client.createPlan).not.toHaveBeenCalled();
	});

	it("describes the plan that is on the form", () => {
		const { app } = setUp();
		type("plan-ascent-min", "4", "input");
		type("plan-ascent-max", "6", "input");

		expect(app.request()).toMatchObject({ ascent_rate: { min: 4, max: 6 } });
	});
});
