import type { Mode } from "./modeTabs.ts";

interface Rerunnable {
	isRedundant(): Promise<boolean>;
}

/** Dims the run button while running the current mode would repeat the last run. */
export class RunAvailability {
	private latestCheck = 0;

	constructor(
		private readonly form: { setRedundant(redundant: boolean): void },
		private readonly tabs: { readonly mode: Mode },
		private readonly apps: Record<Mode, Rerunnable>,
	) {}

	async refresh(): Promise<void> {
		const check = ++this.latestCheck;
		const redundant = await this.apps[this.tabs.mode].isRedundant();
		if (check === this.latestCheck) {
			this.form.setRedundant(redundant);
		}
	}
}
