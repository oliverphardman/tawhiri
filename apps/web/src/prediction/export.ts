import type { Flight, Point } from "./flight.ts";
import { normaliseLongitude } from "./flight.ts";

export function toCsv(flights: readonly Flight[]): string {
	const rows = flights.flatMap((flight) =>
		flight.points.map((point) =>
			[
				flight.start.time.toISOString(),
				point.time.toISOString(),
				point.latitude.toFixed(6),
				normaliseLongitude(point.longitude).toFixed(6),
				point.altitude.toFixed(1),
			].join(","),
		),
	);
	return ["launch_time,time,latitude,longitude,altitude", ...rows, ""].join(
		"\n",
	);
}

export function toKml(
	flights: readonly Flight[],
	attributions: readonly string[],
): string {
	const placemarks = flights.map((flight) => {
		const name = `Flight launching ${flight.start.time.toISOString()}`;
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
