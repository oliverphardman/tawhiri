import type { PlanPatch, PlanRequest } from "../api/types.ts";
import type { TimeZone } from "../time/timeZone.ts";
import type { PlanDraft } from "./draft.ts";
import { draftFromRequest, windowDraft } from "./draftFromRequest.ts";
import { buildWindow } from "./window.ts";

const WINDOW_KEYS = [
	"start_date",
	"end_date",
	"start_time",
	"end_time",
	"weekdays",
] as const;

/** The draft with only the fields the patch mentions changed. */
export function patchDraft(
	current: PlanDraft,
	patch: PlanPatch,
	zone: TimeZone,
	now: Date,
): PlanDraft {
	const patchedWindow = patch.window ?? {};
	const mentioned = draftFromRequest(
		{
			profile: "standard",
			launch_latitude: 0,
			launch_longitude: 0,
			ascent_rate: 0,
			rules: [],
			max_results: 1,
			trajectory_prediction_interval: 1,
			...patch,
			window: { interval: 60 },
		},
		zone,
		now,
	);
	const next = { ...current };
	const take = (supplied: boolean, ...keys: (keyof PlanDraft)[]) => {
		if (supplied) {
			Object.assign(next, ...keys.map((key) => ({ [key]: mentioned[key] })));
		}
	};
	take(patch.profile !== undefined, "profile");
	take(patch.launch_latitude !== undefined, "latitude");
	take(patch.launch_longitude !== undefined, "longitude");
	take(patch.launch_altitude !== undefined, "altitude");
	take(patch.ascent_rate !== undefined, "ascentRate");
	take(
		(patch.burst_altitude ?? patch.float_altitude) !== undefined,
		"targetAltitude",
	);
	take(patch.descent_rate !== undefined, "descentRate");
	take(patch.float_duration !== undefined, "floatDuration");
	take(patch.rules !== undefined, "rules");
	take(patch.dataset_providers !== undefined, "providers");
	take(patch.trajectory_prediction_interval !== undefined, "pointSeconds");
	next.window = patchedWindowDraft(current, patchedWindow, zone, now);
	return next;
}

function patchedWindowDraft(
	current: PlanDraft,
	patched: NonNullable<PlanPatch["window"]>,
	zone: TimeZone,
	now: Date,
): PlanDraft["window"] {
	const interval =
		patched.interval === undefined
			? current.window.intervalMinutes
			: String(patched.interval / 60);
	if (!WINDOW_KEYS.some((key) => patched[key] !== undefined)) {
		return { ...current.window, intervalMinutes: interval };
	}
	const merged: PlanRequest["window"] = {
		...buildWindow(current.window, zone, now),
		...patched,
	};
	return windowDraft(merged, zone, now);
}
