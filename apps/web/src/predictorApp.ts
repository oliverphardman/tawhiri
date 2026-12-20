import { ApiError, type PredictionClient } from "./api/tawhiriClient.ts";
import type { SavedFlight } from "./flights/flightRepository.ts";
import type { SavedFlights } from "./flights/savedFlights.ts";
import type { PredictionMap } from "./map/predictionMap.ts";
import type { FlightViewer } from "./player/flightViewer.ts";
import type { Position } from "./prediction/geography.ts";
import {
	predictionOfFlight,
	settingsOfFlight,
} from "./flights/flightPrediction.ts";
import { hasNewerForecast } from "./flights/freshness.ts";
import { isIdentifier } from "./flights/identifier.ts";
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
	private active = false;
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
		this.form.onSubmit(() => void this.submit());
		this.form.onPositionChange(() => this.showLaunchSite());
		this.showLaunchSite();
		this.prefetcher.rebase();
		this.form.onEdit(() => this.prefetcher.edited());
		void this.loadDatasets();
		this.viewer.onShow((set) => {
			this.active = set === this.prediction;
		});
		this.viewer.onClear(() => {
			this.active = false;
		});
		this.viewer.onSelect((index) => this.selected(index));
	}

	async openLink(link: URLSearchParams): Promise<void> {
		const settings = fromPermalink(link);
		const flightId = link.get("flight");
		if (!link.has("launch_datetime")) {
			if (isIdentifier(flightId)) {
				await this.openFlight(flightId);
				return;
			}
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
		const prediction = await this.predict();
		const index =
			prediction?.flights.findIndex((flight) => flight.id === flightId) ?? -1;
		if (index > 0) {
			this.viewer.select(index);
		}
		if (passed) {
			this.toaster.inform(
				"The linked launch time has passed, so this launches now.",
				"link-passed",
			);
		}
	}

	/** Shows a single flight that was predicted earlier, by its identifier. */
	async openFlight(id: string): Promise<void> {
		const request = this.beginRequest();
		try {
			const flight = await this.client.flight(id);
			if (request !== this.latestRequest) {
				return;
			}
			const settings = settingsOfFlight(flight);
			this.form.apply(settings);
			this.showLaunchSite();
			this.show(predictionOfFlight(flight, settings));
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			if (request === this.latestRequest) {
				this.viewer.clear();
				this.toaster.fail(error.message);
			}
		} finally {
			if (request === this.latestRequest) {
				this.form.setBusy(false);
				this.viewer.setBusy(false);
			}
		}
	}

	showLaunchSite(): void {
		this.map.showLaunch(this.form.read());
	}

	moveLaunchSite({ latitude, longitude }: Position): void {
		this.form.moveTo(Number(latitude.toFixed(4)), Number(longitude.toFixed(4)));
		this.map.setLaunch(this.form.read());
	}

	/** Whether running the form now would only show the prediction already shown. */
	async isRedundant(): Promise<boolean> {
		try {
			return await this.isShown(this.form.read());
		} catch (error) {
			if (error instanceof InvalidSettings) {
				return false;
			}
			throw error;
		}
	}

	/** Runs the form, unless that would only show the prediction already shown. */
	private async submit(): Promise<void> {
		if (!(await this.isShown(this.form.read()))) {
			await this.predict();
		}
	}

	/** Whether the settings and the newest forecasts are those of the prediction shown. */
	private async isShown(settings: LaunchSettings): Promise<boolean> {
		const shown = this.prediction;
		if (
			!this.active ||
			!shown ||
			JSON.stringify(shown.settings) !== JSON.stringify(settings)
		) {
			return false;
		}
		try {
			const latest = await this.client.latestDatasets();
			return (
				this.prediction === shown &&
				!hasNewerForecast(
					shown.response.params?.datasets ?? {},
					latest,
					settings.providers,
				)
			);
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			return false;
		}
	}

	async predict(settings = this.form.read()): Promise<Prediction | null> {
		const request = this.beginRequest();
		this.form.markInvalid([]);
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
				this.toaster.fail("Something went wrong showing the prediction.");
				throw error;
			}
			if (request === this.latestRequest) {
				this.viewer.clear();
				this.toaster.fail(error.message);
				if (error instanceof InvalidSettings) {
					this.form.markInvalid(error.fields);
				}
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
				this.toaster.inform(recall.notice, "recalled-flight");
			}
			return;
		}
		const prediction = await this.predict(recall.settings);
		if (prediction) {
			this.toaster.inform(recall.notice, "recalled-flight");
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
			this.toaster.fail(prediction.failure);
			return false;
		}
		this.prediction = prediction;
		for (const warning of prediction.warnings(failures)) {
			this.toaster.warn(warning, { dismissable: true });
		}
		this.viewer.show(prediction);
		return true;
	}

	private selected(index: number): void {
		const prediction = this.prediction;
		if (!this.active || !prediction) {
			return;
		}
		this.results.show(prediction.only(index));
		this.writeLink(prediction.pinnedSettings, prediction.flights[index]?.id);
	}

	private remember(name: string, prediction: Prediction): void {
		try {
			this.saved.save(name, prediction);
		} catch (error) {
			if (!(error instanceof StorageFull)) {
				throw error;
			}
			this.toaster.fail(error.message);
		}
	}

	private writeLink(settings: LaunchSettings, flightId?: string | null): void {
		const link = toPermalink(settings);
		if (flightId) {
			link.set("flight", flightId);
		}
		this.browser.history.replaceState(null, "", `?${link}`);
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
			this.toaster.fail(error.message);
		}
	}
}
