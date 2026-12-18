import type {
	Adjustable,
	ApiCondition,
	ApiMoment,
	ApiReference,
	ApiRegion,
	ApiRule,
	ApiWhen,
	PlanRequest,
	Weekday,
} from "../api/types.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { comparatorInfo, parameterInfo } from "./catalogue.ts";
import {
	WEEKDAYS,
	newScope,
	newTest,
	type ConditionDraft,
	type LimitDraft,
	type MomentDraft,
	type PlanDraft,
	type RangeDraft,
	type ReferenceDraft,
	type RegionDraft,
	type RuleDraft,
	type Scope,
	type TestDraft,
	type WhenDraft,
	type WindowDraft,
} from "./draft.ts";

const DAY = 86_400_000;
const SECONDS_PER_HOUR = 3600;
const CLOCK_WITH_SECONDS = /^(\d\d:\d\d):\d\d$/;

/** The fields of the plan finder that show a request, the reverse of building it. */
export function draftFromRequest(
	request: PlanRequest,
	zone: TimeZone,
	now: Date,
): PlanDraft {
	return {
		latitude: request.launch_latitude,
		longitude: request.launch_longitude,
		altitude: request.launch_altitude ?? null,
		profile: request.profile,
		ascentRate: range(request.ascent_rate),
		targetAltitude: range(request.burst_altitude ?? request.float_altitude),
		descentRate: range(request.descent_rate),
		floatDuration: range(request.float_duration, SECONDS_PER_HOUR),
		window: windowDraft(request.window, zone, now),
		rules: request.rules.map(ruleDraft),
		providers: (request.dataset_providers ?? "")
			.split(",")
			.filter((name) => name !== "" && name !== "combined"),
		pointSeconds: request.trajectory_prediction_interval,
	};
}

function range(value: Adjustable | undefined, scale = 1): RangeDraft {
	if (value === undefined) {
		return { min: "", max: "" };
	}
	if (typeof value === "number") {
		return { min: String(value / scale), max: "" };
	}
	return { min: String(value.min / scale), max: String(value.max / scale) };
}

function clock(time: string): string {
	return time.replace(CLOCK_WITH_SECONDS, "$1");
}

function windowDraft(
	window: PlanRequest["window"],
	zone: TimeZone,
	now: Date,
): WindowDraft {
	const draft: WindowDraft = {
		startDate: "",
		endDate: "",
		startTime: "",
		endTime: "",
		weekdays: [],
		intervalMinutes: String(window.interval / 60),
	};
	if (!window.start_date && !window.start_time) {
		return { ...draft, weekdays: [...(window.weekdays ?? [])] };
	}
	const utcDate = window.start_date ?? now.toISOString().slice(0, 10);
	const startTime = clock(window.start_time ?? "00:00");
	const first = new Date(`${utcDate}T${startTime}:00Z`);
	const start = zone.wallClock(first);
	draft.startDate = start.date;
	draft.startTime = start.time;
	if (window.end_time) {
		let end = new Date(`${utcDate}T${clock(window.end_time)}:00Z`);
		if (end < first) {
			end = new Date(end.getTime() + DAY);
		}
		draft.endTime = zone.wallClock(end).time;
	}
	if (window.end_date) {
		draft.endDate = zone.wallClock(
			new Date(`${window.end_date}T${startTime}:00Z`),
		).date;
	}
	const shift = Math.round(
		(Date.parse(`${utcDate}T00:00Z`) - Date.parse(`${start.date}T00:00Z`)) /
			DAY,
	);
	draft.weekdays = (window.weekdays ?? []).map(
		(day) =>
			WEEKDAYS[
				(WEEKDAYS.indexOf(day) - shift + WEEKDAYS.length * 2) % 7
			] as Weekday,
	);
	return draft;
}

function ruleDraft(rule: ApiRule): RuleDraft {
	return {
		conditions: rows(rule.if),
		requirements: rows(rule.then),
	};
}

/** The tests, with a limit before each that changes what the one before had. */
function rows(conditions: readonly ApiCondition[]): ConditionDraft[] {
	let scope = newScope();
	return conditions.flatMap((condition) => {
		const wanted: Scope = {
			when: whenDraft(condition.when),
			where: condition.where
				? { kind: "region", region: regionDraft(condition.where) }
				: { kind: "anywhere" },
			quantifier: condition.quantifier ?? "",
		};
		const limits: LimitDraft[] = [];
		if (!same(wanted.when, scope.when)) {
			limits.push({ kind: "when", when: wanted.when });
		}
		if (!same(wanted.where, scope.where)) {
			limits.push({ kind: "where", where: wanted.where });
		}
		if (wanted.quantifier !== scope.quantifier) {
			limits.push({ kind: "quantifier", quantifier: wanted.quantifier });
		}
		scope = wanted;
		return [...limits, testDraft(condition)];
	});
}

function same(first: unknown, second: unknown): boolean {
	return JSON.stringify(first) === JSON.stringify(second);
}

function testDraft(condition: ApiCondition): TestDraft {
	const draft = newTest();
	draft.parameter = condition.parameter;
	draft.comparator = condition.comparator;
	const { shape } = comparatorInfo(condition.comparator);
	const { value } = condition;
	if (shape === "region") {
		draft.region = regionDraft(value as ApiRegion);
	} else if (shape === "point") {
		draft.point = referenceDraft(value as ApiReference);
	} else if (shape === "range") {
		const [low, high] = value as [number | string, number | string];
		draft.value = text(low);
		draft.upper = text(high);
	} else {
		draft.value = text(value as number | string);
	}
	if (parameterInfo(condition.parameter).hasReference && condition.reference) {
		draft.reference = referenceDraft(condition.reference);
	}
	draft.join = condition.join ?? "and";
	return draft;
}

function text(value: number | string): string {
	return typeof value === "string" ? clock(value) : String(value);
}

function referenceDraft(reference: ApiReference): ReferenceDraft {
	if (typeof reference === "string") {
		return { type: reference };
	}
	return {
		type: "point",
		latitude: String(reference.latitude),
		longitude: String(reference.longitude),
	};
}

function regionDraft(region: ApiRegion): RegionDraft {
	if (region.shape === "polygon") {
		return {
			shape: "polygon",
			vertices: region.vertices.map(({ latitude, longitude }) => ({
				latitude,
				longitude,
			})),
		};
	}
	return {
		shape: "circle",
		center: referenceDraft(region.center),
		minKm: region.min_km === 0 ? "" : String(region.min_km),
		maxKm: String(region.max_km),
	};
}

function momentDraft({ stage, offset }: ApiMoment): MomentDraft {
	return { stage, offset: String(offset) };
}

function whenDraft(when: ApiWhen | undefined): WhenDraft {
	if (!when) {
		return { kind: "always" };
	}
	if (when.kind === "absolute") {
		return {
			kind: "clock",
			startTime: clock(when.start_time),
			endTime: clock(when.end_time),
			date: when.dates?.[0] ?? "",
			weekdays: [...(when.weekdays ?? [])],
		};
	}
	return when.end
		? {
				kind: "between",
				start: momentDraft(when.start),
				end: momentDraft(when.end),
			}
		: { kind: "at", moment: momentDraft(when.start) };
}
