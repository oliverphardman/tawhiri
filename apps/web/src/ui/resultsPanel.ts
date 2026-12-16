import type { ForecastDataset } from "../api/types.ts";
import type { Flight } from "../prediction/flight.ts";
import { toCsv, toKml } from "../prediction/export.ts";
import { distanceKm } from "../prediction/geography.ts";
import { byId, create } from "./dom.ts";
import { formatDuration, formatPosition, formatTime } from "./format.ts";

export class ResultsPanel {
	private readonly error = byId("error");
	private readonly summary = byId("summary");
	private readonly warnings = byId("warnings");
	private readonly downloads = byId("downloads");
	private readonly attributions = byId("attributions");
	private files: string[] = [];

	showError(message: string): void {
		this.error.textContent = message;
		this.error.hidden = false;
	}

	clear(): void {
		this.error.hidden = true;
		this.summary.replaceChildren();
		this.warnings.replaceChildren();
		this.downloads.replaceChildren();
		this.attributions.replaceChildren();
		this.files.forEach((file) => URL.revokeObjectURL(file));
		this.files = [];
	}

	show(
		flights: readonly Flight[],
		requested: number,
		attributions: readonly string[],
	): void {
		this.clear();
		const [first] = flights;
		if (!first) {
			return;
		}
		this.summary.replaceChildren(
			...(requested === 1
				? describeFlight(first)
				: [
						create("p", {
							textContent:
								`${flights.length} of ${requested} flights predicted. ` +
								"Select a landing point to see its path.",
						}),
					]),
		);
		const warnings = new Set(flights.flatMap((flight) => flight.warnings));
		this.warnings.replaceChildren(
			...[...warnings].map((warning) => create("li", { textContent: warning })),
		);
		this.downloads.replaceChildren(
			this.download("CSV", "prediction.csv", "text/csv", toCsv(flights)),
			this.download(
				"KML",
				"prediction.kml",
				"application/vnd.google-earth.kml+xml",
				toKml(flights, attributions),
			),
		);
		this.attributions.replaceChildren(
			...attributions.map((text) => create("p", { textContent: text })),
		);
	}

	showDatasets(datasets: readonly ForecastDataset[]): void {
		byId("datasets").replaceChildren(
			...datasets.map((dataset) =>
				create("li", {
					textContent:
						`${dataset.provider}: run of ${formatTime(new Date(dataset.dataset))}, ` +
						`to ${formatTime(new Date(dataset.forecast_end))}` +
						(dataset.stale ? " (out of date)" : ""),
				}),
			),
		);
	}

	private download(
		label: string,
		name: string,
		type: string,
		content: string,
	): HTMLAnchorElement {
		const href = URL.createObjectURL(new Blob([content], { type }));
		this.files.push(href);
		return create("a", {
			href,
			download: name,
			textContent: `Download ${label}`,
		});
	}
}

function describeFlight(flight: Flight): HTMLElement[] {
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
	return [
		create(
			"dl",
			{},
			rows.flatMap(([term, value]) => [
				create("dt", { textContent: term }),
				create("dd", { textContent: value }),
			]),
		),
	];
}
