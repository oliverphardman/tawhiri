import type {
	Adjustable,
	ApiCondition,
	ApiReference,
	ApiRegion,
	ApiRule,
	PlanRequest,
} from "../api/types.ts";
import { InvalidSettings } from "../prediction/settings.ts";
import type { TimeZone } from "../time/timeZone.ts";
import {
	comparatorInfo,
	parameterInfo,
	type ParameterInfo,
} from "./catalogue.ts";
import {
	type ConditionDraft,
	type PlanDraft,
	type RangeDraft,
	type ReferenceDraft,
	type RegionDraft,
	type RuleDraft,
} from "./draft.ts";
import { buildWindow } from "./window.ts";

export const MAX_RULES = 10;
export const MAX_CONDITIONS = 10;
export const MAX_RESULTS = 200;
const MIN_POLYGON_VERTICES = 3;
const SECONDS_PER_HOUR = 3600;
const CLOCK_TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;

export function buildPlanRequest(
	draft: PlanDraft,
	zone: TimeZone,
	now: Date,
): PlanRequest {
	if (draft.profile === "reverse") {
		throw new InvalidSettings(
			"Reverse predictions cannot be searched. Choose the standard or float profile.",
		);
	}
	if (!Number.isFinite(draft.latitude) || !Number.isFinite(draft.longitude)) {
		throw new InvalidSettings("The launch position must be numbers.");
	}
	if (draft.rules.length > MAX_RULES) {
		throw new InvalidSettings(`A plan can have at most ${MAX_RULES} rules.`);
	}
	const request: PlanRequest = {
		profile: draft.profile,
		launch_latitude: draft.latitude,
		launch_longitude: draft.longitude,
		ascent_rate: range(draft.ascentRate, "Ascent rate"),
		window: buildWindow(draft.window, zone, now),
		rules: draft.rules.map((rule, index) => buildRule(rule, index + 1)),
		max_results: MAX_RESULTS,
		trajectory_prediction_interval: draft.pointSeconds,
	};
	if (draft.altitude !== null) {
		request.launch_altitude = draft.altitude;
	}
	if (draft.providers.length > 0) {
		request.dataset_providers = draft.providers.join(",");
	}
	if (draft.profile === "standard") {
		request.burst_altitude = range(draft.targetAltitude, "Burst altitude");
		request.descent_rate = range(draft.descentRate, "Descent rate");
	} else {
		request.float_altitude = range(draft.targetAltitude, "Float altitude");
		request.float_duration = range(
			draft.floatDuration,
			"Float duration",
			SECONDS_PER_HOUR,
		);
	}
	return request;
}

function number(text: string, label: string): number {
	const value = Number(text);
	if (text.trim() === "" || !Number.isFinite(value)) {
		throw new InvalidSettings(`${label} must be a number.`);
	}
	return value;
}

function range(draft: RangeDraft, label: string, scale = 1): Adjustable {
	const min = number(draft.min, label) * scale;
	if (draft.max.trim() === "") {
		return min;
	}
	const max = number(draft.max, `${label} maximum`) * scale;
	if (max < min) {
		throw new InvalidSettings(`${label} minimum must not exceed its maximum.`);
	}
	return min === max ? min : { min, max };
}

function buildRule(rule: RuleDraft, position: number): ApiRule {
	return {
		if: buildPart(rule.conditions, "if", position),
		then: buildPart(rule.requirements, "then", position),
	};
}

function buildPart(
	conditions: readonly ConditionDraft[],
	name: "if" | "then",
	position: number,
): ApiCondition[] {
	if (conditions.length > MAX_CONDITIONS) {
		throw new InvalidSettings(
			`Rule ${position} can have at most ${MAX_CONDITIONS} ${name} conditions.`,
		);
	}
	if (name === "then" && conditions.length === 0) {
		throw new InvalidSettings(`Rule ${position} needs a "then" condition.`);
	}
	return conditions.map((draft, index) => {
		try {
			const condition = buildCondition(draft, name);
			return index > 0 && draft.join === "or"
				? { ...condition, join: "or" }
				: condition;
		} catch (error) {
			if (error instanceof InvalidSettings) {
				throw new InvalidSettings(
					`Rule ${position}, ${name} ${index + 1}: ${error.message}`,
				);
			}
			throw error;
		}
	});
}

export function buildCondition(
	draft: ConditionDraft,
	part: "if" | "then" = "then",
): ApiCondition {
	const parameter = parameterInfo(draft.parameter);
	const comparator = comparatorInfo(draft.comparator);
	const condition: ApiCondition = {
		parameter: draft.parameter,
		comparator: draft.comparator,
		value:
			comparator.shape === "region"
				? region(draft.region)
				: comparator.shape === "point"
					? reference(draft.point)
					: comparator.shape === "range"
						? [scalar(draft.value, parameter), scalar(draft.upper, parameter)]
						: scalar(draft.value, parameter),
	};
	if (parameter.hasReference && draft.reference.type !== "launch") {
		condition.reference = reference(draft.reference);
	}
	if (parameter.hasTarget) {
		condition.target = draft.target;
	}
	if (part === "then" && draft.quantifier !== "all") {
		condition.quantifier = draft.quantifier;
	}
	return condition;
}

function scalar(text: string, parameter: ParameterInfo): number | string {
	if (parameter.choices) {
		if (!parameter.choices.some(([name]) => name === text)) {
			throw new InvalidSettings(`Choose a ${parameter.label.toLowerCase()}.`);
		}
		return text;
	}
	if (parameter.clock && CLOCK_TIME.test(text.trim())) {
		return text.trim();
	}
	return number(text, parameter.clock ? "The time" : "The value");
}

function reference(draft: ReferenceDraft): ApiReference {
	if (draft.type !== "point") {
		return draft.type;
	}
	const latitude = number(draft.latitude, "The latitude");
	const longitude = number(draft.longitude, "The longitude");
	if (Math.abs(latitude) > 90 || longitude < -180 || longitude >= 360) {
		throw new InvalidSettings("The point is not a valid position.");
	}
	return { latitude, longitude };
}

function region(draft: RegionDraft): ApiRegion {
	if (draft.shape === "polygon") {
		if (draft.vertices.length < MIN_POLYGON_VERTICES) {
			throw new InvalidSettings(
				`Draw an area with at least ${MIN_POLYGON_VERTICES} corners on the map.`,
			);
		}
		return {
			shape: "polygon",
			vertices: draft.vertices.map(({ latitude, longitude }) => ({
				latitude,
				longitude,
			})),
		};
	}
	const max = number(draft.maxKm, "The distance");
	const min =
		draft.minKm.trim() === "" ? 0 : number(draft.minKm, "The minimum");
	if (max <= 0 || min < 0 || min >= max) {
		throw new InvalidSettings(
			"The distances must run from 0 up to more than 0.",
		);
	}
	return {
		shape: "circle",
		center: reference(draft.center),
		min_km: min,
		max_km: max,
	};
}
