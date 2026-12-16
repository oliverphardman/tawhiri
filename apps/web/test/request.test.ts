import { describe, expect, it, vi } from "vitest";
import { ApiError, type TawhiriClient } from "../src/api/tawhiriClient.ts";
import { toPermalink, settingsFromLink } from "../src/prediction/permalink.ts";
import {
	fetchPredictions,
	providerQueries,
} from "../src/prediction/request.ts";
import { entry, NOW, predictions, settings } from "./fixtures.ts";

const response = predictions(entry([[0, 0]]));

const client = (predict: TawhiriClient["predict"]) =>
	({ predict }) as TawhiriClient;

const individual = settings({
	providers: ["noaa", "ecmwf"],
	individual: true,
});

describe("providerQueries", () => {
	it("sends one query to average the providers", () => {
		const [only, ...others] = providerQueries(settings(), NOW);
		expect(only?.provider).toBeNull();
		expect(only?.query.has("dataset_providers")).toBe(false);
		expect(others).toHaveLength(0);
	});

	it("sends one query for each provider predicted apart", () => {
		expect(
			providerQueries(individual, NOW).map(({ query }) =>
				query.get("dataset_providers"),
			),
		).toEqual(["noaa", "ecmwf"]);
	});

	it("keeps the choice in a link", () => {
		const link = toPermalink(individual).toString();
		expect(settingsFromLink(link)).toMatchObject({ individual: true });
	});
});

describe("fetchPredictions", () => {
	it("marks each prediction with its provider", async () => {
		const fetched = await fetchPredictions(
			client(async () => response),
			providerQueries(individual, NOW),
		);
		expect(
			fetched.response.output.predictions.map(({ provider }) => provider),
		).toEqual(["noaa", "ecmwf"]);
		expect(fetched.response.output.attributions).toEqual(["Data from NOAA."]);
		expect(fetched.failures).toEqual([]);
	});

	it("shows the providers that answer, and says why others did not", async () => {
		const predict = vi
			.fn<TawhiriClient["predict"]>()
			.mockResolvedValueOnce(response)
			.mockRejectedValueOnce(new ApiError("No data."));
		const fetched = await fetchPredictions(
			client(predict),
			providerQueries(individual, NOW),
		);
		expect(fetched.response.output.predictions).toHaveLength(1);
		expect(fetched.failures).toEqual(["ECMWF: No data."]);
	});

	it("fails when no provider answers", async () => {
		const predict = async () => {
			throw new ApiError("No data.");
		};
		await expect(
			fetchPredictions(client(predict), providerQueries(individual, NOW)),
		).rejects.toThrow("NOAA GFS: No data. ECMWF: No data.");
	});

	it("passes on an unexpected error", async () => {
		const predict = async () => {
			throw new TypeError("Broken.");
		};
		await expect(
			fetchPredictions(client(predict), providerQueries(individual, NOW)),
		).rejects.toThrow(TypeError);
	});
});
