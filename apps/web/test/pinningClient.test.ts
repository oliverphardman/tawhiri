import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PinningClient } from "../src/api/pinningClient.ts";
import { ApiError, type PredictionClient } from "../src/api/tawhiriClient.ts";
import type { ForecastDataset } from "../src/api/types.ts";
import { entry, NOW, predictions } from "./fixtures.ts";

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const dataset = (provider: string, version: string, stale = false) =>
	({ provider, version, stale }) as ForecastDataset;

function setUp(...datasets: ForecastDataset[]) {
	const inner = {
		flight: vi.fn<PredictionClient["flight"]>(),
		latestDatasets: vi.fn<PredictionClient["latestDatasets"]>(
			async () => datasets,
		),
		predict: vi.fn<PredictionClient["predict"]>(async () =>
			predictions(entry([[0, 0]])),
		),
	};
	const client = new PinningClient(inner);
	const sent = (call = 0) =>
		Object.fromEntries(inner.predict.mock.calls[call]?.[0] ?? []);
	return { inner, client, sent };
}

describe("PinningClient", () => {
	it("names every version and launches at the next minute", async () => {
		const { client, sent } = setUp(dataset("noaa", "1"), dataset("ecmwf", "2"));
		await client.predict(new URLSearchParams());
		expect(sent()).toEqual({
			dataset_versions: "noaa:1,ecmwf:2",
			commence_window_start_date: "2026-05-01",
			commence_window_start_time: "10:16",
		});
	});

	it("keeps to the chosen providers and time", async () => {
		const { client, sent } = setUp(dataset("noaa", "1"), dataset("ecmwf", "2"));
		await client.predict(
			new URLSearchParams({
				dataset_providers: "ecmwf",
				commence_window_start_date: "2026-05-02",
				commence_window_start_time: "09:00",
			}),
		);
		expect(sent()).toEqual({
			dataset_versions: "ecmwf:2",
			commence_window_start_date: "2026-05-02",
			commence_window_start_time: "09:00",
		});
	});

	it("leaves the choice to the API for a provider without data", async () => {
		const { client, sent } = setUp(dataset("noaa", "1"));
		await client.predict(
			new URLSearchParams({ dataset_providers: "noaa,ecmwf" }),
		);
		expect(sent()).toEqual({ dataset_providers: "noaa,ecmwf" });
	});

	it("leaves the choice to the API when the datasets cannot be listed", async () => {
		const { inner, client, sent } = setUp();
		inner.latestDatasets.mockRejectedValue(new ApiError("Down."));
		await client.predict(new URLSearchParams());
		expect(sent()).toEqual({});
	});

	it("lists the datasets again once they are old", async () => {
		const { inner, client } = setUp(dataset("noaa", "1"));
		await client.latestDatasets();
		await client.predict(new URLSearchParams());
		expect(inner.latestDatasets).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(5 * 60_000);
		await client.predict(new URLSearchParams());
		expect(inner.latestDatasets).toHaveBeenCalledTimes(2);
	});

	it("tries the new version when one has gone", async () => {
		const { inner, client, sent } = setUp(dataset("noaa", "1"));
		await client.latestDatasets();
		inner.latestDatasets.mockResolvedValue([dataset("noaa", "2")]);
		inner.predict.mockRejectedValueOnce(new ApiError("Gone.", { status: 404 }));
		await client.predict(new URLSearchParams());
		expect(sent(1).dataset_versions).toBe("noaa:2");
	});

	it("passes other failures on", async () => {
		const { inner, client } = setUp(dataset("noaa", "1"));
		inner.predict.mockRejectedValue(new ApiError("Busy.", { status: 503 }));
		await expect(client.predict(new URLSearchParams())).rejects.toThrow(
			"Busy.",
		);
		expect(inner.predict).toHaveBeenCalledTimes(1);
	});

	it("warns of a forecast that is out of date", async () => {
		const { client } = setUp(dataset("noaa", "1", true));
		const { output } = await client.predict(new URLSearchParams());
		expect(output.predictions[0]?.warnings).toEqual([
			"The latest NOAA GFS forecast is out of date.",
		]);
	});
});
