import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type TawhiriClient } from "../src/api/tawhiriClient.ts";
import { Prefetcher } from "../src/prediction/prefetcher.ts";
import { providerQueries } from "../src/prediction/request.ts";
import type { LaunchSettings } from "../src/prediction/settings.ts";
import { entry, NOW, predictions, settings } from "./fixtures.ts";

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

function setUp(enabled = true) {
	let current = settings();
	const predict = vi.fn<TawhiriClient["predict"]>(async () =>
		predictions(entry([[0, 0]])),
	);
	const prefetcher = new Prefetcher(
		{ predict } as unknown as TawhiriClient,
		() => current,
		enabled,
	);
	const change = async (overrides: Partial<LaunchSettings>) => {
		current = { ...current, ...overrides };
		prefetcher.edited();
		await vi.runAllTimersAsync();
	};
	const run = () => {
		prefetcher.ran(current);
		return prefetcher.load(current, providerQueries(current, new Date()));
	};
	return { predict, change, run };
}

describe("Prefetcher", () => {
	it("waits for the descent rate or providers before the first run", async () => {
		const { predict, change } = setUp();
		await change({ ascentRate: 4 });
		expect(predict).not.toHaveBeenCalled();
		await change({ descentRate: 7 });
		expect(predict).toHaveBeenCalledTimes(1);
		await change({ ascentRate: 3 });
		expect(predict).toHaveBeenCalledTimes(2);
	});

	it("starts when the providers change", async () => {
		const { predict, change } = setUp();
		await change({ providers: ["noaa"] });
		expect(predict).toHaveBeenCalledTimes(1);
	});

	it("follows any value once a prediction has run", async () => {
		const { predict, change, run } = setUp();
		await run();
		await change({ ascentRate: 4 });
		expect(predict).toHaveBeenCalledTimes(2);
	});

	it.each([{ latitude: 50 }, { longitude: 1 }])(
		"waits for more than %o",
		async (half) => {
			const { predict, change, run } = setUp();
			await run();
			await change(half);
			expect(predict).toHaveBeenCalledTimes(1);
			await change({ latitude: 50, longitude: 1 });
			expect(predict).toHaveBeenCalledTimes(2);
		},
	);

	it("fetches one coordinate changed along with something else", async () => {
		const { predict, change, run } = setUp();
		await run();
		await change({ latitude: 50, ascentRate: 4 });
		expect(predict).toHaveBeenCalledTimes(2);
	});

	it("runs what it has already fetched, once", async () => {
		const { predict, change, run } = setUp();
		await change({ descentRate: 7 });
		await run();
		expect(predict).toHaveBeenCalledTimes(1);
		await run();
		expect(predict).toHaveBeenCalledTimes(2);
	});

	it("fetches again when what it has is old", async () => {
		const { predict, change, run } = setUp();
		await change({ descentRate: 7 });
		vi.advanceTimersByTime(60_000);
		await run();
		expect(predict).toHaveBeenCalledTimes(2);
	});

	it("retries a fetch that failed", async () => {
		const { predict, change, run } = setUp();
		predict.mockRejectedValueOnce(new ApiError("Busy."));
		await change({ descentRate: 7 });
		await expect(run()).resolves.toBeDefined();
		expect(predict).toHaveBeenCalledTimes(2);
	});

	it("skips settings that cannot be predicted", async () => {
		const { predict, change } = setUp();
		await change({ descentRate: Number.NaN });
		expect(predict).not.toHaveBeenCalled();
	});

	it("does nothing in the background when switched off", async () => {
		const { predict, change } = setUp(false);
		await change({ descentRate: 7 });
		expect(predict).not.toHaveBeenCalled();
	});
});
