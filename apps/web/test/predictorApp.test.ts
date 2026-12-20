import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type TawhiriClient } from "../src/api/tawhiriClient.ts";
import type { PredictionResponse } from "../src/api/types.ts";
import { FlightRepository } from "../src/flights/flightRepository.ts";
import { SavedFlights } from "../src/flights/savedFlights.ts";
import type { PredictionMap } from "../src/map/predictionMap.ts";
import type { FlightViewer } from "../src/player/flightViewer.ts";
import { PredictorApp } from "../src/predictorApp.ts";
import type { Prediction } from "../src/prediction/prediction.ts";
import { PreferenceStore } from "../src/preferences/preferences.ts";
import { byId } from "../src/ui/dom.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { ResultsPanel } from "../src/ui/resultsPanel.ts";
import { Toaster } from "../src/ui/toaster.ts";
import { entry, failed, NOW, predictions } from "./fixtures.ts";
import { click, loadPage, type, utc } from "./page.ts";
import { planFlight } from "./plans.ts";
import { viewerStub } from "./viewerStub.ts";

const FIRST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SECOND = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const flight = entry(
	[
		[0, 0],
		[1, 30_000],
		[2, 0],
	],
	1,
);

function setUp() {
	const client = {
		predict: vi.fn(async () => predictions(flight)),
		flight: vi.fn<TawhiriClient["flight"]>(),
		latestDatasets: vi.fn(async () => [
			{
				provider: "noaa",
				dataset: "2026-05-01T06:00:00Z",
				forecast_start: "2026-05-01T06:00:00Z",
				forecast_end: "2026-05-09T06:00:00Z",
				stale: true,
			},
		]),
	};
	const map = {
		setLaunch: vi.fn(),
		showLaunch: vi.fn(),
	};
	const viewer = viewerStub();
	const clipboard = {
		writeText: vi.fn<Clipboard["writeText"]>(async () => {}),
	};
	const form = new LaunchForm(utc);
	form.setPosition(52, 0, null);
	const saved = new SavedFlights(
		new FlightRepository(window.localStorage),
		client as unknown as TawhiriClient,
	);
	const app = new PredictorApp(
		client as unknown as TawhiriClient,
		form,
		new ResultsPanel(utc),
		new Toaster(
			byId("toasts"),
			new PreferenceStore(window.localStorage, false),
		),
		viewer as unknown as FlightViewer,
		map as unknown as PredictionMap,
		saved,
		{ history: window.history, location: window.location, clipboard },
	);
	app.start();
	return { app, client, map, form, viewer, clipboard, saved };
}

const toasts = (kind: "information" | "warning" | "error") =>
	[...byId("toasts").querySelectorAll(`.${kind}:not(.leaving) > p`)].map(
		(message) => message.textContent,
	);
const information = () => toasts("information").join();

const shared = () => new URLSearchParams(window.location.search);

beforeEach(() => {
	vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
	loadPage();
	window.history.replaceState(null, "", "/");
	URL.createObjectURL = vi.fn(() => "blob:file");
	URL.revokeObjectURL = vi.fn();
});

afterEach(() => vi.useRealTimers());

