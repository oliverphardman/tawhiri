import type { TimeZone } from "../time/timeZone.ts";
import { byId } from "./dom.ts";

const DAY = 86_400_000;
export const FORECAST_DAYS = 14;

const DATE_INPUTS = ["date", "plan-start-date", "plan-end-date"];

/** Limits the date inputs to today and the forecast days after it. */
export function limitDates(zone: TimeZone, now: Date = new Date()): void {
	const min = zone.wallClock(now).date;
	const max = zone.wallClock(
		new Date(now.getTime() + FORECAST_DAYS * DAY),
	).date;
	for (const id of DATE_INPUTS) {
		const input = byId<HTMLInputElement>(id);
		input.min = min;
		input.max = max;
	}
}
