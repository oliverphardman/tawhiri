import { ApiError, type PredictionClient } from "../api/tawhiriClient.ts";
import { settingsFromLink, toPermalink } from "../prediction/permalink.ts";
import { Prediction } from "../prediction/prediction.ts";
import { hasPassed } from "../prediction/query.ts";
import type { LaunchSettings } from "../prediction/settings.ts";
import { compact, expand } from "./compactResponse.ts";
import type { FlightRepository, SavedFlight } from "./flightRepository.ts";
import { hasNewerForecast } from "./freshness.ts";

export interface Recall {
	settings: LaunchSettings;
	notice: string;
	/** Null when the flight needs predicting again. */
	prediction: Prediction | null;
}

export class SavedFlights {
	constructor(
		private readonly repository: FlightRepository,
		private readonly client: PredictionClient,
	) {}

	list(): SavedFlight[] {
		return this.repository.list();
	}

	remove(name: string): void {
		this.repository.remove(name);
	}

	save(name: string, { settings, response }: Prediction): void {
		this.repository.save({
			name,
			link: toPermalink(settings).toString(),
			datasets: response.params?.datasets ?? {},
			response: compact(response),
		});
	}

	async recall(flight: SavedFlight, now: Date): Promise<Recall> {
		const settings = settingsFromLink(flight.link);
		const cached = (notice: string): Recall => ({
			settings,
			notice,
			prediction: Prediction.fromResponse(
				expand(flight.response, flight.datasets),
				settings,
			),
		});
		let latest;
		try {
			latest = await this.client.latestDatasets();
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			return cached(
				"The forecasts could not be checked, so this is the saved prediction.",
			);
		}
		if (!hasNewerForecast(flight.datasets, latest, settings.providers)) {
			return cached(
				"This is the saved prediction: no newer forecast is out yet.",
			);
		}
		if (settings.time && hasPassed(settings.time, now)) {
			return cached(
				"A newer forecast is out, but the launch time has passed, so this is the saved prediction.",
			);
		}
		return {
			settings,
			notice: "Updated with a newer forecast.",
			prediction: null,
		};
	}
}
