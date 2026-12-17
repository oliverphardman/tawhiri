import type { PlanRequest } from "../api/types.ts";
import { InvalidSettings } from "../prediction/settings.ts";

const FORMAT = "tawhiri-plan";
const VERSION = 1;

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether a value has the parts that every plan has, leaving the rest to the API. */
export function isPlanRequest(value: unknown): value is PlanRequest {
	return (
		isObject(value) &&
		(value.profile === "standard" || value.profile === "float") &&
		typeof value.launch_latitude === "number" &&
		typeof value.launch_longitude === "number" &&
		isObject(value.window) &&
		typeof value.window.interval === "number" &&
		Array.isArray(value.rules) &&
		value.ascent_rate !== undefined
	);
}

export function serialisePlan(request: PlanRequest): string {
	return `${JSON.stringify({ format: FORMAT, version: VERSION, plan: request }, null, "\t")}\n`;
}

/** Reads a file written by serialisePlan, or a bare request as the API takes it. */
export function parsePlan(text: string): PlanRequest {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new InvalidSettings("That file is not valid JSON.");
	}
	const plan = isObject(parsed) && "plan" in parsed ? parsed.plan : parsed;
	if (!isPlanRequest(plan)) {
		throw new InvalidSettings("That file does not hold a flight plan.");
	}
	return plan;
}
