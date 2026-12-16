export interface TrajectoryPoint {
	datetime: string;
	latitude: number;
	longitude: number;
	altitude: number;
}

export interface PredictionEntry {
	commence_datetime: string;
	trajectory?: { apex?: number | null; points: TrajectoryPoint[] };
	error?: { title: string; detail: string };
	warnings: string[];
}

export interface PredictionResponse {
	output: {
		predictions: PredictionEntry[];
		attributions: string[];
	};
}

export interface ForecastDataset {
	provider: string;
	dataset: string;
	forecast_start: string;
	forecast_end: string;
	stale: boolean;
}

export interface Problem {
	detail: string;
	errors?: { parameter: string; message: string }[] | null;
}