describe("PredictorApp", () => {
	it("lists the available forecasts", async () => {
		setUp();
		await vi.waitFor(() =>
			expect(byId("datasets").textContent).toContain("out of date"),
		);
	});

	it("shows a flight and pins its launch time in the URL", async () => {
		const { app, viewer } = setUp();
		await app.predict();
		expect(viewer.show).toHaveBeenCalled();
		expect(byId<HTMLButtonElement>("open-export").disabled).toBe(false);
		expect(shared().get("launch_datetime")).toBe(NOW.toISOString());
	});

	it("keeps the timeline while predicting again, and clears it on failure", async () => {
		const { app, client, viewer } = setUp();
		await app.predict();
		viewer.clear.mockClear();
		const pending = app.predict();
		expect(viewer.clear).not.toHaveBeenCalled();
		expect(viewer.setBusy).toHaveBeenLastCalledWith(true);
		await pending;
		expect(viewer.setBusy).toHaveBeenLastCalledWith(false);
		expect(viewer.clear).not.toHaveBeenCalled();
		client.predict.mockRejectedValueOnce(new ApiError("Down."));
		await app.predict();
		expect(viewer.clear).toHaveBeenCalled();
	});

	it("shimmers the button while waiting", async () => {
		const { app } = setUp();
		const pending = app.predict();
		expect(byId("run").classList.contains("busy")).toBe(true);
		expect(byId("run").textContent?.trim()).toBe("Run prediction");
		await pending;
		expect(byId("run").classList.contains("busy")).toBe(false);
	});

	describe("running a prediction that is already shown", () => {
		const run = () => byId<HTMLFormElement>("launch-form").requestSubmit();

		it("does nothing when neither the settings nor the forecast changed", async () => {
			const { app, client, viewer } = setUp();
			await app.predict();
			viewer.show.mockClear();
			client.latestDatasets.mockResolvedValue([
				{
					provider: "noaa",
					dataset: "2026-05-01T06:00:00Z",
					forecast_start: "",
					forecast_end: "",
					stale: false,
				},
			]);

			const checks = client.latestDatasets.mock.calls.length;
			run();

			await vi.waitFor(() =>
				expect(client.latestDatasets).toHaveBeenCalledTimes(checks + 1),
			);
			await vi.advanceTimersByTimeAsync(1000);
			expect(client.predict).toHaveBeenCalledTimes(1);
			expect(viewer.show).not.toHaveBeenCalled();
		});

		it("does nothing for a flight opened from its identifier", async () => {
			const { app, client } = setUp();
			client.flight.mockResolvedValue(planFlight(0, { id: FIRST }));
			await app.openLink(new URLSearchParams(`flight=${FIRST}`));

			const checks = client.latestDatasets.mock.calls.length;
			run();

			await vi.waitFor(() =>
				expect(client.latestDatasets).toHaveBeenCalledTimes(checks + 1),
			);
			await vi.advanceTimersByTimeAsync(1000);
			expect(client.predict).not.toHaveBeenCalled();
		});

		it("does nothing for a saved flight shown from storage", async () => {
			const { app, client, saved } = setUp();
			await app.predict();
			saved.save("Test", app.current as Prediction);
			const [stored] = saved.list();
			await app.runSaved(stored as NonNullable<typeof stored>);

			const checks = client.latestDatasets.mock.calls.length;
			run();

			await vi.waitFor(() =>
				expect(client.latestDatasets).toHaveBeenCalledTimes(checks + 1),
			);
			await vi.advanceTimersByTimeAsync(1000);
			expect(client.predict).toHaveBeenCalledTimes(1);
		});

		it("runs again after the flights are cleared", async () => {
			const { app, client, viewer } = setUp();
			await app.predict();
			viewer.clear();

			run();

			await vi.waitFor(() => expect(client.predict).toHaveBeenCalledTimes(2));
		});

		it("runs again once the settings change", async () => {
			const { app, client } = setUp();
			await app.predict();

			type("descent-rate", "7", "change");
			run();

			await vi.waitFor(() => expect(client.predict).toHaveBeenCalledTimes(2));
		});

		it("reports whether running would repeat the shown prediction", async () => {
			const { app, client } = setUp();
			expect(await app.isRedundant()).toBe(false);
			await app.predict();
			expect(await app.isRedundant()).toBe(true);
			type("descent-rate", "7", "change");
			expect(await app.isRedundant()).toBe(false);
			type("descent-rate", "5", "change");
			expect(await app.isRedundant()).toBe(true);
			type("latitude", "");
			expect(await app.isRedundant()).toBe(false);
			type("latitude", "52");
			client.latestDatasets.mockResolvedValue([
				{
					provider: "noaa",
					dataset: "2026-05-01T12:00:00Z",
					forecast_start: "",
					forecast_end: "",
					stale: false,
				},
			]);
			expect(await app.isRedundant()).toBe(false);
		});

		it("runs again once a newer forecast is out", async () => {
			const { app, client } = setUp();
			await app.predict();
			client.latestDatasets.mockResolvedValue([
				{
					provider: "noaa",
					dataset: "2026-05-01T12:00:00Z",
					forecast_start: "",
					forecast_end: "",
					stale: false,
				},
			]);

			run();

			await vi.waitFor(() => expect(client.predict).toHaveBeenCalledTimes(2));
		});
	});

	it("outlines the fields that failed until they are changed", async () => {
		const { app } = setUp();
		type("latitude", "");
		await app.predict();
		expect(byId("latitude").getAttribute("aria-invalid")).toBe("true");
		expect(byId("longitude").hasAttribute("aria-invalid")).toBe(false);

		type("latitude", "52");
		expect(byId("latitude").hasAttribute("aria-invalid")).toBe(false);
	});

	it("clears the outline when the prediction is run again", async () => {
		const { app } = setUp();
		type("latitude", "");
		await app.predict();
		byId<HTMLInputElement>("latitude").value = "52";
		await app.predict();
		expect(byId("latitude").hasAttribute("aria-invalid")).toBe(false);
	});

	it("downloads each format", async () => {
		const { app } = setUp();
		await app.predict();
		const names: string[] = [];
		const clicked = vi
			.spyOn(HTMLAnchorElement.prototype, "click")
			.mockImplementation(function (this: HTMLAnchorElement) {
				names.push(this.download);
			});
		for (const label of ["JSON", "CSV", "KML"]) {
			click("export-formats", label);
		}
		clicked.mockRestore();
		expect(names).toEqual([
			"tawhiri_2026-05-01T1015.json",
			"tawhiri_2026-05-01T1015.csv",
			"tawhiri_2026-05-01T1015.kml",
		]);
	});

	it("puts the identifier of the selected flight in the URL", async () => {
		const { app, client, viewer } = setUp();
		client.predict.mockResolvedValue(
			predictions({ ...flight, id: FIRST }, { ...flight, id: SECOND }),
		);

		await app.predict();
		expect(shared().get("flight")).toBe(FIRST);

		viewer.select(1);
		expect(shared().get("flight")).toBe(SECOND);
		expect(shared().get("launch_datetime")).toBe(NOW.toISOString());
	});

	it("leaves the identifier out for a flight that has none", async () => {
		const { app } = setUp();
		await app.predict();
		expect(shared().has("flight")).toBe(false);
	});

	it("exports only the selected flight", async () => {
		const { app, client, viewer } = setUp();
		client.predict.mockResolvedValue(
			predictions({ ...flight, id: FIRST }, { ...flight, id: SECOND }),
		);
		await app.predict();
		const files: Blob[] = [];
		URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
			files.push(blob as Blob);
			return "blob:file";
		});
		vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

		viewer.select(1);
		click("export-formats", "JSON");

		const exported = JSON.parse(await (files[0] as Blob).text());
		expect(
			exported.output.predictions.map((p: { id: string }) => p.id),
		).toEqual([SECOND]);
	});

	it("says how many launch times failed", async () => {
		const { app, client } = setUp();
		client.predict.mockResolvedValue(predictions(flight, failed));
		await app.predict();
		expect(toasts("warning")).toEqual([
			"1 of 2 launch times could not be predicted.",
		]);
		expect(byId("toasts").querySelector("button")).not.toBeNull();
	});

	it("keeps data warnings until the next run", async () => {
		const { app, client } = setUp();
		client.predict.mockResolvedValueOnce(predictions(flight, failed));
		await app.predict();
		await app.share();
		expect(toasts("warning")).toHaveLength(1);
		await app.predict();
		expect(toasts("warning")).toEqual([]);
	});

	it("explains why nothing was predicted", async () => {
		const { app, client } = setUp();
		client.predict.mockResolvedValue(predictions(failed));
		await app.predict();
		expect(toasts("error")).toEqual(["Outside the forecast."]);
	});

	it("reports an API failure and allows another run", async () => {
		const { app, client } = setUp();
		client.predict.mockRejectedValue(new ApiError("Unavailable."));
		await app.predict();
		expect(toasts("error")).toEqual(["Unavailable."]);
		expect(byId<HTMLButtonElement>("run").disabled).toBe(false);
	});

	it("rejects bad input without calling the API", async () => {
		const { app, client } = setUp();
		byId<HTMLInputElement>("ascent-rate").value = "";
		await app.predict();
		expect(client.predict).not.toHaveBeenCalled();
		expect(toasts("error")).toHaveLength(1);
	});

	it("shows only the newest request's answer", async () => {
		const { app, client } = setUp();
		let answer: (value: PredictionResponse) => void = () => {};
		client.predict
			.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
			.mockRejectedValueOnce(new ApiError("Newer."));
		const older = app.predict();
		await app.predict();
		answer(predictions(flight));
		await older;
		expect(toasts("error")).toEqual(["Newer."]);
		expect(byId<HTMLButtonElement>("open-export").disabled).toBe(true);
	});

	it("moves the launch site to a picked position, forgetting the altitude and site", () => {
		const { app, map, form } = setUp();
		form.apply({ altitude: 120 });
		app.start();
		app.moveLaunchSite({ latitude: 1.23456, longitude: 2 });
		expect(form.read()).toMatchObject({
			latitude: 1.2346,
			longitude: 2,
			altitude: null,
		});
		expect(byId<HTMLSelectElement>("site").value).toBe("");
		expect(map.setLaunch).toHaveBeenCalledWith(form.read());
	});

	it("moves the launch site on request even while a prediction is shown", async () => {
		const { app, map, form } = setUp();
		app.start();
		await app.predict();

		app.moveLaunchSite({ latitude: 1.23456, longitude: 2 });

		expect(form.read()).toMatchObject({ latitude: 1.2346, longitude: 2 });
		expect(map.setLaunch).toHaveBeenCalledWith(form.read());
	});

	it("runs the prediction already fetched for an edited form", async () => {
		const { app, client } = setUp();
		app.start();
		vi.useFakeTimers({ now: NOW });
		type("descent-rate", "7", "change");
		await vi.runAllTimersAsync();
		await app.predict();
		expect(client.predict).toHaveBeenCalledTimes(1);
	});

	it("copies a link to the flight on show", async () => {
		const { app, clipboard } = setUp();
		await app.predict();
		await app.share();
		const copied = new URL(clipboard.writeText.mock.calls[0]?.[0] ?? "");
		expect(copied.searchParams.get("launch_datetime")).toBe(NOW.toISOString());
		expect(information()).toContain("copied");
	});

	it("shows the link when it cannot be copied", async () => {
		const { app, clipboard } = setUp();
		clipboard.writeText.mockRejectedValue(new Error("denied"));
		await app.share();
		expect(toasts("warning").join()).toContain("launch_latitude=52");
	});

	it("runs a shared link", async () => {
		const { app, client, form } = setUp();
		await app.openLink(
			new URLSearchParams(
				"launch_datetime=2026-05-02T09:00:00Z&launch_latitude=1&launch_longitude=2&dataset_providers=noaa",
			),
		);
		expect(client.predict).toHaveBeenCalled();
		expect(form.read()).toMatchObject({ latitude: 1, providers: ["noaa"] });
		expect(information()).toBe("");
	});

	it("launches now when a shared time has passed", async () => {
		const { app, form } = setUp();
		await app.openLink(
			new URLSearchParams("launch_datetime=2020-01-01T00:00:00Z"),
		);
		expect(form.read().time).toBeNull();
		expect(information()).toContain("has passed");
	});

	it("selects the flight a shared link names", async () => {
		const { app, client, viewer } = setUp();
		client.predict.mockResolvedValue(
			predictions({ ...flight, id: FIRST }, { ...flight, id: SECOND }),
		);

		await app.openLink(
			new URLSearchParams(
				`launch_datetime=2026-05-02T09:00:00Z&flight=${SECOND}`,
			),
		);

		expect(viewer.select).toHaveBeenCalledWith(1);
		expect(shared().get("flight")).toBe(SECOND);
	});

	it("opens a flight from its identifier alone", async () => {
		const { app, client, form, viewer } = setUp();
		client.flight.mockResolvedValue(planFlight(0, { id: FIRST }));

		await app.openLink(new URLSearchParams(`flight=${FIRST}`));

		expect(client.flight).toHaveBeenCalledWith(FIRST);
		expect(client.predict).not.toHaveBeenCalled();
		expect(form.read()).toMatchObject({
			latitude: 52,
			longitude: 0,
			ascentRate: 5,
			targetAltitude: 30_000,
			descentRate: 7.25,
		});
		expect(viewer.show).toHaveBeenCalledTimes(1);
		expect(shared().get("flight")).toBe(FIRST);
		expect(byId<HTMLButtonElement>("open-export").disabled).toBe(false);
	});

	it("says when the flight in a link is gone", async () => {
		const { app, client, viewer } = setUp();
		client.flight.mockRejectedValue(
			new ApiError("No such flight exists, or it has expired.", {
				status: 404,
			}),
		);

		await app.openLink(new URLSearchParams(`flight=${FIRST}`));

		expect(viewer.show).not.toHaveBeenCalled();
		expect(toasts("error")).toEqual([
			"No such flight exists, or it has expired.",
		]);
		expect(byId<HTMLButtonElement>("run").disabled).toBe(false);
	});

	it("ignores a flight that is not an identifier", async () => {
		const { app, client } = setUp();

		await app.openLink(new URLSearchParams("flight=../x&launch_latitude=3"));

		expect(client.flight).not.toHaveBeenCalled();
	});

	it("only fills in a link that names no launch", async () => {
		const { app, client, form } = setUp();
		await app.openLink(new URLSearchParams("launch_latitude=3"));
		expect(client.predict).not.toHaveBeenCalled();
		expect(form.read().latitude).toBe(3);
	});

	it("re-runs a saved flight from storage until the forecast changes", async () => {
		const { app, client, saved } = setUp();
		await app.predict();
		saved.save("Test", app.current as Prediction);
		const [stored] = saved.list();
		if (!stored) {
			throw new Error("Nothing was saved.");
		}
		await app.runSaved(stored);
		expect(client.predict).toHaveBeenCalledTimes(1);
		expect(information()).toContain("saved prediction");

		client.latestDatasets.mockResolvedValue([
			{
				provider: "noaa",
				dataset: "2026-05-01T12:00:00Z",
				forecast_start: "",
				forecast_end: "",
				stale: false,
			},
		]);
		client.predict.mockResolvedValue({
			...predictions(flight),
			params: { datasets: { noaa: "2026-05-01T12:00:00Z" } },
		});
		await app.runSaved(stored);
		expect(client.predict).toHaveBeenCalledTimes(2);
		expect(information()).toContain("newer forecast");
		expect(saved.list()[0]?.datasets.noaa).toBe("2026-05-01T12:00:00Z");
	});
});
