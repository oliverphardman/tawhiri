import type {
	Adjustable,
	ApiCondition,
	ApiReference,
	ApiRegion,
	ApiRule,
	PlanRequest,
	Weekday,
} from "../api/types.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { comparatorInfo, parameterInfo } from "./catalogue.ts";
import {
	WEEKDAYS,
	newCondition,
	type ConditionDraft,
	type PlanDraft,
	type RangeDraft,
	type ReferenceDraft,
	type RegionDraft,
	type RuleDraft,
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

export function windowDraft(
	window: PlanRequest["window"],
	zone: TimeZone,
	now: Date,
): WindowDraft {
	const draft: WindowDraft = {
		startDate: "",
		endDate: "",
		startTime: "",
		endTime: "",
		weekdays: [...WEEKDAYS],
		intervalMinutes: String(window.interval / 60),
	};
	if (!window.start_date && !window.start_time) {
		return { ...draft, weekdays: [...(window.weekdays ?? WEEKDAYS)] };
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
	draft.weekdays = (window.weekdays ?? WEEKDAYS).map(
		(day) =>
			WEEKDAYS[
				(WEEKDAYS.indexOf(day) - shift + WEEKDAYS.length * 2) % 7
			] as Weekday,
	);
	return draft;
}

function ruleDraft(rule: ApiRule): RuleDraft {
	return {
		conditions: (rule.if ?? []).map(conditionDraft),
		requirements: rule.then.map(conditionDraft),
	};
}

function conditionDraft(condition: ApiCondition): ConditionDraft {
	const draft = newCondition();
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
	if (parameterInfo(condition.parameter).hasTarget && condition.target) {
		draft.target = condition.target;
	}
	draft.quantifier = condition.quantifier ?? "all";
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
