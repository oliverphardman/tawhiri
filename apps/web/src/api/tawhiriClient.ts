import type { ForecastDataset, PredictionResponse, Problem } from "./types.ts";

export class ApiError extends Error {
	override name = "ApiError";
}

export class TawhiriClient {
	constructor(
		private readonly baseUrl: string,
		private readonly fetcher: typeof fetch,
	) {}

	predict(query: URLSearchParams): Promise<PredictionResponse> {
		return this.get(`/predictions?${query}`);
	}

	async latestDatasets(): Promise<ForecastDataset[]> {
		const response = await this.get<{ datasets: ForecastDataset[] }>(
			"/datasets/latest",
		);
		return response.datasets;
	}

	private async get<T>(path: string): Promise<T> {
		let response: Response;
		try {
			response = await this.fetcher(this.baseUrl + path);
		} catch (cause) {
			throw new ApiError("The prediction service could not be reached.", {
				cause,
			});
		}
		if (!response.ok) {
			throw new ApiError(await describeFailure(response));
		}
		return (await response.json()) as T;
	}
}

async function describeFailure(response: Response): Promise<string> {
	if (response.status === 429 || response.status === 403) {
		return "Too many requests. Please wait a few minutes and try again.";
	}
	try {
		const problem = (await response.json()) as Problem;
		const parameters = problem.errors?.map(
			(error) => `${error.parameter}: ${error.message}`,
		);
		return [problem.detail, ...(parameters ?? [])].join(" ");
	} catch {
		return `The prediction service failed (HTTP ${response.status}).`;
	}
}
