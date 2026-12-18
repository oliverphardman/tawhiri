import type { PlanRequest } from "../api/types.ts";
import { parsePlan, serialisePlan } from "../plans/planFile.ts";
import type { SavedPlan, SavedPlans } from "../plans/savedPlans.ts";
import { InvalidSettings } from "../prediction/settings.ts";
import { StorageFull } from "../storage/storedList.ts";
import { byId, create } from "./dom.ts";

export interface PlanActions {
	/** The plan the form describes. Throws InvalidSettings if it is incomplete. */
	current(): PlanRequest;
	/** Fills in the form, and runs the plan if asked. */
	use(request: PlanRequest, run: boolean): void;
}

/** Saves plans in the browser, and exports them as files or imports them again. */
export class PlansDialog {
	private readonly dialog = byId<HTMLDialogElement>("plans-dialog");
	private readonly name = byId<HTMLInputElement>("plan-name");
	private readonly list = byId("saved-plans");
	private readonly error = byId("plan-error");
	private readonly file = byId<HTMLInputElement>("import-plan");

	constructor(
		private readonly plans: SavedPlans,
		private readonly actions: PlanActions,
	) {
		byId("open-plans").addEventListener("click", () => {
			this.report(null);
			this.render();
			this.dialog.showModal();
		});
		byId("plan-form").addEventListener("submit", (event) => {
			event.preventDefault();
			this.saveCurrent();
		});
		byId("export-plan").addEventListener("click", () => this.download());
		byId("import-plan-button").addEventListener("click", () =>
			this.file.click(),
		);
		this.file.addEventListener("change", () => void this.import());
	}

	private saveCurrent(): void {
		const name = this.name.value.trim();
		if (!name) {
			return;
		}
		try {
			this.plans.save({ name, request: this.actions.current() });
		} catch (error) {
			if (error instanceof StorageFull || error instanceof InvalidSettings) {
				this.report(error.message);
				return;
			}
			throw error;
		}
		this.report(null);
		this.name.value = "";
		this.render();
	}

	private download(): void {
		let text;
		try {
			text = serialisePlan(this.actions.current());
		} catch (error) {
			if (!(error instanceof InvalidSettings)) {
				throw error;
			}
			this.report(error.message);
			return;
		}
		this.report(null);
		const href = URL.createObjectURL(
			new Blob([text], { type: "application/json" }),
		);
		create("a", { href, download: "tawhiri_plan.json" }).click();
		URL.revokeObjectURL(href);
	}

	private async import(): Promise<void> {
		const file = this.file.files?.[0];
		this.file.value = "";
		if (!file) {
			return;
		}
		try {
			const request = parsePlan(await file.text());
			this.report(null);
			this.dialog.close();
			this.actions.use(request, false);
		} catch (error) {
			if (!(error instanceof InvalidSettings)) {
				throw error;
			}
			this.report(error.message);
		}
	}

	private report(message: string | null): void {
		this.error.textContent = message ?? "";
		this.error.hidden = message === null;
	}

	private render(): void {
		this.list.replaceChildren(
			...this.plans.list().map((plan) => this.item(plan)),
		);
	}

	private item(plan: SavedPlan): HTMLLIElement {
		const use = (run: boolean) => () => {
			this.dialog.close();
			this.actions.use(plan.request, run);
		};
		const remove = create("button", { type: "button", textContent: "Delete" });
		remove.addEventListener("click", () => {
			this.plans.remove(plan.name);
			this.render();
		});
		const load = create("button", { type: "button", textContent: "Load" });
		load.addEventListener("click", use(false));
		const run = create("button", { type: "button", textContent: "Run" });
		run.addEventListener("click", use(true));
		return create("li", {}, [
			create("span", {}, [create("strong", { textContent: plan.name })]),
			load,
			run,
			remove,
		]);
	}
}
