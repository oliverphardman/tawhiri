import type { TimeZone } from "../time/timeZone.ts";
import type { PlanDraft } from "./draft.ts";

export const WINDOW_FIELDS = {
	startDate: "plan-start-date",
	startTime: "plan-start-time",
	endDate: "plan-end-date",
} as const;

export interface ElapsedDates {
	/** The ids of the window's fields that are in the past. */
	fields: string[];
}

/** The dates in a plan that the server would refuse because they have passed. */
export function elapsedDates(
	draft: PlanDraft,
	zone: TimeZone,
	now: Date,
): ElapsedDates {
	const fields: string[] = [];
	const { startDate, startTime, endDate } = draft.window;
	const opening = startTime || "00:00";
	if (startDate && zone.instant(startDate, opening) < now) {
		fields.push(WINDOW_FIELDS.startDate);
		if (startTime && startDate === zone.wallClock(now).date) {
			fields.push(WINDOW_FIELDS.startTime);
		}
	}
	if (endDate && zone.instant(endDate, opening) < now) {
		fields.push(WINDOW_FIELDS.endDate);
	}
	return { fields };
}

export function hasElapsed({ fields }: ElapsedDates): boolean {
	return fields.length > 0;
}
