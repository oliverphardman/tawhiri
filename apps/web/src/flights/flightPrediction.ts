import type { PredictionEntry, SetFlight } from "../api/types.ts";
import { Prediction } from "../prediction/prediction.ts";
import {
	DEFAULT_SETTINGS,
	type LaunchSettings,
} from "../prediction/settings.ts";

/** The settings a flight was predicted with. */
export function settingsOfFlight(flight: SetFlight): LaunchSettings {
	const { parameters } = flight;
	return {
		...DEFAULT_SETTINGS,
		latitude: parameters.launch_latitude ?? DEFAULT_SETTINGS.latitude,
		longitude: parameters.launch_longitude ?? DEFAULT_SETTINGS.longitude,
		altitude: parameters.launch_altitude ?? null,
		time: new Date(flight.commence_datetime),
		ascentRate: parameters.ascent_rate ?? DEFAULT_SETTINGS.ascentRate,
		targetAltitude:
			parameters.burst_altitude ??
			parameters.float_altitude ??
			DEFAULT_SETTINGS.targetAltitude,
		descentRate: parameters.descent_rate ?? DEFAULT_SETTINGS.descentRate,
		profile: flight.profile,
		providers: Object.keys(flight.datasets),
		pointSeconds:
			parameters.trajectory_prediction_interval ??
			DEFAULT_SETTINGS.pointSeconds,
	};
}

export function entryOfFlight(flight: SetFlight): PredictionEntry {
	return {
		id: flight.id,
		commence_datetime: flight.commence_datetime,
		warnings: flight.warnings,
		...(flight.trajectory && { trajectory: flight.trajectory }),
		...(flight.error && { error: flight.error }),
	};
}

/** A prediction of just this flight, which can be shown and exported. */
export function predictionOfFlight(
	flight: SetFlight,
	settings = settingsOfFlight(flight),
): Prediction {
	return Prediction.fromResponse(
		{
			params: { datasets: flight.datasets },
			output: {
				predictions: [entryOfFlight(flight)],
				attributions: flight.attributions,
			},
		},
		settings,
	);
}
