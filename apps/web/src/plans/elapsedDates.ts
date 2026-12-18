import type { TimeZone } from "../time/timeZone.ts";
import type { PlanDraft, WhenDraft } from "./draft.ts";

export const WINDOW_FIELDS = {
	startDate: "plan-start-date",
	startTime: "plan-start-time",
	endDate: "plan-end-date",
} as const;

export interface ElapsedDates {
	/** The ids of the window's fields that are in the past. */
	fields: string[];
	/** The conditions whose date is in the past. */
	whens: WhenDraft[];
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
	const today = now.toISOString().slice(0, 10);
	const whens = draft.rules
		.flatMap((rule) => [...rule.conditions, ...rule.requirements])
		.flatMap((row) => (row.kind === "when" ? [row.when] : []))
		.filter((when) => when.kind === "clock" && when.date && when.date < today);
	return { fields, whens };
}

export function hasElapsed({ fields, whens }: ElapsedDates): boolean {
	return fields.length > 0 || whens.length > 0;
}
