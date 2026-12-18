import { providerLabel } from "../prediction/providers.ts";
import { nextMinute, utcDate, utcTime } from "../prediction/query.ts";
import { ApiError, type PredictionClient } from "./tawhiriClient.ts";
import type {
	ForecastDataset,
	PredictionResponse,
	SetFlight,
} from "./types.ts";

/** Long enough to spare requests, short enough for an open page to see new data. */
const MAX_AGE_MILLISECONDS = 5 * 60_000;

/**
 * Asks for predictions from named dataset versions at a set time, which the API's
 * cache can keep for good.
 */
export class PinningClient implements PredictionClient {
	private loaded: { at: number; datasets: Promise<ForecastDataset[]> } | null =
		null;

	constructor(private readonly client: PredictionClient) {}

	latestDatasets(): Promise<ForecastDataset[]> {
		const loaded = {
			at: Date.now(),
			datasets: this.client.latestDatasets(),
		};
		this.loaded = loaded;
		loaded.datasets.catch(() => {
			if (this.loaded === loaded) {
				this.loaded = null;
			}
		});
		return loaded.datasets;
	}

	flight(id: string): Promise<SetFlight> {
		return this.client.flight(id);
	}

	async predict(query: URLSearchParams): Promise<PredictionResponse> {
		const datasets = await this.datasets();
		try {
			return await this.predictFrom(query, datasets);
		} catch (error) {
			if (!(error instanceof ApiError && error.status === 404)) {
				throw error;
			}
			// Newer data has replaced a version that was asked for.
			return this.predictFrom(query, await this.latestDatasets());
		}
	}

	private async predictFrom(
		query: URLSearchParams,
		datasets: readonly ForecastDataset[],
	): Promise<PredictionResponse> {
		const names =
			query.get("dataset_providers")?.split(",") ??
			datasets.map((dataset) => dataset.provider);
		const chosen = names.flatMap(
			(name) => datasets.find((dataset) => dataset.provider === name) ?? [],
		);
		if (chosen.length === 0 || chosen.length < names.length) {
			return this.client.predict(query);
		}
		const response = await this.client.predict(pin(query, chosen, new Date()));
		return warnOfAge(response, chosen);
	}

	/** Empty if they cannot be listed, which leaves the choice to the API. */
	private async datasets(): Promise<ForecastDataset[]> {
		const loaded = this.loaded;
		try {
			return await (loaded && Date.now() - loaded.at < MAX_AGE_MILLISECONDS
				? loaded.datasets
				: this.latestDatasets());
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			return [];
		}
	}
}

function pin(
	query: URLSearchParams,
	datasets: readonly ForecastDataset[],
	now: Date,
): URLSearchParams {
	const pinned = new URLSearchParams(query);
	pinned.delete("dataset_providers");
	pinned.set(
		"dataset_versions",
		datasets.map(({ provider, version }) => `${provider}:${version}`).join(","),
	);
	if (!pinned.has("commence_window_start_date")) {
		const launch = nextMinute(now);
		pinned.set("commence_window_start_date", utcDate(launch));
		pinned.set("commence_window_start_time", utcTime(launch));
	}
	return pinned;
}

/** The API leaves this out of pinned predictions, which never change. */
function warnOfAge(
	response: PredictionResponse,
	datasets: readonly ForecastDataset[],
): PredictionResponse {
	const warnings = datasets
		.filter((dataset) => dataset.stale)
		.map(
			({ provider }) =>
				`The latest ${providerLabel(provider)} forecast is out of date.`,
		);
	if (warnings.length === 0) {
		return response;
	}
	const predictions = response.output.predictions.map((entry) => ({
		...entry,
		warnings: [...entry.warnings, ...warnings],
	}));
	return { ...response, output: { ...response.output, predictions } };
}
