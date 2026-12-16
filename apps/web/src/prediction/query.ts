import {
	COMBINED,
	InvalidSettings,
	REPEAT_HOURS,
	type LaunchSettings,
} from "./settings.ts";

export const SERIES_DAYS = 7;
export const FLOAT_HOURS = 24;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The API's query for the settings. */
export function predictionQuery(
	settings: LaunchSettings,
	now: Date,
): URLSearchParams {
	validate(settings, now);
	const query = new URLSearchParams({
		launch_latitude: String(settings.latitude),
		launch_longitude: String(settings.longitude),
		ascent_rate: String(settings.ascentRate),
	});
	if (settings.altitude !== null) {
		query.set("launch_altitude", String(settings.altitude));
	}
	if (settings.provider !== COMBINED) {
		query.set("dataset_providers", settings.provider);
	}
	addProfile(query, settings, now);
	addCommencements(query, settings, now);
	return query;
}

function validate(settings: LaunchSettings, now: Date): void {
	const numbers = [
		settings.latitude,
		settings.longitude,
		settings.ascentRate,
		settings.altitude ?? 0,
	];
	if (settings.profile !== "reverse") {
		numbers.push(settings.targetAltitude);
	}
	if (settings.profile === "standard") {
		numbers.push(settings.descentRate);
	}
	if (!numbers.every(Number.isFinite)) {
		throw new InvalidSettings("Every launch value must be a number.");
	}
	if (settings.profile === "reverse" && settings.altitude === null) {
		throw new InvalidSettings(
			"A reverse prediction needs the altitude the balloon was seen at.",
		);
	}
	if (settings.repeat !== "single" && settings.profile !== "standard") {
		throw new InvalidSettings(
			"Repeated predictions are only available for the standard profile.",
		);
	}
	if (settings.time && settings.time.getTime() < now.getTime() - MINUTE) {
		throw new InvalidSettings("The launch time is in the past.");
	}
}

function addProfile(
	query: URLSearchParams,
	settings: LaunchSettings,
	now: Date,
): void {
	switch (settings.profile) {
		case "standard":
			query.set("burst_altitude", String(settings.targetAltitude));
			query.set("descent_rate", String(settings.descentRate));
			break;
		case "float": {
			const launch = settings.time ?? now;
			const end = new Date(launch.getTime() + FLOAT_HOURS * HOUR);
			query.set("profile", "float");
			query.set("float_altitude", String(settings.targetAltitude));
			query.set("conclude_datetime", end.toISOString());
			break;
		}
		case "reverse":
			query.set("time_direction", "-1");
			break;
	}
}

function addCommencements(
	query: URLSearchParams,
	settings: LaunchSettings,
	now: Date,
): void {
	const hours = REPEAT_HOURS[settings.repeat];
	if (hours === null) {
		if (settings.time) {
			query.set("commence_window_start_date", utcDate(settings.time));
			query.set("commence_window_start_time", utcTime(settings.time));
		}
		return;
	}
	// Over a minute ahead, so that it has not passed when the request arrives.
	const start =
		settings.time ??
		new Date((Math.floor(now.getTime() / MINUTE) + 2) * MINUTE);
	const end = new Date(start.getTime() + (SERIES_DAYS - 1) * DAY);
	query.set("commence_window_start_date", utcDate(start));
	query.set("commence_window_start_time", utcTime(start));
	query.set("commence_window_end_date", utcDate(end));
	if (hours < 24) {
		// A daily window ending one interval before it starts covers the whole day.
		query.set(
			"commence_window_end_time",
			utcTime(new Date(start.getTime() - hours * HOUR)),
		);
		query.set("commence_interval", String((hours * HOUR) / 1000));
	}
}

export function utcDate(time: Date): string {
	return time.toISOString().slice(0, 10);
}

export function utcTime(time: Date): string {
	return time.toISOString().slice(11, 16);
}
