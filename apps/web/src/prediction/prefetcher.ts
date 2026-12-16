import type { PredictionClient } from "../api/tawhiriClient.ts";
import {
	fetchPredictions,
	providerQueries,
	type Fetched,
	type ProviderQuery,
} from "./request.ts";
import { InvalidSettings, type LaunchSettings } from "./settings.ts";

/** Set to false to fetch predictions only when they are run. */
export const PREFETCH_PREDICTIONS = true;

const DELAY_MILLISECONDS = 400;
/** A launch "now" must not be answered with an old prediction. */
const MAX_AGE_MILLISECONDS = 60_000;

interface Held {
	key: string;
	at: number;
	fetched: Promise<Fetched>;
}

/** Fetches predictions in the background, ready for when they are run. */
export class Prefetcher {
	private held: Held | null = null;
	/** The settings last fetched, or those the page opened with. */
	private baseline: LaunchSettings;
	private started = false;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private readonly client: PredictionClient,
		private readonly read: () => LaunchSettings,
		private readonly enabled = PREFETCH_PREDICTIONS,
	) {
		this.baseline = read();
	}

	rebase(): void {
		this.baseline = this.read();
	}

	edited(): void {
		if (this.enabled) {
			clearTimeout(this.timer);
			this.timer = setTimeout(() => this.prefetch(), DELAY_MILLISECONDS);
		}
	}

	ran(settings: LaunchSettings): void {
		clearTimeout(this.timer);
		this.started = true;
		this.baseline = settings;
	}

	/** The prefetched predictions if they match and are recent, else new ones. */
	load(
		settings: LaunchSettings,
		queries: readonly ProviderQuery[],
	): Promise<Fetched> {
		const held = this.held;
		this.held = null;
		return held?.key === JSON.stringify(settings) &&
			Date.now() - held.at < MAX_AGE_MILLISECONDS
			? held.fetched
			: fetchPredictions(this.client, queries);
	}

	private prefetch(): void {
		const settings = this.read();
		const changed = changedSettings(this.baseline, settings);
		this.started ||= changed.some((name) =>
			["descentRate", "providers", "individual"].includes(name),
		);
		const halfAPosition =
			changed.length === 1 &&
			(changed[0] === "latitude" || changed[0] === "longitude");
		if (!this.started || changed.length === 0 || halfAPosition) {
			return;
		}
		let queries: ProviderQuery[];
		try {
			queries = providerQueries(settings, new Date());
		} catch (error) {
			if (error instanceof InvalidSettings) {
				return;
			}
			throw error;
		}
		this.baseline = settings;
		this.hold(settings, fetchPredictions(this.client, queries));
	}

	private hold(settings: LaunchSettings, fetched: Promise<Fetched>): void {
		const held = { key: JSON.stringify(settings), at: Date.now(), fetched };
		this.held = held;
		// Running again retries anything that failed.
		const discard = () => {
			if (this.held === held) {
				this.held = null;
			}
		};
		fetched.then(({ failures }) => failures.length && discard(), discard);
	}
}

function changedSettings(
	before: LaunchSettings,
	after: LaunchSettings,
): (keyof LaunchSettings)[] {
	return (Object.keys(after) as (keyof LaunchSettings)[]).filter(
		(name) => JSON.stringify(before[name]) !== JSON.stringify(after[name]),
	);
}
