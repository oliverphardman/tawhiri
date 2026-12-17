import { ApiError, type PredictionClient } from "./api/tawhiriClient.ts";
import type { SavedFlight } from "./flights/flightRepository.ts";
import type { SavedFlights } from "./flights/savedFlights.ts";
import type { PredictionMap } from "./map/predictionMap.ts";
import type { FlightViewer } from "./player/flightViewer.ts";
import type { Position } from "./prediction/geography.ts";
import { fromPermalink, toPermalink } from "./prediction/permalink.ts";
import { Prefetcher } from "./prediction/prefetcher.ts";
import { Prediction } from "./prediction/prediction.ts";
import { hasPassed } from "./prediction/query.ts";
import { providerQueries } from "./prediction/request.ts";
import {
	DEFAULT_SETTINGS,
	InvalidSettings,
	type LaunchSettings,
} from "./prediction/settings.ts";
import { StorageFull } from "./storage/storedList.ts";
import type { LaunchForm } from "./ui/launchForm.ts";
import type { ResultsPanel } from "./ui/resultsPanel.ts";
import type { Toaster } from "./ui/toaster.ts";

export interface Browser {
	history: History;
	location: Location;
	clipboard: Pick<Clipboard, "writeText">;
}

export class PredictorApp {
	private prediction: Prediction | null = null;
	private latestRequest = 0;
	private readonly prefetcher: Prefetcher;

	constructor(
		private readonly client: PredictionClient,
		private readonly form: LaunchForm,
		private readonly results: ResultsPanel,
		private readonly toaster: Toaster,
		private readonly viewer: FlightViewer,
		private readonly map: PredictionMap,
		private readonly saved: SavedFlights,
		private readonly browser: Browser,
	) {
		this.prefetcher = new Prefetcher(client, () => form.read());
	}

	get current(): Prediction | null {
		return this.prediction;
	}

	start(): void {
		this.form.onSubmit(() => void this.predict());
		this.form.onPositionChange(() => this.showLaunchSite());
		this.map.onClick((position) => this.dropLaunchSite(position));
		this.showLaunchSite();
		this.prefetcher.rebase();
		this.form.onEdit(() => this.prefetcher.edited());
		void this.loadDatasets();
	}

	async openLink(link: URLSearchParams): Promise<void> {
		const settings = fromPermalink(link);
		if (!link.has("launch_datetime")) {
			this.form.apply(settings);
			this.showLaunchSite();
			this.prefetcher.rebase();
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
			this.toaster.inform(
				"The linked launch time has passed, so this launches now.",
			);
		}
	}

	showLaunchSite(): void {
		this.map.showLaunch(this.form.read());
	}

	private dropLaunchSite({ latitude, longitude }: Position): void {
		if (this.prediction) {
			return;
		}
		this.form.moveTo(Number(latitude.toFixed(4)), Number(longitude.toFixed(4)));
		this.map.setLaunch(this.form.read());
	}

	async predict(settings = this.form.read()): Promise<Prediction | null> {
		const request = this.beginRequest();
		try {
			const queries = providerQueries(settings, new Date());
			this.prefetcher.ran(settings);
			this.writeLink(settings);
			this.form.setBusy(true);
			const { response, failures } = await this.prefetcher.load(
				settings,
				queries,
			);
			if (request !== this.latestRequest) {
				return null;
			}
			const prediction = Prediction.fromResponse(response, settings);
			return this.show(prediction, failures) ? prediction : null;
		} catch (error) {
			if (!(error instanceof ApiError || error instanceof InvalidSettings)) {
				this.viewer.clear();
				this.results.showError("Something went wrong showing the prediction.");
				throw error;
			}
			if (request === this.latestRequest) {
				this.viewer.clear();
				this.results.showError(error.message);
			}
			return null;
		} finally {
			if (request === this.latestRequest) {
				this.form.setBusy(false);
				this.viewer.setBusy(false);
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
		this.viewer.setBusy(false);
		this.form.apply(recall.settings);
		this.showLaunchSite();
		if (recall.prediction) {
			this.prefetcher.ran(recall.settings);
			this.writeLink(recall.settings);
			if (this.show(recall.prediction)) {
				this.toaster.inform(recall.notice);
			}
			return;
		}
		const prediction = await this.predict(recall.settings);
		if (prediction) {
			this.toaster.inform(recall.notice);
			this.remember(flight.name, prediction);
		}
	}

	async share(): Promise<void> {
		const settings = this.prediction?.pinnedSettings ?? this.form.read();
		const { origin, pathname } = this.browser.location;
		const url = `${origin}${pathname}?${toPermalink(settings)}`;
		try {
			await this.browser.clipboard.writeText(url);
			this.toaster.inform("Link copied to the clipboard.");
		} catch {
			this.toaster.warn(`Copy this link: ${url}`, { dismissable: true });
		}
	}

	private beginRequest(): number {
		this.prediction = null;
		this.viewer.setBusy(true);
		this.results.clear();
		this.toaster.clear();
		return ++this.latestRequest;
	}

	private show(
		prediction: Prediction,
		failures: readonly string[] = [],
	): boolean {
		if (prediction.flights.length === 0) {
			this.viewer.clear();
			this.results.showError(prediction.failure);
			return false;
		}
		this.prediction = prediction;
		this.results.show(prediction);
		for (const warning of prediction.warnings(failures)) {
			this.toaster.warn(warning, { dismissable: false });
		}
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
