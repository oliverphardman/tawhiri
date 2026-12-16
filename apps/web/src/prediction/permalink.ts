import { PROFILES, REPEAT_HOURS, type LaunchSettings } from "./settings.ts";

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
	if (settings.provider !== "combined") {
		link.set("dataset_providers", settings.provider);
	}
	return link;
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
	const provider = link.get("dataset_providers");
	if (provider) {
		settings.provider = provider;
	}
	return settings;
}
