import { beforeEach, describe, expect, it, vi } from "vitest";
import page from "../index.html?raw";
import { ApiError, type TawhiriClient } from "../src/api/tawhiriClient.ts";
import type { PredictionMap } from "../src/map/predictionMap.ts";
import { PredictorApp } from "../src/predictorApp.ts";
import { byId } from "../src/ui/dom.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { ResultsPanel } from "../src/ui/resultsPanel.ts";
import { entry } from "./fixtures.ts";

const predictions = (...entries: unknown[]) => ({
	output: { predictions: entries, attributions: ["Data from NOAA."] },
});

function setUp() {
	const client = {
		predict: vi.fn(),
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
		clear: vi.fn(),
		showFlight: vi.fn(),
		showSeries: vi.fn(),
		pickPosition: vi.fn(async () => ({ latitude: 1.23456, longitude: 2 })),
	};
	const form = new LaunchForm();
	form.setPosition(52, 0, null);
	const app = new PredictorApp(
		client as unknown as TawhiriClient,
		form,
		new ResultsPanel(),
		map as unknown as PredictionMap,
		window.history,
	);
	return { app, client, map, form };
}

const flight = entry(
	[
		[0, 0],
		[1, 30_000],
		[2, 0],
	],
	1,
);

describe("PredictorApp", () => {
	beforeEach(() => {
		document.documentElement.innerHTML = page;
		URL.createObjectURL = vi.fn(() => "blob:file");
		URL.revokeObjectURL = vi.fn();
	});

	it("lists the available forecasts", async () => {
		const { app } = setUp();
		app.start();
		await vi.waitFor(() =>
			expect(byId("datasets").textContent).toContain("out of date"),
		);
		expect(byId("provider").textContent).toContain("NOAA GFS");
	});

	it("shows a flight with its downloads and credits", async () => {
		const { app, client, map } = setUp();
		client.predict.mockResolvedValue(predictions(flight));
		await app.predict();
		expect(map.showFlight).toHaveBeenCalled();
		expect(byId("summary").textContent).toContain("2 h 00 min");
		expect(byId("downloads").querySelectorAll("a")).toHaveLength(2);
		expect(byId("attributions").textContent).toBe("Data from NOAA.");
		expect(window.location.search).toContain("launch_datetime=now");
		expect(app.describeCursor({ latitude: 52, longitude: 0 })).toContain(
			"0.0 km from launch",
		);
	});

	it("shows a series", async () => {
		const { app, client, map } = setUp();
		const failed = { commence_datetime: "", warnings: [] };
		client.predict.mockResolvedValue(predictions(flight, failed));
		await app.predict();
		expect(map.showSeries).toHaveBeenCalled();
		expect(byId("summary").textContent).toContain("1 of 2 flights");
	});

	it("explains why nothing was predicted", async () => {
		const { app, client } = setUp();
		client.predict.mockResolvedValue(
			predictions({ error: { title: "", detail: "Outside the forecast." } }),
		);
		await app.predict();
		expect(byId("error").textContent).toBe("Outside the forecast.");
	});

	it("reports an API failure and allows another run", async () => {
		const { app, client } = setUp();
		client.predict.mockRejectedValue(new ApiError("Unavailable."));
		await app.predict();
		expect(byId("error").textContent).toBe("Unavailable.");
		expect(byId<HTMLButtonElement>("run").disabled).toBe(false);
	});

	it("rejects bad input without calling the API", async () => {
		const { app, client } = setUp();
		byId<HTMLInputElement>("ascent-rate").value = "";
		await app.predict();
		expect(client.predict).not.toHaveBeenCalled();
		expect(byId("error").hidden).toBe(false);
	});

	it("shows only the newest request's answer", async () => {
		const { app, client } = setUp();
		let answer: (value: unknown) => void = () => {};
		client.predict
			.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
			.mockRejectedValueOnce(new ApiError("Newer."));
		const older = app.predict();
		await app.predict();
		answer(predictions(flight));
		await older;
		expect(byId("error").textContent).toBe("Newer.");
		expect(byId("summary").textContent).toBe("");
	});

	it("uses a position picked on the map", async () => {
		const { app, map, form } = setUp();
		await app.pickLaunchSite();
		expect(form.read().latitude).toBe(1.2346);
		expect(map.setLaunch).toHaveBeenCalled();
	});
});
