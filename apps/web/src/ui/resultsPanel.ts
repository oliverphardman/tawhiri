import type { ForecastDataset } from "../api/types.ts";
import type { Prediction } from "../prediction/prediction.ts";
import { providerLabel } from "../prediction/providers.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { byId, create } from "./dom.ts";
import { ExportDialog } from "./exportDialog.ts";

export class ResultsPanel {
	private readonly error = byId("error");
	private readonly exporter = new ExportDialog();
	private datasets: readonly ForecastDataset[] = [];

	constructor(private readonly zone: TimeZone) {}

	showError(message: string): void {
		this.error.textContent = message;
		this.error.hidden = false;
	}

	clear(): void {
		this.error.hidden = true;
		this.exporter.offer(null);
	}

	show(prediction: Prediction): void {
		this.exporter.offer(prediction);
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
