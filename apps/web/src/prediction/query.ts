import {
	DEFAULT_POINT_SECONDS,
	InvalidSettings,
	FREQUENCY_HOURS,
	isSingleLaunch,
	POINT_SECONDS_RANGE,
	type LaunchSettings,
} from "./settings.ts";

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
		include_params: "true",
	});
	if (settings.altitude !== null) {
		query.set("launch_altitude", String(settings.altitude));
	}
	if (settings.providers.length > 0) {
		query.set("dataset_providers", settings.providers.join(","));
	}
	if (settings.pointSeconds !== DEFAULT_POINT_SECONDS) {
		query.set("trajectory_prediction_interval", String(settings.pointSeconds));
	}
	addProfile(query, settings, now);
	addCommencements(query, settings, now);
	return query;
}

function validate(settings: LaunchSettings, now: Date): void {
	const numbers: (keyof LaunchSettings)[] = [
		"latitude",
		"longitude",
		"ascentRate",
	];
	if (settings.profile !== "reverse") {
		numbers.push("targetAltitude");
	}
	if (settings.profile === "standard") {
		numbers.push("descentRate");
	}
	if (settings.altitude !== null) {
		numbers.push("altitude");
	}
	const invalid = numbers.filter(
		(name) => !Number.isFinite(settings[name] as number),
	);
	if (invalid.length > 0) {
		throw new InvalidSettings("Every launch value must be a number.", invalid);
	}
	const { min, max } = POINT_SECONDS_RANGE;
	const points = settings.pointSeconds;
	if (!Number.isInteger(points) || points < min || points > max) {
		throw new InvalidSettings(
			`Point spacing must be a whole number from ${min} to ${max} seconds.`,
			["pointSeconds"],
		);
	}
	if (settings.profile === "reverse" && settings.altitude === null) {
		throw new InvalidSettings(
			"A reverse prediction needs the altitude the balloon was seen at.",
			["altitude"],
		);
	}
	if (!isSingleLaunch(settings) && settings.profile !== "standard") {
		throw new InvalidSettings(
			"Repeated predictions are only available for the standard profile.",
		);
	}
	if (settings.time && hasPassed(settings.time, now)) {
		throw new InvalidSettings("The launch time is in the past.", ["time"]);
	}
}

/** The API accepts times from the start of the current minute. */
export function hasPassed(time: Date, now: Date): boolean {
	return time.getTime() < Math.floor(now.getTime() / MINUTE) * MINUTE;
}

export function nextMinute(now: Date): Date {
	return new Date((Math.floor(now.getTime() / MINUTE) + 1) * MINUTE);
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
			// The same within a minute, so that the request can be cached.
			const launch = settings.time ?? nextMinute(now);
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
	if (isSingleLaunch(settings)) {
		if (settings.time) {
			query.set("commence_window_start_date", utcDate(settings.time));
			query.set("commence_window_start_time", utcTime(settings.time));
		}
		return;
	}
	const hours = FREQUENCY_HOURS[settings.frequency];
	// Over a minute ahead, so that it has not passed when the request arrives.
	const start =
		settings.time ??
		new Date((Math.floor(now.getTime() / MINUTE) + 2) * MINUTE);
	const end = new Date(start.getTime() + (settings.windowDays - 1) * DAY);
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
