import { ApiError, type PredictionClient } from "../api/tawhiriClient.ts";
import type { PredictionResponse } from "../api/types.ts";
import { PROVIDER_NAMES, providerLabel } from "./providers.ts";
import { predictionQuery } from "./query.ts";
import type { LaunchSettings } from "./settings.ts";

export interface ProviderQuery {
	/** Null averages the providers. */
	provider: string | null;
	query: URLSearchParams;
}

export interface Fetched {
	response: PredictionResponse;
	/** Why any provider is missing from the response. */
	failures: string[];
}

export function providerQueries(
	settings: LaunchSettings,
	now: Date,
): ProviderQuery[] {
	if (!settings.individual) {
		return [{ provider: null, query: predictionQuery(settings, now) }];
	}
	const names = settings.providers.length ? settings.providers : PROVIDER_NAMES;
	return names.map((provider) => ({
		provider,
		query: predictionQuery({ ...settings, providers: [provider] }, now),
	}));
}

export async function fetchPredictions(
	client: PredictionClient,
	queries: readonly ProviderQuery[],
): Promise<Fetched> {
	const [first] = queries;
	if (first && first.provider === null) {
		return { response: await client.predict(first.query), failures: [] };
	}
	const results = await Promise.allSettled(
		queries.map(({ query }) => client.predict(query)),
	);
	const succeeded: [string, PredictionResponse][] = [];
	const failures: string[] = [];
	results.forEach((result, index) => {
		const provider = queries[index]?.provider as string;
		if (result.status === "fulfilled") {
			succeeded.push([provider, result.value]);
		} else if (result.reason instanceof ApiError) {
			failures.push(`${providerLabel(provider)}: ${result.reason.message}`);
		} else {
			throw result.reason;
		}
	});
	if (succeeded.length === 0) {
		throw new ApiError(failures.join(" "));
	}
	return { response: merge(succeeded), failures };
}

/** One response, with each prediction marked with its provider. */
function merge(
	responses: readonly [string, PredictionResponse][],
): PredictionResponse {
	return {
		params: {
			datasets: Object.assign(
				{},
				...responses.map(([, response]) => response.params?.datasets),
			),
		},
		output: {
			predictions: responses.flatMap(([provider, response]) =>
				response.output.predictions.map((entry) => ({ ...entry, provider })),
			),
			attributions: [
				...new Set(
					responses.flatMap(([, response]) => response.output.attributions),
				),
			],
		},
	};
}
