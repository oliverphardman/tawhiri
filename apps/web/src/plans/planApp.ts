import { ApiError, type PlanClient } from "../api/tawhiriClient.ts";
import type { PlanPatch, PlanRequest, PlanStatus } from "../api/types.ts";
import type { FlightViewer } from "../player/flightViewer.ts";
import { hasNewerForecast } from "../flights/freshness.ts";
import { InvalidSettings } from "../prediction/settings.ts";
import type { TimeZone } from "../time/timeZone.ts";
import type { LaunchForm } from "../ui/launchForm.ts";
import type { Mode } from "../ui/modeTabs.ts";
import type { PlanForm } from "../ui/planForm.ts";
import type { ResultsPanel } from "../ui/resultsPanel.ts";
import type { Toaster } from "../ui/toaster.ts";
import { draftFromRequest } from "./draftFromRequest.ts";
import { patchDraft } from "./patchDraft.ts";
import { elapsedDates, hasElapsed } from "./elapsedDates.ts";
import { buildPlanRequest } from "./planRequest.ts";
import { plannedFlights, type PlannedFlights } from "./plannedFlights.ts";

const FIRST_POLL_MILLISECONDS = 1000;
const LAST_POLL_MILLISECONDS = 5000;
const GIVE_UP_MILLISECONDS = 4 * 60_000;
const GONE = 410;
const BAD_GATEWAY = 502;

export interface PlanTiming {
	clock: () => Date;
	sleep: (milliseconds: number) => Promise<void>;
}

const REAL_TIMING: PlanTiming = {
	clock: () => new Date(),
	sleep: (milliseconds) =>
		new Promise((resolve) => setTimeout(resolve, milliseconds)),
};

/** Finds the flights that satisfy a plan's rules, and opens plans that were shared. */
export class PlanApp {
	private latestRequest = 0;
	private planned: PlannedFlights | null = null;
	private planId: string | null = null;
	private active = false;
	/** The request and forecasts behind the flights shown. */
	private shown: { request: string; datasets: Record<string, string> } | null =
		null;

	constructor(
		private readonly client: PlanClient,
		private readonly form: LaunchForm,
		private readonly plan: PlanForm,
		private readonly results: ResultsPanel,
		private readonly toaster: Toaster,
		private readonly viewer: Pick<
			FlightViewer,
			| "show"
			| "clear"
			| "setBusy"
			| "select"
			| "onShow"
			| "onSelect"
			| "onClear"
		>,
		private readonly zone: TimeZone,
		private readonly tabs: { set(mode: Mode): void },
		private readonly history: Pick<History, "replaceState">,
		private readonly timing: PlanTiming = REAL_TIMING,
	) {}

	start(): void {
		this.form.onAdvancedSubmit(() => void this.search());
		this.viewer.onShow((set) => {
			this.active = set === this.planned;
		});
		this.viewer.onClear(() => {
			this.active = false;
		});
		this.viewer.onSelect((index) => this.selected(index));
	}

	/** The plan the form describes. Throws InvalidSettings if it is not complete. */
	request(): PlanRequest {
		return buildPlanRequest(this.plan.read(), this.zone, this.timing.clock());
	}

	/** Whether searching now would only show the flights already shown. */
	async isRedundant(): Promise<boolean> {
		try {
			return await this.isShown(this.request());
		} catch (error) {
			if (error instanceof InvalidSettings) {
				return false;
			}
			throw error;
		}
	}

	async search(): Promise<void> {
		this.toaster.clear();
		if (this.flagElapsed()) {
			return;
		}
		let body;
		try {
			body = this.request();
		} catch (error) {
			if (!(error instanceof InvalidSettings)) {
				throw error;
			}
			this.toaster.fail(error.message);
			return;
		}
		if (!(await this.isShown(body))) {
			await this.run(body, null);
		}
	}

	/** Whether the request and the newest forecasts are those of the flights shown. */
	private async isShown(body: PlanRequest): Promise<boolean> {
		const shown = this.shown;
		if (!this.active || shown?.request !== JSON.stringify(body)) {
			return false;
		}
		try {
			const latest = await this.client.latestDatasets();
			return (
				this.shown === shown &&
				!hasNewerForecast(
					shown.datasets,
					latest,
					body.dataset_providers?.split(",") ?? [],
				)
			);
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			return false;
		}
	}

	/** Fills in the form from a plan, and runs it unless it has dates to update. */
	async load(request: PlanRequest, run: boolean): Promise<void> {
		this.toaster.clear();
		this.fill(request);
		if (!this.flagElapsed() && run) {
			await this.search();
		}
	}

	/** Changes only the fields a description mentions. */
	apply(patch: PlanPatch): void {
		this.toaster.clear();
		this.tabs.set("advanced");
		const now = this.timing.clock();
		this.plan.apply(patchDraft(this.plan.read(), patch, this.zone, now));
		this.planId = null;
		this.flagElapsed();
	}

	/** What a description mentions of a plan, or null after saying why there is nothing. */
	async draft(prompt: string): Promise<PlanPatch | null> {
		this.toaster.clear();
		try {
			return await this.client.draftPlan(prompt);
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			this.toaster.fail(
				error.status === BAD_GATEWAY
					? "That description could not be turned into a flight plan. Try rephrasing it."
					: error.message,
			);
			return null;
		}
	}

