import type {
	FlightSetResponse,
	ForecastDataset,
	PlanPatch,
	PlanRequest,
	PlanStatus,
	PredictionResponse,
	SetFlight,
	Problem,
} from "./types.ts";

export class ApiError extends Error {
	override name = "ApiError";
	/** Of the response, if there was one. */
	readonly status: number | undefined;

	constructor(message: string, options?: ErrorOptions & { status?: number }) {
		super(message, options);
		this.status = options?.status;
	}
}

export type PredictionClient = Pick<
	TawhiriClient,
	"predict" | "latestDatasets" | "flight"
>;

export type PlanClient = Pick<
	TawhiriClient,
	| "createPlan"
	| "draftPlan"
	| "plan"
	| "flightSet"
	| "flight"
	| "latestDatasets"
>;

export class TawhiriClient {
	constructor(
		private readonly baseUrl: string,
		private readonly fetcher: typeof fetch,
	) {}

	predict(query: URLSearchParams): Promise<PredictionResponse> {
		return this.get(`/predictions?${query}`);
	}

	plan(id: string): Promise<PlanStatus> {
		return this.get(`/plans/${encodeURIComponent(id)}`);
	}

	flightSet(id: string): Promise<FlightSetResponse> {
		return this.get(`/flight-sets/${encodeURIComponent(id)}`);
	}

	flight(id: string): Promise<SetFlight> {
		return this.get(`/flights/${encodeURIComponent(id)}`);
	}

	/** Starts the search, which the plan's status then reports on. */
	async createPlan(plan: PlanRequest): Promise<PlanStatus> {
		const body = JSON.stringify(plan);
		return this.request("/plans", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...(await payloadHash(body)),
			},
			body,
		});
	}

	/** The parts of a plan that a description of a flight mentions. */
	async draftPlan(prompt: string): Promise<PlanPatch> {
		const body = JSON.stringify({ prompt });
		return this.request("/plan-drafts", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...(await payloadHash(body)),
			},
			body,
		});
	}

	async latestDatasets(): Promise<ForecastDataset[]> {
		const response = await this.get<{ datasets: ForecastDataset[] }>(
			"/datasets/latest",
		);
		return response.datasets;
	}

	private get<T>(path: string): Promise<T> {
		return this.request(path);
	}

	private async request<T>(path: string, init?: RequestInit): Promise<T> {
		let response: Response;
		try {
			response = init
				? await this.fetcher(this.baseUrl + path, init)
				: await this.fetcher(this.baseUrl + path);
		} catch (cause) {
			throw new ApiError(
				"The prediction service could not be reached. Check your connection and try again.",
				{
					cause,
				},
			);
		}
		if (!response.ok) {
			throw new ApiError(await describeFailure(response), {
				status: response.status,
			});
		}
		return (await response.json()) as T;
	}
}

/** CloudFront needs the hash of a request body to sign it for the Lambda function URL. */
async function payloadHash(body: string): Promise<Record<string, string>> {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) {
		return {};
	}
	const digest = await subtle.digest("SHA-256", new TextEncoder().encode(body));
	const hex = [...new Uint8Array(digest)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
	return { "x-amz-content-sha256": hex };
}

async function describeFailure(response: Response): Promise<string> {
	if (response.status === 429 || response.status === 403) {
		return "Too many requests. Please wait a few minutes and try again.";
	}
	if (response.status >= 500) {
		return "The prediction service ran into a problem. Please try again in a moment.";
	}
	try {
		const problem = (await response.json()) as Problem;
		const parameters = problem.errors?.map(
			(error) => `${error.parameter}: ${error.message}`,
		);
		return [problem.detail, ...(parameters ?? [])].join(" ");
	} catch {
		return `The prediction service could not handle that request (HTTP ${response.status}).`;
	}
}
