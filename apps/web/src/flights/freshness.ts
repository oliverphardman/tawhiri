import type { ForecastDataset } from "../api/types.ts";

export function hasNewerForecast(
	used: Readonly<Record<string, string>>,
	latest: readonly ForecastDataset[],
	providers: readonly string[],
): boolean {
	return latest
		.filter(
			({ provider }) => providers.length === 0 || providers.includes(provider),
		)
		.some(({ provider, dataset }) => {
			const run = used[provider];
			return run === undefined || Date.parse(dataset) > Date.parse(run);
		});
}
