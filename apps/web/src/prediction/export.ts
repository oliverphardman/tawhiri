import { normaliseLongitude, type Point } from "./flight.ts";
import type { Prediction } from "./prediction.ts";
import { providerLabel } from "./providers.ts";

export interface ExportFormat {
	label: string;
	extension: string;
	mimeType: string;
	serialise(prediction: Prediction): string;
}

export const EXPORT_FORMATS: readonly ExportFormat[] = [
	{
		label: "JSON",
		extension: "json",
		mimeType: "application/json",
		serialise: (prediction) =>
			`${JSON.stringify(prediction.response, null, "\t")}\n`,
	},
	{
		label: "CSV",
		extension: "csv",
		mimeType: "text/csv",
		serialise: toCsv,
	},
	{
		label: "KML",
		extension: "kml",
		mimeType: "application/vnd.google-earth.kml+xml",
		serialise: toKml,
	},
];

function toCsv({ flights, settings }: Prediction): string {
	const rows = flights.flatMap((flight) =>
		flight.points.map((point) =>
			[
				...(settings.individual ? [flight.provider] : []),
				flight.start.time.toISOString(),
				point.time.toISOString(),
				point.latitude.toFixed(6),
				normaliseLongitude(point.longitude).toFixed(6),
				point.altitude.toFixed(1),
			].join(","),
		),
	);
	const header = `${settings.individual ? "provider," : ""}launch_time,time,latitude,longitude,altitude`;
	return [header, ...rows, ""].join("\n");
}

function toKml({ flights, attributions }: Prediction): string {
	const placemarks = flights.map((flight) => {
		const provider = flight.provider
			? `${providerLabel(flight.provider)} flight`
			: "Flight";
		const name = `${provider} launching ${flight.start.time.toISOString()}`;
		return [
			`<Placemark><name>${name}</name><LineString>`,
			"<altitudeMode>absolute</altitudeMode>",
			`<coordinates>${flight.points.map(coordinate).join(" ")}</coordinates>`,
			"</LineString></Placemark>",
		].join("");
	});
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<kml xmlns="http://www.opengis.net/kml/2.2"><Document>',
		`<description>${escapeXml(attributions.join(" "))}</description>`,
		...placemarks,
		"</Document></kml>",
		"",
	].join("\n");
}

function coordinate(point: Point): string {
	return `${normaliseLongitude(point.longitude)},${point.latitude},${point.altitude}`;
}

function escapeXml(text: string): string {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}
