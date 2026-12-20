import type { Weekday } from "../api/types.ts";
import type { Position } from "../prediction/geography.ts";

export const WEEKDAYS: readonly Weekday[] = [
	"mon",
	"tue",
	"wed",
	"thu",
	"fri",
	"sat",
	"sun",
];

export type ReferenceDraft =
	| { type: "launch" | "burst" | "landing" }
	| { type: "point"; latitude: string; longitude: string };

export interface CircleDraft {
	shape: "circle";
	center: ReferenceDraft;
	minKm: string;
	maxKm: string;
}

export interface PolygonDraft {
	shape: "polygon";
	vertices: Position[];
}

export type RegionDraft = CircleDraft | PolygonDraft;

export type Join = "and" | "or";
export type Quantifier = "all" | "any" | "launch" | "landing";

/** A test of one parameter at each point of the flight. */
export interface ConditionDraft {
	parameter: string;
	comparator: string;
	value: string;
	/** The upper end of a range. */
	upper: string;
	region: RegionDraft;
	/** What a direction such as north of is measured against. */
	point: ReferenceDraft;
	reference: ReferenceDraft;
	/** What proximity is the distance to. */
	target: string;
	/** Whether a then condition holds at every point or only some. */
	quantifier: Quantifier;
	/** How the condition combines with the one before it. */
	join: Join;
}

export interface RuleDraft {
	conditions: ConditionDraft[];
	requirements: ConditionDraft[];
}

export interface RangeDraft {
	min: string;
	/** Blank fixes the value at the minimum. */
	max: string;
}

export interface WindowDraft {
	/** Dates and times are in the chosen time zone. */
	startDate: string;
	endDate: string;
	startTime: string;
	endTime: string;
	weekdays: Weekday[];
	intervalMinutes: string;
}

export interface PlanDraft {
	latitude: number;
	longitude: number;
	altitude: number | null;
	profile: "standard" | "float" | "reverse";
	ascentRate: RangeDraft;
	targetAltitude: RangeDraft;
	descentRate: RangeDraft;
	/** Hours. */
	floatDuration: RangeDraft;
	window: WindowDraft;
	rules: RuleDraft[];
	providers: readonly string[];
	pointSeconds: number;
}

export const newCircle = (): CircleDraft => ({
	shape: "circle",
	center: { type: "launch" },
	minKm: "",
	maxKm: "10",
});

export function newCondition(): ConditionDraft {
	return {
		parameter: "distance",
		comparator: "lte",
		value: "",
		upper: "",
		region: newCircle(),
		point: { type: "point", latitude: "", longitude: "" },
		reference: { type: "launch" },
		target: "airport",
		quantifier: "all",
		join: "and",
	};
}

export function newRule(): RuleDraft {
	return { conditions: [], requirements: [newCondition()] };
}
