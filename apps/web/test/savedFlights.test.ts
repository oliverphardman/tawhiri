import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type TawhiriClient } from "../src/api/tawhiriClient.ts";
import type { ForecastDataset } from "../src/api/types.ts";
import { compact, expand } from "../src/flights/compactResponse.ts";
import { FlightRepository } from "../src/flights/flightRepository.ts";
import { hasNewerForecast } from "../src/flights/freshness.ts";
import { SavedFlights } from "../src/flights/savedFlights.ts";
import { Prediction } from "../src/prediction/prediction.ts";
import { entry, failed, NOW, predictions, settings } from "./fixtures.ts";

const dataset = (provider: string, run: string): ForecastDataset => ({
	provider,
	dataset: run,
	forecast_start: run,
	forecast_end: run,
	version: "1",
	stale: false,
});
const used = { noaa: "2026-05-01T06:00:00Z" };
const same = dataset("noaa", "2026-05-01T06:00:00+00:00");
const newer = dataset("noaa", "2026-05-01T12:00:00Z");
const response = predictions(
	entry(
		[
			[0, 0],
			[1, 30_000],
		],
		1,
	),
	failed,
);

function setUp(latest: () => Promise<ForecastDataset[]>) {
	const client = { latestDatasets: vi.fn(latest) };
	const saved = new SavedFlights(
		new FlightRepository(window.localStorage),
		client as unknown as TawhiriClient,
	);
	return saved;
}

async function recall(
	latest: () => Promise<ForecastDataset[]>,
	overrides = {},
) {
	const saved = setUp(latest);
	saved.save("Test", Prediction.fromResponse(response, settings(overrides)));
	const [flight] = saved.list();
	if (!flight) {
		throw new Error("Nothing was saved.");
	}
	return saved.recall(flight, NOW);
}

beforeEach(() => window.localStorage.clear());

describe("forecast freshness", () => {
	it.each([
		[[same], [], false],
		[[newer], [], true],
		[[newer], ["ecmwf"], false],
		[[same, dataset("ecmwf", used.noaa)], [], true],
		[[same, dataset("ecmwf", used.noaa)], ["noaa"], false],
	])("compares %o for %o", (latest, providers, expected) => {
		expect(hasNewerForecast(used, latest, providers)).toBe(expected);
	});
});

it("stores a response compactly without losing it", () => {
	const restored = expand(compact(response), used);
	expect(restored.output.predictions[0]?.trajectory?.points[1]).toEqual({
		datetime: "2026-05-01T11:15:30.000Z",
		latitude: 52,
		longitude: 1,
		altitude: 30_000,
	});
	expect(restored.output.predictions[1]?.error).toEqual(failed.error);
});

describe("SavedFlights", () => {
	it("uses the stored prediction while the forecast is unchanged", async () => {
		const result = await recall(async () => [same]);
		expect(result.prediction?.flights).toHaveLength(1);
		expect(result.prediction?.requested).toBe(2);
		expect(result.notice).toContain("no newer forecast");
	});

	it("asks for a new prediction when the forecast is newer", async () => {
		const result = await recall(async () => [newer]);
		expect(result.prediction).toBeNull();
		expect(result.settings).toMatchObject({ latitude: 52.2, time: null });
	});

	it("keeps the stored prediction once the launch has passed", async () => {
		const result = await recall(async () => [newer], {
			time: new Date("2026-04-01T00:00:00Z"),
		});
		expect(result.prediction).not.toBeNull();
		expect(result.notice).toContain("launch time has passed");
	});

	it("keeps the stored prediction when forecasts cannot be checked", async () => {
		const result = await recall(async () => {
			throw new ApiError("Offline.");
		});
		expect(result.prediction).not.toBeNull();
		expect(result.notice).toContain("could not be checked");
	});

	it("replaces a flight of the same name, and removes it", () => {
		const saved = setUp(async () => []);
		const prediction = Prediction.fromResponse(response, settings());
		saved.save("A", prediction);
		saved.save("A", prediction);
		expect(saved.list()).toHaveLength(1);
		saved.remove("A");
		expect(saved.list()).toEqual([]);
	});

	it("ignores stored entries that are not flights", () => {
		window.localStorage.setItem("tawhiri.flights", '[{"name":"x"},null]');
		expect(setUp(async () => []).list()).toEqual([]);
	});
});
