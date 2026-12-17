import type { PlanRequest } from "../api/types.ts";
import { StoredList } from "../storage/storedList.ts";
import { isPlanRequest } from "./planFile.ts";

export interface SavedPlan {
	name: string;
	request: PlanRequest;
}

/** Plans kept in the browser, as the requests that the API runs. */
export class SavedPlans {
	private readonly plans: StoredList<SavedPlan>;

	constructor(storage: Storage) {
		this.plans = new StoredList(storage, "tawhiri.plans", isSavedPlan);
	}

	list(): SavedPlan[] {
		return this.plans.read();
	}

	/** Adds a plan, replacing any saved under the same name. */
	save(plan: SavedPlan): void {
		const plans = this.list();
		const index = plans.findIndex((saved) => saved.name === plan.name);
		plans.splice(index < 0 ? plans.length : index, 1, plan);
		this.plans.write(plans);
	}

	remove(name: string): void {
		this.plans.write(this.list().filter((plan) => plan.name !== name));
	}
}

function isSavedPlan(value: unknown): value is SavedPlan {
	const plan = value as Partial<SavedPlan> | null;
	return typeof plan?.name === "string" && isPlanRequest(plan.request);
}
