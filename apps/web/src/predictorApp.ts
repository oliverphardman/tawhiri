import { ApiError, type TawhiriClient } from "./api/tawhiriClient.ts";
import type { PredictionResponse } from "./api/types.ts";
import type { PredictionMap } from "./map/predictionMap.ts";
import { Flight } from "./prediction/flight.ts";
import { distanceKm, type Position } from "./prediction/geography.ts";
import { toPermalink } from "./prediction/permalink.ts";
import { predictionQuery } from "./prediction/query.ts";
import { InvalidSettings, type LaunchSettings } from "./prediction/settings.ts";
import { formatPosition } from "./ui/format.ts";
import type { LaunchForm } from "./ui/launchForm.ts";
import type { ResultsPanel } from "./ui/resultsPanel.ts";

export class PredictorApp {
	private shown: Flight | null = null;
	private latestRequest = 0;

	constructor(
		private readonly client: TawhiriClient,
		private readonly form: LaunchForm,
		private readonly results: ResultsPanel,
		private readonly map: PredictionMap,
		private readonly history: History,
	) {}

	start(): void {
		this.form.onSubmit(() => void this.predict());
		this.form.onPositionChange(() => this.showLaunchSite());
		this.showLaunchSite();
		void this.loadDatasets();
	}

	showLaunchSite(): void {
		this.map.setLaunch(this.form.read());
	}

	async pickLaunchSite(): Promise<void> {
		const { latitude, longitude } = await this.map.pickPosition();
		this.form.setPosition(
			Number(latitude.toFixed(4)),
			Number(longitude.toFixed(4)),
			null,
		);
		this.showLaunchSite();
	}

	describeCursor(cursor: Position): string {
		const parts = [formatPosition(cursor)];
		if (this.shown) {
			parts.push(
				`${distanceKm(this.shown.start, cursor).toFixed(1)} km from launch`,
				`${distanceKm(this.shown.end, cursor).toFixed(1)} km from landing`,
			);
		}
		return parts.join(" · ");
	}

	async predict(): Promise<void> {
		const request = ++this.latestRequest;
		const settings = this.form.read();
		this.shown = null;
		this.map.clear();
		this.results.clear();
		try {
			const query = predictionQuery(settings, new Date());
			this.history.replaceState(null, "", `?${toPermalink(settings)}`);
			this.form.setBusy(true);
			const response = await this.client.predict(query);
			if (request === this.latestRequest) {
				this.show(response, settings);
			}
		} catch (error) {
			if (!(error instanceof ApiError || error instanceof InvalidSettings)) {
				this.results.showError("Something went wrong showing the prediction.");
				throw error;
			}
			if (request === this.latestRequest) {
				this.results.showError(error.message);
			}
		} finally {
			if (request === this.latestRequest) {
				this.form.setBusy(false);
			}
		}
	}

	private show(response: PredictionResponse, settings: LaunchSettings): void {
		const { predictions, attributions } = response.output;
		const flights = predictions
			.map((entry) =>
				Flight.fromEntry(entry, settings.profile, settings.targetAltitude),
			)
			.filter((flight) => flight !== null);
		const [first] = flights;
		if (!first) {
			const detail = predictions[0]?.error?.detail;
			this.results.showError(detail ?? "No flight could be predicted.");
			return;
		}
		this.results.show(flights, predictions.length, attributions);
		if (predictions.length === 1) {
			this.shown = first;
			this.map.showFlight(first);
		} else {
			this.map.showSeries(flights);
		}
	}

	private async loadDatasets(): Promise<void> {
		try {
			const datasets = await this.client.latestDatasets();
			this.form.setDatasets(datasets);
			this.results.showDatasets(datasets);
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			this.results.showError(error.message);
		}
	}
}
