export interface TrajectoryPoint {
	datetime: string;
	latitude: number;
	longitude: number;
	altitude: number;
}

export interface PredictionEntry {
	/** Set by this client when each provider is predicted separately. */
	provider?: string;
	commence_datetime: string;
	trajectory?: { apex?: number | null; points: TrajectoryPoint[] };
	error?: { title: string; detail: string };
	warnings: string[];
}

export interface PredictionResponse {
	/** Present when the query sets include_params. */
	params?: {
		/** The forecast run used from each provider. */
		datasets?: Record<string, string>;
	};
	output: {
		predictions: PredictionEntry[];
		attributions: string[];
	};
}

export interface ForecastDataset {
	provider: string;
	dataset: string;
	/** Asks for this data again. */
	version: string;
	forecast_start: string;
	forecast_end: string;
	stale: boolean;
}

export interface Problem {
	detail: string;
	errors?: { parameter: string; message: string }[] | null;
}
