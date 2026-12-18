import type { ReferenceDraft } from "../plans/draft.ts";
import { line, numberInput, selectOf, type Choice } from "./controls.ts";
import { fillPosition, type PointPicker } from "./pointPicker.ts";

const REFERENCES: readonly Choice<ReferenceDraft["type"]>[] = [
	["launch", "the launch site"],
	["burst", "the burst point"],
	["landing", "the landing point"],
	["point", "a position"],
];

/** Chooses a stage of the flight, or a position to be filled in. */
export function referenceSelect(
	reference: ReferenceDraft,
	label: string,
	replace: (reference: ReferenceDraft) => void,
): HTMLSelectElement {
	return selectOf(
		REFERENCES,
		reference.type,
		(type) =>
			replace(
				type === "point" ? { type, latitude: "", longitude: "" } : { type },
			),
		label,
	);
}

/** Latitude and longitude fields, which the map can fill. */
export function pointFields(
	point: { latitude: string; longitude: string },
	/** Completes the labels of the fields, such as " of the centre". */
	suffix: string,
	picker: PointPicker,
	changed: () => void,
): HTMLElement {
	const latitude = numberInput(
		point.latitude,
		(value) => {
			point.latitude = value;
			changed();
		},
		`Latitude${suffix}`,
		{ placeholder: "Latitude" },
	);
	const longitude = numberInput(
		point.longitude,
		(value) => {
			point.longitude = value;
			changed();
		},
		`Longitude${suffix}`,
		{ placeholder: "Longitude" },
	);
	return line(
		latitude,
		longitude,
		picker.toggle([latitude, longitude], (position) =>
			fillPosition(latitude, longitude, position),
		),
	);
}
