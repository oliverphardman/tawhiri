import type { ForecastDataset } from "../api/types.ts";
import { EXPORT_FORMATS, type ExportFormat } from "../prediction/export.ts";
import type { Flight } from "../prediction/flight.ts";
import { distanceKm } from "../prediction/geography.ts";
import type { Prediction } from "../prediction/prediction.ts";
import { byId, create } from "./dom.ts";
import { formatDuration, formatPosition, formatTime } from "./format.ts";
import { providerLabel } from "./providerPicker.ts";

export class ResultsPanel {
	private readonly error = byId("error");
	private readonly notice = byId("notice");
	private readonly count = byId("count");
	private readonly summary = byId("summary");
	private readonly warnings = byId("warnings");
	private readonly exports = byId("exports");
	private prediction: Prediction | null = null;

	constructor() {
		this.exports.append(
			...EXPORT_FORMATS.map((format) => {
				const button = create("button", {
					type: "button",
					textContent: format.label,
				});
				button.addEventListener("click", () => this.download(format));
				return button;
			}),
		);
	}

	showError(message: string): void {
		this.error.textContent = message;
		this.error.hidden = false;
	}

	showNotice(message: string): void {
		this.notice.textContent = message;
		this.notice.hidden = false;
	}

	clear(): void {
		this.prediction = null;
		this.error.hidden = true;
		this.notice.hidden = true;
		this.exports.hidden = true;
		this.count.textContent = "";
		this.summary.replaceChildren();
		this.warnings.replaceChildren();
	}

	show(prediction: Prediction): void {
		this.prediction = prediction;
		const { flights, requested } = prediction;
		if (requested > 1) {
			this.count.textContent =
				`${flights.length} of ${requested} flights predicted. ` +
				"Drag the timeline or select a path to compare them.";
		}
		const warnings = new Set(flights.flatMap((flight) => flight.warnings));
		this.warnings.replaceChildren(
			...[...warnings].map((warning) => create("li", { textContent: warning })),
		);
		this.exports.hidden = false;
	}

	showFlight(flight: Flight): void {
		this.summary.replaceChildren(describeFlight(flight));
	}

	showDatasets(datasets: readonly ForecastDataset[]): void {
		byId("datasets").replaceChildren(
			...datasets.map((dataset) =>
				create("li", {
					textContent:
						`${providerLabel(dataset.provider)}: run of ${formatTime(new Date(dataset.dataset))}, ` +
						`to ${formatTime(new Date(dataset.forecast_end))}` +
						(dataset.stale ? " (out of date)" : ""),
				}),
			),
		);
	}

	private download(format: ExportFormat): void {
		const first = this.prediction?.flights[0];
		if (!this.prediction || !first) {
			return;
		}
		const href = URL.createObjectURL(
			new Blob([format.serialise(this.prediction)], { type: format.mimeType }),
		);
		const launch = first.start.time.toISOString().slice(0, 16);
		create("a", {
			href,
			download: `tawhiri_${launch.replace(":", "")}.${format.extension}`,
		}).click();
		URL.revokeObjectURL(href);
	}
}

function describeFlight(flight: Flight): HTMLElement {
	const reverse = flight.profile === "reverse";
	const rows: [string, string][] = [
		[
			reverse ? "Estimated launch site" : "Launch",
			`${formatPosition(flight.start)} at ${formatTime(flight.start.time)}`,
		],
		[
			reverse ? "Seen at" : flight.profile === "float" ? "Ends" : "Landing",
			`${formatPosition(flight.end)} at ${formatTime(flight.end.time)}`,
		],
		["Flight time", formatDuration(flight.durationSeconds)],
		["Range", `${distanceKm(flight.start, flight.end).toFixed(1)} km`],
	];
	return create(
		"dl",
		{},
		rows.flatMap(([term, value]) => [
			create("dt", { textContent: term }),
			create("dd", { textContent: value }),
		]),
	);
}
