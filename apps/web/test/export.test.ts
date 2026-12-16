import { describe, expect, it } from "vitest";
import { EXPORT_FORMATS } from "../src/prediction/export.ts";
import { Prediction } from "../src/prediction/prediction.ts";
import { entry, predictions, settings } from "./fixtures.ts";

const response = predictions(
	entry(
		[
			[0, 100],
			[1, 30_000],
			[2, 50],
		],
		1,
	),
);
response.output.attributions = ["Data & <credit>"];
const prediction = Prediction.fromResponse(response, settings());

function exported(label: string): string {
	const format = EXPORT_FORMATS.find((candidate) => candidate.label === label);
	return format?.serialise(prediction) ?? "";
}

describe("exports", () => {
	it("writes the API's own JSON", () => {
		expect(JSON.parse(exported("JSON"))).toEqual(
			JSON.parse(JSON.stringify(response)),
		);
	});

	it("writes a CSV row for each point", () => {
		const lines = exported("CSV").trim().split("\n");
		expect(lines).toHaveLength(4);
		expect(lines[1]).toBe(
			"2026-05-01T10:15:30.000Z,2026-05-01T10:15:30.000Z,52.000000,0.000000,100.0",
		);
	});

	it("names the provider of each flight predicted apart", () => {
		const apart = Prediction.fromResponse(
			predictions({ ...entry([[0, 100]]), provider: "ecmwf" }),
			settings({ individual: true }),
		);
		const [, csv, kml] = EXPORT_FORMATS.map((format) =>
			format.serialise(apart),
		);
		expect(csv).toContain("provider,launch_time");
		expect(csv).toContain("\necmwf,2026-05-01");
		expect(kml).toContain("<name>ECMWF flight launching");
	});

	it("writes KML with escaped attributions", () => {
		const kml = exported("KML");
		expect(kml).toContain("Data &amp; &lt;credit>");
		expect(kml).toContain("<coordinates>0,52,100 1,52,30000");
		const document = new DOMParser().parseFromString(kml, "application/xml");
		expect(document.querySelector("parsererror")).toBeNull();
	});
});
