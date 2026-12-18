import type { Stage, Weekday } from "../api/types.ts";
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

export interface MomentDraft {
	stage: Stage;
	/** Seconds after the stage, as typed. */
	offset: string;
}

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

export type WhenDraft =
	| { kind: "always" }
	| { kind: "at"; moment: MomentDraft }
	| { kind: "between"; start: MomentDraft; end: MomentDraft }
	| {
			kind: "clock";
			/** UTC, as HH:MM. */
			startTime: string;
			endTime: string;
			/** A UTC date, or blank for every day. */
			date: string;
			weekdays: Weekday[];
	  };

export type WhereDraft =
	{ kind: "anywhere" } | { kind: "region"; region: RegionDraft };

export type Join = "and" | "or";
export type Quantifier = "" | "all" | "any";

/** Which part of the flight the conditions that follow it are about. */
export interface Scope {
	when: WhenDraft;
	where: WhereDraft;
	quantifier: Quantifier;
}

/** A test of one parameter, over the part of the flight set by the limits above it. */
export interface TestDraft {
	kind: "test";
	parameter: string;
	comparator: string;
	value: string;
	/** The upper end of a range. */
	upper: string;
	region: RegionDraft;
	/** What a direction such as north of is measured against. */
	point: ReferenceDraft;
	reference: ReferenceDraft;
	/** How the test combines with the one before it. */
	join: Join;
}

/** Changes the part of the flight that the conditions below it are about. */
export type LimitDraft =
	| { kind: "when"; when: WhenDraft }
	| { kind: "where"; where: WhereDraft }
	| { kind: "quantifier"; quantifier: Quantifier };

export type ConditionDraft = TestDraft | LimitDraft;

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

export const newMoment = (stage: Stage = "land"): MomentDraft => ({
	stage,
	offset: "0",
});

export const newCircle = (): CircleDraft => ({
	shape: "circle",
	center: { type: "launch" },
	minKm: "",
	maxKm: "10",
});

export const newScope = (): Scope => ({
	when: { kind: "always" },
	where: { kind: "anywhere" },
	quantifier: "",
});

export const newWhenLimit = (
	when: WhenDraft = { kind: "at", moment: newMoment() },
): LimitDraft => ({ kind: "when", when });

export function newTest(): TestDraft {
	return {
		kind: "test",
		parameter: "distance",
		comparator: "lte",
		value: "",
		upper: "",
		region: newCircle(),
		point: { type: "point", latitude: "", longitude: "" },
		reference: { type: "launch" },
		join: "and",
	};
}

/** The scope once a limit has been passed. */
export function limitedBy(scope: Scope, limit: LimitDraft): Scope {
	switch (limit.kind) {
		case "when":
			return { ...scope, when: limit.when };
		case "where":
			return { ...scope, where: limit.where };
		case "quantifier":
			return { ...scope, quantifier: limit.quantifier };
	}
}

export function newRule(): RuleDraft {
	return { conditions: [], requirements: [newWhenLimit(), newTest()] };
}
