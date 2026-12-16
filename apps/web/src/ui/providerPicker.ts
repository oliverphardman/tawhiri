import type { ForecastDataset } from "../api/types.ts";
import { byId, create } from "./dom.ts";

const LABELS: Record<string, string> = {
	noaa: "NOAA GFS",
	ecmwf: "ECMWF",
	metoffice: "Met Office",
};

export function providerLabel(name: string): string {
	return LABELS[name] ?? name;
}

export class ProviderPicker {
	private readonly combined = byId<HTMLInputElement>("combined");
	private readonly list = byId("providers");
	private names = Object.keys(LABELS);

	constructor() {
		this.render([]);
		this.combined.addEventListener("change", () => this.set([]));
		this.list.addEventListener("change", () => {
			this.combined.checked = this.value.length === 0;
		});
	}

	get value(): string[] {
		return [
			...this.list.querySelectorAll<HTMLInputElement>("input:checked"),
		].map((input) => input.value);
	}

	set(providers: readonly string[]): void {
		this.add(providers);
		this.render(providers);
		this.combined.checked = providers.length === 0;
	}

	setDatasets(datasets: readonly ForecastDataset[]): void {
		const selected = this.value;
		this.add(datasets.map((dataset) => dataset.provider));
		this.render(selected);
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
	}
}
