export interface TrajectoryPoint {
	datetime: string;
	latitude: number;
	longitude: number;
	altitude: number;
}

export interface PredictionEntry {
	/** Identifies the flight. Flights saved by older versions have none. */
	id?: string;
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
		/** Present when there is more than one flight. */
		flight_set_id?: string;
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

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type Stage = "launch" | "burst" | "land";

export interface ApiPoint {
	latitude: number;
	longitude: number;
}

export type ApiReference = "launch" | "burst" | "landing" | ApiPoint;

export type ApiRegion =
	| {
			shape: "circle";
			center: ApiReference;
			min_km: number;
			max_km: number;
	  }
	| { shape: "polygon"; vertices: ApiPoint[] };

export interface ApiMoment {
	stage: Stage;
	/** Seconds after the stage. */
	offset: number;
}

export type ApiWhen =
	| { kind: "relative"; start: ApiMoment; end?: ApiMoment }
	| {
			kind: "absolute";
			start_time: string;
			end_time: string;
			dates?: string[];
			weekdays?: Weekday[];
	  };

export interface ApiCondition {
	parameter: string;
	comparator: string;
	value:
		number | string | [number | string, number | string] | ApiRegion | ApiPoint;
	reference?: ApiReference;
	when?: ApiWhen;
	where?: ApiRegion;
	quantifier?: "all" | "any";
	/** How the condition combines with the one before it. */
	join?: "and" | "or";
}

export interface ApiRule {
	if: ApiCondition[];
	then: ApiCondition[];
}

/** A number, or a range for the search to choose within. */
export type Adjustable = number | { min: number; max: number };

export interface PlanRequest {
	profile: "standard" | "float";
	launch_latitude: number;
	launch_longitude: number;
	launch_altitude?: number;
	ascent_rate: Adjustable;
	burst_altitude?: Adjustable;
	descent_rate?: Adjustable;
	float_altitude?: Adjustable;
	float_duration?: Adjustable;
	window: {
		start_date?: string;
		end_date?: string;
		start_time?: string;
		end_time?: string;
		weekdays?: Weekday[];
		interval: number;
	};
	rules: ApiRule[];
	max_results: number;
	trajectory_prediction_interval: number;
	dataset_providers?: string;
}

export interface SetFlight {
	id: string;
	profile: "standard" | "float" | "reverse";
	commence_datetime: string;
	parameters: Record<string, number>;
	datasets: Record<string, string>;
	attributions: string[];
	warnings: string[];
	trajectory?: { apex?: number | null; points: TrajectoryPoint[] };
	error?: { title: string; detail: string };
	adjustment?: number;
	rules?: { applied: boolean }[];
}

export interface FlightSetResponse {
	id: string;
	plan_id?: string;
	datasets: Record<string, string>;
	attributions: string[];
	warnings: string[];
	summary?: {
		launch_times: number;
		skipped: number;
		evaluations: number;
		matched: number;
	};
	flights: SetFlight[];
}

export type PlanProgress = "pending" | "running" | "complete" | "failed";

export interface PlanStatus {
	id: string;
	status: PlanProgress;
	created: string;
	request: PlanRequest;
	flight_set_id?: string;
	error?: string;
}
