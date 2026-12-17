import type { PredictionResponse } from "../api/types.ts";
import { Flight } from "./flight.ts";
import type { LaunchSettings } from "./settings.ts";

export class Prediction {
	private constructor(
		readonly settings: LaunchSettings,
		readonly response: PredictionResponse,
		/** The flights that could be predicted, earliest first for each provider. */
		readonly flights: readonly Flight[],
	) {}

	static fromResponse(
		response: PredictionResponse,
		settings: LaunchSettings,
	): Prediction {
		const flights = response.output.predictions
			.map((entry) =>
				Flight.fromEntry(entry, settings.profile, settings.targetAltitude),
			)
			.filter((flight) => flight !== null);
		return new Prediction(settings, response, flights);
	}

	/** Just the flight at an index, as when only that one is exported. */
	only(index: number): Prediction {
		const flight = this.flights[index];
		const entry = this.response.output.predictions.filter(
			(candidate) => candidate.trajectory?.points.length,
		)[index];
		if (!flight || !entry) {
			return this;
		}
		const { output } = this.response;
		return new Prediction(
			this.settings,
			{ ...this.response, output: { ...output, predictions: [entry] } },
			[flight],
		);
	}

	get requested(): number {
		return this.response.output.predictions.length;
	}

	get attributions(): readonly string[] {
		return this.response.output.attributions;
	}

	get failure(): string {
		return (
			this.response.output.predictions[0]?.error?.detail ??
			"No flight could be predicted."
		);
	}

	warnings(failures: readonly string[]): string[] {
		const warnings = new Set([
			...failures,
			...this.flights.flatMap((flight) => flight.warnings),
		]);
		const missing = this.requested - this.flights.length;
		if (missing > 0) {
			const kind = this.settings.individual ? "predictions" : "launch times";
			warnings.add(
				`${missing} of ${this.requested} ${kind} could not be predicted.`,
			);
		}
		return [...warnings];
	}

	get pinnedSettings(): LaunchSettings {
		const first = this.response.output.predictions[0];
		return this.settings.time || !first
			? this.settings
			: { ...this.settings, time: new Date(first.commence_datetime) };
	}
}
