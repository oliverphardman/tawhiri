import {
	DEFAULT_POINT_SECONDS,
	DEFAULT_SETTINGS,
	PROFILES,
	REPEAT_HOURS,
	type LaunchSettings,
} from "./settings.ts";

// The parameter names and values of the original predictor, so its links still work.
export function toPermalink(settings: LaunchSettings): URLSearchParams {
	const link = new URLSearchParams({
		launch_datetime: settings.time?.toISOString() ?? "now",
		launch_latitude: String(settings.latitude),
		launch_longitude: String(settings.longitude),
		ascent_rate: String(settings.ascentRate),
		profile: `${settings.profile}_profile`,
		prediction_type: settings.repeat,
	});
	if (settings.altitude !== null) {
		link.set("launch_altitude", String(settings.altitude));
	}
	if (settings.profile === "standard") {
		link.set("burst_altitude", String(settings.targetAltitude));
		link.set("descent_rate", String(settings.descentRate));
	} else if (settings.profile === "float") {
		link.set("float_altitude", String(settings.targetAltitude));
	}
	if (settings.providers.length > 0) {
		link.set("dataset_providers", settings.providers.join(","));
	}
	if (settings.individual) {
		link.set("provider_mode", "individual");
	}
	if (settings.pointSeconds !== DEFAULT_POINT_SECONDS) {
		link.set("trajectory_prediction_interval", String(settings.pointSeconds));
	}
	return link;
}

export function settingsFromLink(link: string): LaunchSettings {
	return { ...DEFAULT_SETTINGS, ...fromPermalink(new URLSearchParams(link)) };
}

/** The settings a link overrides, ignoring anything unrecognised. */
export function fromPermalink(link: URLSearchParams): Partial<LaunchSettings> {
	const settings: Partial<LaunchSettings> = {};
	const numbers = [
		["launch_latitude", "latitude"],
		["launch_longitude", "longitude"],
		["launch_altitude", "altitude"],
		["ascent_rate", "ascentRate"],
		["burst_altitude", "targetAltitude"],
		["float_altitude", "targetAltitude"],
		["descent_rate", "descentRate"],
		["trajectory_prediction_interval", "pointSeconds"],
	] as const;
	for (const [parameter, key] of numbers) {
		const value = Number.parseFloat(link.get(parameter) ?? "");
		if (Number.isFinite(value)) {
			settings[key] = value;
		}
	}
	const time = new Date(link.get("launch_datetime") ?? "");
	if (!Number.isNaN(time.getTime())) {
		settings.time = time;
	}
	const profile = PROFILES.find(
		(name) => `${name}_profile` === link.get("profile"),
	);
	if (profile) {
		settings.profile = profile;
	}
	const repeat = link.get("prediction_type");
	if (repeat && Object.hasOwn(REPEAT_HOURS, repeat)) {
		settings.repeat = repeat as LaunchSettings["repeat"];
	}
	const providers = link.get("dataset_providers");
	if (providers) {
		settings.providers = providers
			.split(",")
			.filter((name) => /^[a-z]+$/.test(name) && name !== "combined");
	}
	if (link.get("provider_mode") === "individual") {
		settings.individual = true;
	}
	return settings;
}
