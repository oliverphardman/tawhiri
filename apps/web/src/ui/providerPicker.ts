import type { ForecastDataset } from "../api/types.ts";
import { PROVIDER_NAMES, providerLabel } from "../prediction/providers.ts";
import type { LaunchSettings } from "../prediction/settings.ts";
import { byId, create } from "./dom.ts";

export class ProviderPicker {
	private readonly combined = byId<HTMLInputElement>("combined");
	private readonly individual = byId<HTMLInputElement>("individual");
	private readonly list = byId("providers");
	private names = PROVIDER_NAMES;

	constructor() {
		this.render(this.names);
		this.list.addEventListener("change", () => this.enforceChoices());
	}

	/** Every provider combined is left unnamed, so that any without data is skipped. */
	get value(): Pick<LaunchSettings, "providers" | "individual"> {
		const checked = this.checked;
		const individual = this.individual.checked && checked.length > 1;
		const all = checked.length === this.names.length;
		return { providers: all && !individual ? [] : checked, individual };
	}

	/** No providers means all of them. */
	set(providers: readonly string[]): void {
		this.add(providers);
		this.render(providers.length ? providers : this.names);
	}

	setIndividual(individual: boolean): void {
		(individual ? this.individual : this.combined).checked = true;
	}

	reportValidity(): boolean {
		return this.list.querySelector("input")?.reportValidity() ?? true;
	}

	setDatasets(datasets: readonly ForecastDataset[]): void {
		const checked = this.checked;
		const all = checked.length === this.names.length;
		this.add(datasets.map((dataset) => dataset.provider));
		this.render(all ? this.names : checked);
	}

	private get checked(): string[] {
		return [
			...this.list.querySelectorAll<HTMLInputElement>("input:checked"),
		].map((input) => input.value);
	}

	private add(names: readonly string[]): void {
		this.names = [...new Set([...this.names, ...names])];
	}

	private render(checked: readonly string[]): void {
		this.list.replaceChildren(
			...this.names.map((name) =>
				create("label", { className: "check" }, [
					create("input", {
						type: "checkbox",
						value: name,
						checked: checked.includes(name),
					}),
					providerLabel(name),
				]),
			),
		);
		this.enforceChoices();
	}

	/** Requires a provider to run, and offers a mode only between several. */
	private enforceChoices(): void {
		const count = this.checked.length;
		this.list
			.querySelector("input")
			?.setCustomValidity(count ? "" : "Choose at least one provider.");
		this.combined.disabled = this.individual.disabled = count < 2;
	}
}
