import type { ForecastDataset } from "../api/types.ts";
import { utcDate, utcTime } from "../prediction/query.ts";
import {
	COMBINED,
	type LaunchSettings,
	type Profile,
	type Repeat,
} from "../prediction/settings.ts";
import type { Site } from "../sites/siteRepository.ts";
import { byId, create } from "./dom.ts";

const PROVIDER_LABELS: Record<string, string> = {
	noaa: "NOAA GFS",
	ecmwf: "ECMWF",
	metoffice: "Met Office",
};

export class LaunchForm {
	private readonly form = byId<HTMLFormElement>("launch-form");
	private readonly site = byId<HTMLSelectElement>("site");
	private readonly latitude = byId<HTMLInputElement>("latitude");
	private readonly longitude = byId<HTMLInputElement>("longitude");
	private readonly altitude = byId<HTMLInputElement>("altitude");
	private readonly date = byId<HTMLInputElement>("date");
	private readonly time = byId<HTMLInputElement>("time");
	private readonly ascentRate = byId<HTMLInputElement>("ascent-rate");
	private readonly targetAltitude = byId<HTMLInputElement>("target-altitude");
	private readonly descentRate = byId<HTMLInputElement>("descent-rate");
	private readonly profile = byId<HTMLSelectElement>("profile");
	private readonly repeat = byId<HTMLSelectElement>("repeat");
	private readonly provider = byId<HTMLSelectElement>("provider");
	private readonly submit = byId<HTMLButtonElement>("run");
	private launchNow = true;
	private sites: readonly Site[] = [];

	constructor() {
		this.profile.addEventListener("change", () => this.showProfileFields());
		for (const input of [this.date, this.time]) {
			input.addEventListener("input", () => (this.launchNow = false));
		}
		byId("launch-now").addEventListener("click", () => this.setTime(null));
		this.setTime(null);
		this.showProfileFields();
	}

	onSubmit(listener: () => void): void {
		this.form.addEventListener("submit", (event) => {
			event.preventDefault();
			listener();
		});
	}

	/** Called when the launch position changes, whether chosen or typed. */
	onPositionChange(listener: () => void): void {
		this.site.addEventListener("change", () => {
			const site = this.sites[Number(this.site.value)];
			if (site && this.site.value !== "") {
				this.setPosition(site.latitude, site.longitude, site.altitude);
				listener();
			}
		});
		for (const input of [this.latitude, this.longitude]) {
			input.addEventListener("change", () => {
				this.site.value = "";
				listener();
			});
		}
	}

	setSites(sites: readonly Site[]): void {
		this.sites = sites;
		this.site.replaceChildren(
			...sites.map((site, index) =>
				create("option", { value: String(index), textContent: site.name }),
			),
			create("option", { value: "", textContent: "Other" }),
		);
		const { latitude, longitude } = this.read();
		const current = sites.findIndex(
			(site) => site.latitude === latitude && site.longitude === longitude,
		);
		this.site.value = current < 0 ? "" : String(current);
	}

	setDatasets(datasets: readonly ForecastDataset[]): void {
		const selected = this.provider.value;
		const names = new Set(datasets.map((dataset) => dataset.provider));
		if (selected !== COMBINED) {
			names.add(selected);
		}
		this.provider.replaceChildren(
			create("option", { value: COMBINED, textContent: "All combined" }),
			...[...names].map((name) =>
				create("option", {
					value: name,
					textContent: PROVIDER_LABELS[name] ?? name,
				}),
			),
		);
		this.provider.value = selected;
	}

	setPosition(
		latitude: number,
		longitude: number,
		altitude: number | null,
	): void {
		this.latitude.value = String(latitude);
		this.longitude.value = String(longitude);
		this.altitude.value = altitude === null ? "" : String(altitude);
	}

	setFlight(ascentRate: number, burstAltitude: number): void {
		this.ascentRate.value = ascentRate.toFixed(2);
		this.targetAltitude.value = burstAltitude.toFixed(0);
	}

	apply(settings: Partial<LaunchSettings>): void {
		const fields = [
			[this.latitude, settings.latitude],
			[this.longitude, settings.longitude],
			[this.altitude, settings.altitude],
			[this.ascentRate, settings.ascentRate],
			[this.targetAltitude, settings.targetAltitude],
			[this.descentRate, settings.descentRate],
			[this.profile, settings.profile],
			[this.repeat, settings.repeat],
		] as const;
		for (const [field, value] of fields) {
			if (value !== undefined && value !== null) {
				field.value = String(value);
			}
		}
		if (settings.provider) {
			this.provider.add(new Option(settings.provider, settings.provider));
			this.provider.value = settings.provider;
		}
		if (settings.time) {
			this.setTime(settings.time);
		}
		this.showProfileFields();
	}

	read(): LaunchSettings {
		return {
			latitude: this.latitude.valueAsNumber,
			longitude: this.longitude.valueAsNumber,
			altitude: this.altitude.value === "" ? null : this.altitude.valueAsNumber,
			time: this.launchNow
				? null
				: new Date(`${this.date.value}T${this.time.value}Z`),
			ascentRate: this.ascentRate.valueAsNumber,
			targetAltitude: this.targetAltitude.valueAsNumber,
			descentRate: this.descentRate.valueAsNumber,
			profile: this.profile.value as Profile,
			repeat: this.repeat.value as Repeat,
			provider: this.provider.value,
		};
	}

	setBusy(busy: boolean): void {
		this.submit.disabled = busy;
		this.submit.textContent = busy ? "Predicting…" : "Run prediction";
	}

	private setTime(time: Date | null): void {
		this.launchNow = time === null;
		const shown = time ?? new Date();
		this.date.value = utcDate(shown);
		this.time.value = utcTime(shown);
	}

	private showProfileFields(): void {
		const profile = this.profile.value as Profile;
		byId("target-altitude-field").hidden = profile === "reverse";
		byId("descent-rate-field").hidden = profile !== "standard";
		byId("target-altitude-label").textContent =
			profile === "float" ? "Float altitude (m)" : "Burst altitude (m)";
		this.altitude.placeholder =
			profile === "reverse" ? "where it was seen" : "ground level";
		if (profile !== "standard") {
			this.repeat.value = "single";
		}
		this.repeat.disabled = profile !== "standard";
	}
}
