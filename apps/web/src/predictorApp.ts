import { ApiError, type TawhiriClient } from "./api/tawhiriClient.ts";
import type { SavedFlight } from "./flights/flightRepository.ts";
import type { SavedFlights } from "./flights/savedFlights.ts";
import type { PredictionMap } from "./map/predictionMap.ts";
import type { FlightViewer } from "./player/flightViewer.ts";
import { distanceKm, type Position } from "./prediction/geography.ts";
import { fromPermalink, toPermalink } from "./prediction/permalink.ts";
import { Prediction } from "./prediction/prediction.ts";
import { hasPassed, predictionQuery } from "./prediction/query.ts";
import {
	DEFAULT_SETTINGS,
	InvalidSettings,
	type LaunchSettings,
} from "./prediction/settings.ts";
import { StorageFull } from "./storage/storedList.ts";
import { formatPosition } from "./ui/format.ts";
import type { LaunchForm } from "./ui/launchForm.ts";
import type { ResultsPanel } from "./ui/resultsPanel.ts";

export interface Browser {
	history: History;
	location: Location;
	clipboard: Pick<Clipboard, "writeText">;
}

export class PredictorApp {
	private prediction: Prediction | null = null;
	private latestRequest = 0;

	constructor(
		private readonly client: TawhiriClient,
		private readonly form: LaunchForm,
		private readonly results: ResultsPanel,
		private readonly viewer: FlightViewer,
		private readonly map: PredictionMap,
		private readonly saved: SavedFlights,
		private readonly browser: Browser,
	) {}

	get current(): Prediction | null {
		return this.prediction;
	}

	start(): void {
		this.form.onSubmit(() => void this.predict());
		this.form.onPositionChange(() => this.showLaunchSite());
		this.viewer.onSelect((flight) => this.results.showFlight(flight));
		this.showLaunchSite();
		void this.loadDatasets();
	}

	async openLink(link: URLSearchParams): Promise<void> {
		const settings = fromPermalink(link);
		if (!link.has("launch_datetime")) {
			this.form.apply(settings);
			this.showLaunchSite();
			return;
		}
		const passed = settings.time && hasPassed(settings.time, new Date());
		this.form.apply({
			...DEFAULT_SETTINGS,
			latitude: this.form.read().latitude,
			longitude: this.form.read().longitude,
			...settings,
			...(passed && { time: null }),
		});
		this.showLaunchSite();
		await this.predict();
		if (passed) {
			this.results.showNotice(
				"The linked launch time has passed, so this launches now.",
			);
		}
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
		const flight = this.viewer.selected;
		if (flight) {
			parts.push(
				`${distanceKm(flight.start, cursor).toFixed(1)} km from launch`,
				`${distanceKm(flight.end, cursor).toFixed(1)} km from landing`,
			);
		}
		return parts.join(" · ");
	}

	async predict(settings = this.form.read()): Promise<Prediction | null> {
		const request = this.beginRequest();
		try {
			const query = predictionQuery(settings, new Date());
			this.writeLink(settings);
			this.form.setBusy(true);
			const response = await this.client.predict(query);
			if (request !== this.latestRequest) {
				return null;
			}
			const prediction = Prediction.fromResponse(response, settings);
			return this.show(prediction) ? prediction : null;
		} catch (error) {
			if (!(error instanceof ApiError || error instanceof InvalidSettings)) {
				this.results.showError("Something went wrong showing the prediction.");
				throw error;
			}
			if (request === this.latestRequest) {
				this.results.showError(error.message);
			}
			return null;
		} finally {
			if (request === this.latestRequest) {
				this.form.setBusy(false);
			}
		}
	}

	async runSaved(flight: SavedFlight): Promise<void> {
		const request = this.beginRequest();
		const recall = await this.saved.recall(flight, new Date());
		if (request !== this.latestRequest) {
			return;
		}
		this.form.setBusy(false);
		this.form.apply(recall.settings);
		this.showLaunchSite();
		if (recall.prediction) {
			this.writeLink(recall.settings);
			if (this.show(recall.prediction)) {
				this.results.showNotice(recall.notice);
			}
			return;
		}
		const prediction = await this.predict(recall.settings);
		if (prediction) {
			this.results.showNotice(recall.notice);
			this.remember(flight.name, prediction);
		}
	}

	async share(): Promise<void> {
		const settings = this.prediction?.pinnedSettings ?? this.form.read();
		const { origin, pathname } = this.browser.location;
		const url = `${origin}${pathname}?${toPermalink(settings)}`;
		try {
			await this.browser.clipboard.writeText(url);
			this.results.showNotice("Link copied to the clipboard.");
		} catch {
			this.results.showNotice(`Copy this link: ${url}`);
		}
	}

	private beginRequest(): number {
		this.prediction = null;
		this.viewer.clear();
		this.results.clear();
		return ++this.latestRequest;
	}

	private show(prediction: Prediction): boolean {
		if (prediction.flights.length === 0) {
			this.results.showError(prediction.failure);
			return false;
		}
		this.prediction = prediction;
		this.results.show(prediction);
		this.viewer.show(prediction);
		this.writeLink(prediction.pinnedSettings);
		return true;
	}

	private remember(name: string, prediction: Prediction): void {
		try {
			this.saved.save(name, prediction);
		} catch (error) {
			if (!(error instanceof StorageFull)) {
				throw error;
			}
			this.results.showError(error.message);
		}
	}

	private writeLink(settings: LaunchSettings): void {
		this.browser.history.replaceState(null, "", `?${toPermalink(settings)}`);
	}

	private async loadDatasets(): Promise<void> {
		try {
			const datasets = await this.client.latestDatasets();
			this.form.providers.setDatasets(datasets);
			this.results.showDatasets(datasets);
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			this.results.showError(error.message);
		}
	}
}
