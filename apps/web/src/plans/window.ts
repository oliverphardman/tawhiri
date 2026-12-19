import type { PlanRequest, Weekday } from "../api/types.ts";
import { InvalidSettings } from "../prediction/settings.ts";
import { utcDate, utcTime } from "../prediction/query.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { WEEKDAYS, type WindowDraft } from "./draft.ts";

const DAY = 86_400_000;
const MIN_INTERVAL_MINUTES = 5;

/** The API's window, from dates and times written in the chosen time zone. */
export function buildWindow(
	draft: WindowDraft,
	zone: TimeZone,
	now: Date,
): PlanRequest["window"] {
	const interval = intervalSeconds(draft.intervalMinutes);
	const { startDate, endDate, startTime, endTime } = draft;
	if (!startDate && !endDate && !startTime && !endTime) {
		return { interval, ...utcWeekdays(draft.weekdays, 0) };
	}
	const date = startDate || zone.wallClock(now).date;
	const wholeDays = !startTime;
	const first = zone.instant(date, startTime || "00:00");
	if (Number.isNaN(first.getTime())) {
		throw new InvalidSettings("The start date or time is not valid.");
	}
	const window: PlanRequest["window"] = {
		interval,
		start_date: utcDate(first),
		start_time: utcTime(first),
	};
	const closing = wholeDays ? "23:59" : endTime;
	if (closing) {
		let end = zone.instant(date, closing);
		if (Number.isNaN(end.getTime())) {
			throw new InvalidSettings("The end time is not valid.");
		}
		if (end < first) {
			end = new Date(end.getTime() + DAY);
		}
		window.end_time = utcTime(end);
	}
	if (endDate) {
		const last = zone.instant(endDate, startTime || "00:00");
		if (Number.isNaN(last.getTime()) || last < first) {
			throw new InvalidSettings("The end date must not be before the start.");
		}
		window.end_date = utcDate(last);
	}
	const shift = Math.round(
		(Date.parse(`${utcDate(first)}T00:00Z`) - Date.parse(`${date}T00:00Z`)) /
			DAY,
	);
	return { ...window, ...utcWeekdays(draft.weekdays, shift) };
}

function intervalSeconds(minutes: string): number {
	const value = Number(minutes);
	if (minutes.trim() === "" || !Number.isInteger(value)) {
		throw new InvalidSettings(
			"The time between launches must be whole minutes.",
		);
	}
	if (value < MIN_INTERVAL_MINUTES) {
		throw new InvalidSettings(
			`Launches must be at least ${MIN_INTERVAL_MINUTES} minutes apart.`,
		);
	}
	return value * 60;
}

/** Days move with the window's start when it falls on another UTC day. */
function utcWeekdays(
	weekdays: readonly Weekday[],
	shift: number,
): { weekdays?: Weekday[] } {
	if (weekdays.length === 0 || weekdays.length === WEEKDAYS.length) {
		return {};
	}
	return {
		weekdays: weekdays.map(
			(day) =>
				WEEKDAYS[
					(WEEKDAYS.indexOf(day) + shift + WEEKDAYS.length) % 7
				] as Weekday,
		),
	};
}
