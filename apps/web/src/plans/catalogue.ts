export type ParameterKind = "linear" | "angle" | "position";
export type ComparatorShape = "number" | "range" | "region" | "point";

export interface ParameterInfo {
	name: string;
	label: string;
	unit: string;
	kind: ParameterKind;
	/** Whether the parameter is measured from a reference point. */
	hasReference?: boolean;
	/** Whether the parameter is measured to a chosen kind of place. */
	hasTarget?: boolean;
	/** Whether the value may be a time such as 14:30. */
	clock?: boolean;
	/** The names the value is chosen from, in order, when it is not a number. */
	choices?: readonly (readonly [name: string, label: string])[];
}

export interface ComparatorInfo {
	name: string;
	label: string;
	shape: ComparatorShape;
	kinds: readonly ParameterKind[];
}

export const PARAMETERS: readonly ParameterInfo[] = [
	{ name: "altitude", label: "Altitude", unit: "m", kind: "linear" },
	{
		name: "stage",
		label: "Stage",
		unit: "",
		kind: "linear",
		choices: [
			["ascent", "ascent"],
			["float", "float"],
			["descent", "descent"],
		],
	},
	{
		name: "proximity",
		label: "Proximity",
		unit: "km",
		kind: "linear",
		hasTarget: true,
	},
	{ name: "position", label: "Position", unit: "", kind: "position" },
	{
		name: "distance",
		label: "Distance",
		unit: "km",
		kind: "linear",
		hasReference: true,
	},
	{
		name: "bearing",
		label: "Bearing",
		unit: "°",
		kind: "angle",
		hasReference: true,
	},
	{ name: "ground_speed", label: "Ground speed", unit: "m/s", kind: "linear" },
	{
		name: "east_velocity",
		label: "Eastward speed",
		unit: "m/s",
		kind: "linear",
	},
	{
		name: "north_velocity",
		label: "Northward speed",
		unit: "m/s",
		kind: "linear",
	},
	{ name: "course", label: "Course", unit: "°", kind: "angle" },
	{
		name: "vertical_speed",
		label: "Vertical speed",
		unit: "m/s",
		kind: "linear",
	},
	{ name: "ascent_rate", label: "Ascent rate", unit: "m/s", kind: "linear" },
	{ name: "descent_rate", label: "Descent rate", unit: "m/s", kind: "linear" },
	{ name: "latitude", label: "Latitude", unit: "°", kind: "linear" },
	{ name: "longitude", label: "Longitude", unit: "°", kind: "linear" },
	{
		name: "time_of_day",
		label: "Time of day (UTC)",
		unit: "",
		kind: "linear",
		clock: true,
	},
	{ name: "weekday", label: "Weekday (0 is Monday)", unit: "", kind: "linear" },
	{
		name: "elapsed_time",
		label: "Time since launch",
		unit: "s",
		kind: "linear",
	},
	{
		name: "flight_duration",
		label: "Flight duration",
		unit: "s",
		kind: "linear",
	},
	{ name: "peak_altitude", label: "Peak altitude", unit: "m", kind: "linear" },
	{ name: "path_length", label: "Distance flown", unit: "km", kind: "linear" },
];

export const TARGETS: readonly (readonly [name: string, label: string])[] = [
	["airport", "airports"],
	["busy_airport", "busy airports"],
	["lakes_rivers", "lakes and rivers"],
	["water", "lakes, rivers and oceans"],
	["military_base", "military bases"],
	["tall_building", "buildings over 150 m"],
];

const ORDERED = ["linear"] as const;
const ANY_NUMBER = ["linear", "angle"] as const;

export const COMPARATORS: readonly ComparatorInfo[] = [
	{ name: "lt", label: "is less than", shape: "number", kinds: ORDERED },
	{ name: "lte", label: "is at most", shape: "number", kinds: ORDERED },
	{ name: "gt", label: "is greater than", shape: "number", kinds: ORDERED },
	{ name: "gte", label: "is at least", shape: "number", kinds: ORDERED },
	{ name: "eq", label: "equals", shape: "number", kinds: ANY_NUMBER },
	{ name: "neq", label: "does not equal", shape: "number", kinds: ANY_NUMBER },
	{ name: "between", label: "is between", shape: "range", kinds: ANY_NUMBER },
	{
		name: "not_between",
		label: "is not between",
		shape: "range",
		kinds: ANY_NUMBER,
	},
	{ name: "inside", label: "is inside", shape: "region", kinds: ["position"] },
	{
		name: "outside",
		label: "is outside",
		shape: "region",
		kinds: ["position"],
	},
	{
		name: "north_of",
		label: "is north of",
		shape: "point",
		kinds: ["position"],
	},
	{
		name: "south_of",
		label: "is south of",
		shape: "point",
		kinds: ["position"],
	},
	{ name: "east_of", label: "is east of", shape: "point", kinds: ["position"] },
	{ name: "west_of", label: "is west of", shape: "point", kinds: ["position"] },
];

export function parameterInfo(name: string): ParameterInfo {
	const info = PARAMETERS.find((parameter) => parameter.name === name);
	if (!info) {
		throw new Error(`Unknown parameter ${name}.`);
	}
	return info;
}

export function comparatorInfo(name: string): ComparatorInfo {
	const info = COMPARATORS.find((comparator) => comparator.name === name);
	if (!info) {
		throw new Error(`Unknown comparator ${name}.`);
	}
	return info;
}

export function comparatorsFor(parameter: string): readonly ComparatorInfo[] {
	const { kind, choices } = parameterInfo(parameter);
	return COMPARATORS.filter(
		(comparator) =>
			comparator.kinds.includes(kind) &&
			!(choices && comparator.shape === "range"),
	);
}