	/** Opens a plan from a link, showing its flights if the forecast is still current. */
	async open(planId: string, flightId: string | null): Promise<void> {
		const request = ++this.latestRequest;
		this.toaster.clear();
		this.setBusy(true);
		let replaced = false;
		try {
			const status = await this.client.plan(planId);
			this.fill(status.request);
			const finished = await this.finish(status, request);
			if (finished) {
				await this.showSet(finished, request, flightId);
			}
		} catch (error) {
			if (!(error instanceof ApiError)) {
				throw error;
			}
			replaced = error.status === GONE;
			if (!replaced) {
				this.toaster.fail(error.message);
			}
		} finally {
			if (request === this.latestRequest) {
				this.setBusy(false);
			}
		}
		if (replaced && request === this.latestRequest) {
			await this.search();
		}
	}

	private fill(request: PlanRequest): void {
		this.tabs.set("advanced");
		this.plan.apply(draftFromRequest(request, this.zone, this.timing.clock()));
		this.planId = null;
	}

	/** Highlights dates that have passed, and says whether there were any. */
	private flagElapsed(): boolean {
		const elapsed = elapsedDates(
			this.plan.read(),
			this.zone,
			this.timing.clock(),
		);
		this.plan.highlight(elapsed.fields);
		if (!hasElapsed(elapsed)) {
			return false;
		}
		this.toaster.fail(
			"Some dates have passed. Update the highlighted dates, then find flights.",
		);
		return true;
	}

	private async run(body: PlanRequest, flightId: string | null): Promise<void> {
		const request = ++this.latestRequest;
		this.results.clear();
		this.setBusy(true);
		try {
			const status = await this.client.createPlan(body);
			this.planId = status.id;
			this.writeLink(null);
			const finished = await this.finish(status, request);
			if (finished) {
				await this.showSet(finished, request, flightId, body);
			}
		} catch (error) {
			if (!(error instanceof ApiError)) {
				this.viewer.clear();
				this.toaster.fail("Something went wrong showing the flights.");
				throw error;
			}
			if (request === this.latestRequest) {
				this.viewer.clear();
				this.toaster.fail(error.message);
			}
		} finally {
			if (request === this.latestRequest) {
				this.setBusy(false);
			}
		}
	}

	/** The plan once it has stopped, or null if another search has replaced it. */
	private async finish(
		first: PlanStatus,
		request: number,
	): Promise<PlanStatus | null> {
		let status = first;
		let wait = FIRST_POLL_MILLISECONDS;
		let waited = 0;
		while (status.status === "pending" || status.status === "running") {
			if (waited > GIVE_UP_MILLISECONDS) {
				throw new ApiError("The search is taking too long. Try it again.");
			}
			await this.timing.sleep(wait);
			waited += wait;
			wait = Math.min(wait * 1.5, LAST_POLL_MILLISECONDS);
			if (request !== this.latestRequest) {
				return null;
			}
			status = await this.client.plan(first.id);
		}
		this.planId = status.id;
		return request === this.latestRequest ? status : null;
	}

	private async showSet(
		status: PlanStatus,
		request: number,
		flightId: string | null,
		body: PlanRequest | null = null,
	): Promise<void> {
		if (status.status === "failed" || !status.flight_set_id) {
			this.viewer.clear();
			this.toaster.fail(status.error ?? "That search did not finish.");
			return;
		}
		const set = await this.client.flightSet(status.flight_set_id);
		if (request !== this.latestRequest) {
			return;
		}
		const planned = plannedFlights(set, status.request);
		this.planned = planned;
		this.planId = status.id;
		this.shown = body && {
			request: JSON.stringify(body),
			datasets: set.datasets,
		};
		const matched = set.summary?.matched ?? planned.flights.length;
		if (planned.flights.length === 0) {
			this.viewer.clear();
			const searched =
				(set.summary?.launch_times ?? 0) - (set.summary?.skipped ?? 0);
			this.toaster.fail(
				`No flight satisfied the rules, from ${searched} launch times searched. ` +
					"Widen a range, or relax a rule.",
			);
		} else {
			this.viewer.show(planned);
			const index = planned.flights.findIndex(
				(flight) => flight.id === flightId,
			);
			if (index > 0) {
				this.viewer.select(index);
			}
			const shown = planned.flights.length;
			this.toaster.inform(
				shown < matched
					? `Showing ${shown} of ${matched} flights that satisfy the rules.`
					: `Found ${shown} ${shown === 1 ? "flight" : "flights"} that ${shown === 1 ? "satisfies" : "satisfy"} the rules.`,
				"found-flights",
			);
		}
		for (const warning of set.warnings) {
			this.toaster.warn(warning, { dismissable: true });
		}
	}

	private selected(index: number): void {
		const planned = this.planned;
		const prediction = planned?.predictions[index];
		if (!this.active || !prediction) {
			return;
		}
		this.results.show(prediction);
		this.writeLink(planned?.flights[index]?.id ?? null);
	}

	private writeLink(flightId: string | null): void {
		if (!this.planId) {
			return;
		}
		const link = new URLSearchParams({ plan: this.planId });
		if (flightId) {
			link.set("flight", flightId);
		}
		this.history.replaceState(null, "", `?${link}`);
	}

	private setBusy(busy: boolean): void {
		this.viewer.setBusy(busy);
		this.form.setBusy(busy);
	}
}
