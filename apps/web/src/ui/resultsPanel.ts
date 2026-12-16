import type { ForecastDataset } from "../api/types.ts";
import type { Prediction } from "../prediction/prediction.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { byId, create } from "./dom.ts";
import { ExportDialog } from "./exportDialog.ts";
import { providerLabel } from "./providerPicker.ts";

export class ResultsPanel {
	private readonly error = byId("error");
	private readonly notice = byId("notice");
	private readonly warnings = byId<HTMLDetailsElement>("warnings");
	private readonly warningCount = byId("warning-count");
	private readonly warningList = byId("warning-list");
	private readonly exporter = new ExportDialog();
	private datasets: readonly ForecastDataset[] = [];

	constructor(private readonly zone: TimeZone) {}

	showError(message: string): void {
		this.error.textContent = message;
		this.error.hidden = false;
	}

	showNotice(message: string): void {
		this.notice.textContent = message;
		this.notice.hidden = false;
	}

	clear(): void {
		this.error.hidden = true;
		this.notice.hidden = true;
		this.showWarnings([]);
		this.exporter.offer(null);
	}

	show(prediction: Prediction): void {
		const { flights, requested } = prediction;
		const warnings = new Set(flights.flatMap((flight) => flight.warnings));
		if (flights.length < requested) {
			warnings.add(
				`${requested - flights.length} of ${requested} launch times could not be predicted.`,
			);
		}
		this.showWarnings([...warnings]);
		this.exporter.offer(prediction);
	}

	private showWarnings(warnings: readonly string[]): void {
		const { length } = warnings;
		this.warnings.open = false;
		this.warnings.hidden = length === 0;
		this.warningCount.textContent = `${length} ${length === 1 ? "warning" : "warnings"}`;
		this.warningList.replaceChildren(
			...warnings.map((warning) => create("li", { textContent: warning })),
		);
	}

	showDatasets(datasets: readonly ForecastDataset[] = this.datasets): void {
		this.datasets = datasets;
		const time = (text: string) => this.zone.format(new Date(text));
		byId("datasets").replaceChildren(
			...datasets.map((dataset) =>
				create("li", {
					textContent:
						`${providerLabel(dataset.provider)}: run of ${time(dataset.dataset)}, ` +
						`to ${time(dataset.forecast_end)}` +
						(dataset.stale ? " (out of date)" : ""),
				}),
			),
		);
	}
}
