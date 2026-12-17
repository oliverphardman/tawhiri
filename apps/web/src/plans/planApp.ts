import { ApiError, type PlanClient } from "../api/tawhiriClient.ts";
import type { PlanResponse } from "../api/types.ts";
import type { FlightViewer } from "../player/flightViewer.ts";
import { InvalidSettings } from "../prediction/settings.ts";
import type { TimeZone } from "../time/timeZone.ts";
import type { LaunchForm } from "../ui/launchForm.ts";
import type { PlanForm } from "../ui/planForm.ts";
import type { ResultsPanel } from "../ui/resultsPanel.ts";
import type { Toaster } from "../ui/toaster.ts";
import { buildPlanRequest } from "./planRequest.ts";
import { plannedFlights } from "./plannedFlights.ts";

/** Finds the flights that satisfy a plan's rules. */
export class PlanApp {
	private latestRequest = 0;

	constructor(
		private readonly client: PlanClient,
		private readonly form: LaunchForm,
		private readonly plan: PlanForm,
		private readonly results: ResultsPanel,
		private readonly toaster: Toaster,
		private readonly viewer: Pick<FlightViewer, "show" | "clear" | "setBusy">,
		private readonly zone: TimeZone,
		private readonly clock: () => Date = () => new Date(),
	) {}

	start(): void {
		this.form.onAdvancedSubmit(() => void this.search());
	}

	async search(): Promise<void> {
		const request = ++this.latestRequest;
		this.toaster.clear();
		let body;
		try {
			body = buildPlanRequest(this.plan.read(), this.zone, this.clock());
		} catch (error) {
			if (!(error instanceof InvalidSettings)) {
				throw error;
			}
			this.toaster.fail(error.message);
			return;
		}
		this.results.clear();
		this.viewer.setBusy(true);
		this.form.setBusy(true);
		try {
			const response = await this.client.searchPlans(body);
			if (request === this.latestRequest) {
				this.show(response, plannedFlights(response, body));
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
				this.form.setBusy(false);
				this.viewer.setBusy(false);
			}
		}
	}

	private show(
		response: PlanResponse,
		planned: ReturnType<typeof plannedFlights>,
	): void {
		const { summary } = response;
		if (planned.flights.length === 0) {
			this.viewer.clear();
			this.toaster.fail(
				`No flight satisfied the rules, from ${summary.launch_times - summary.skipped} ` +
					"launch times searched. Widen a range, or relax a rule.",
			);
		} else {
			this.viewer.show(planned);
			const shown = planned.flights.length;
			this.toaster.inform(
				shown < summary.matched
					? `Showing ${shown} of ${summary.matched} flights that satisfy the rules.`
					: `Found ${shown} ${shown === 1 ? "flight" : "flights"} that ${shown === 1 ? "satisfies" : "satisfy"} the rules.`,
			);
		}
		for (const warning of response.warnings) {
			this.toaster.warn(warning, { dismissable: false });
		}
	}
}
