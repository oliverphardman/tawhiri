import {
	DEFAULT_SETTINGS,
	type LaunchSettings,
	type Profile,
	type Frequency,
	type WindowDays,
} from "../prediction/settings.ts";
import type { Site } from "../sites/siteRepository.ts";
import type { TimeZone } from "../time/timeZone.ts";
import type { Position } from "../prediction/geography.ts";
import { acceptPastedCoordinates } from "./coordinatePaste.ts";
import { byId, create } from "./dom.ts";
import type { Mode } from "./modeTabs.ts";
import type { PointPicker } from "./pointPicker.ts";
import { ProviderPicker } from "./providerPicker.ts";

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
	private readonly frequency = byId<HTMLSelectElement>("frequency");
	private readonly window = byId<HTMLSelectElement>("window");
	private readonly pointSeconds = byId<HTMLInputElement>("point-seconds");
	readonly providers = new ProviderPicker();
	private readonly submit = byId<HTMLButtonElement>("run");
	/** Null launches now. */
	private launchTime: Date | null = null;
	private sites: readonly Site[] = [];
	private edited = () => {};
	private mode: Mode = "simple";
	private readonly submitters: Record<Mode, () => void> = {
		simple: () => {},
		advanced: () => {},
	};

	constructor(private readonly zone: TimeZone) {
		this.profile.addEventListener("change", () => this.showProfileFields());
		acceptPastedCoordinates(this.latitude, this.longitude);
		for (const input of [this.date, this.time]) {
			input.addEventListener("input", () => {
				this.launchTime = zone.instant(this.date.value, this.time.value);
			});
			input.addEventListener("blur", () => {
				if (input.value === "") {
					this.setTime(null);
				}
			});
		}
		this.form.addEventListener("submit", (event) => {
			event.preventDefault();
			if (this.providers.reportValidity()) {
				this.submitters[this.mode]();
			}
		});
		this.setTime(null);
		this.showProfileFields();
	}

	/** Adds a toggle beside the fields that sets the launch position from clicks on the map. */
	addPicker(picker: PointPicker, picked: (position: Position) => void): void {
		const toggle = picker.toggle([this.latitude, this.longitude], picked);
		this.longitude.closest(".field-row")?.append(toggle);
	}

	setMode(mode: Mode): void {
		this.mode = mode;
	}

	/** Called when the simple form is submitted. */
	onSubmit(listener: () => void): void {
		this.submitters.simple = listener;
	}

	/** Called when the plan finder is submitted. */
	onAdvancedSubmit(listener: () => void): void {
		this.submitters.advanced = listener;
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

	/** Called when the user changes any launch value. */
	onEdit(listener: () => void): void {
		this.edited = listener;
		const simpleOnly = () => {
			if (this.mode === "simple") {
				listener();
			}
		};
		this.form.addEventListener("change", simpleOnly);
		this.pointSeconds.addEventListener("change", simpleOnly);
	}

	setSites(sites: readonly Site[]): void {
		this.sites = sites;
		this.site.replaceChildren(
			...sites.map((site, index) =>
				create("option", { value: String(index), textContent: site.name }),
			),
			create("option", { value: "", textContent: "Other" }),
		);
		this.selectSiteAtPosition();
	}

	private selectSiteAtPosition(): void {
		const { latitude, longitude } = this.read();
		const current = this.sites.findIndex(
			(site) => site.latitude === latitude && site.longitude === longitude,
		);
		this.site.value = current < 0 ? "" : String(current);
	}

	setPosition(
		latitude: number,
		longitude: number,
		altitude: number | null,
	): void {
		this.latitude.value = String(latitude);
		this.longitude.value = String(longitude);
		this.altitude.value = altitude === null ? "" : String(altitude);
		this.edited();
	}

	/** Moves to a place that is not one of the listed sites, at ground level. */
	moveTo(latitude: number, longitude: number): void {
		this.site.value = "";
		this.setPosition(latitude, longitude, null);
	}

	setFlight(
		ascentRate: number,
		burstAltitude: number,
		descentRate: number | null,
	): void {
		this.ascentRate.value = ascentRate.toFixed(2);
		this.targetAltitude.value = burstAltitude.toFixed(0);
		if (descentRate !== null) {
			this.descentRate.value = descentRate.toFixed(2);
		}
		this.edited();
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
			[this.frequency, settings.frequency],
			[this.window, settings.windowDays],
			[this.pointSeconds, settings.pointSeconds],
		] as const;
		for (const [field, value] of fields) {
			if (value !== undefined) {
				field.value =
					value === null || Number.isNaN(value) ? "" : String(value);
			}
		}
		this.selectSiteAtPosition();
		if (settings.providers) {
			this.providers.set(settings.providers);
		}
		if (settings.individual !== undefined) {
			this.providers.setIndividual(settings.individual);
		}
		if (settings.time !== undefined) {
			this.setTime(settings.time);
		}
		this.showProfileFields();
	}

	read(): LaunchSettings {
		return {
			latitude: this.latitude.valueAsNumber,
			longitude: this.longitude.valueAsNumber,
			altitude: this.altitude.value === "" ? null : this.altitude.valueAsNumber,
			time: this.launchTime,
			ascentRate: this.ascentRate.valueAsNumber,
			targetAltitude: this.targetAltitude.valueAsNumber,
			descentRate: this.descentRate.valueAsNumber,
			profile: this.profile.value as Profile,
			frequency: this.frequency.value as Frequency,
			windowDays: Number(this.window.value) as WindowDays,
			...this.providers.value,
			pointSeconds: this.pointSeconds.valueAsNumber,
		};
	}

	/** Outlines the fields for these settings until each is changed. */
	markInvalid(settings: readonly (keyof LaunchSettings)[]): void {
		for (const field of Object.values(this.checkedFields()).flat()) {
			field.removeAttribute("aria-invalid");
		}
		for (const field of settings.flatMap((name) => this.fieldsOf(name))) {
			field.setAttribute("aria-invalid", "true");
			const clear = () => field.removeAttribute("aria-invalid");
			field.addEventListener("input", clear, { once: true });
			field.addEventListener("change", clear, { once: true });
		}
	}

	private fieldsOf(name: keyof LaunchSettings): HTMLElement[] {
		return this.checkedFields()[name] ?? [];
	}

	private checkedFields(): Partial<
		Record<keyof LaunchSettings, HTMLElement[]>
	> {
		return {
			latitude: [this.latitude],
			longitude: [this.longitude],
			altitude: [this.altitude],
			time: [this.date, this.time],
			ascentRate: [this.ascentRate],
			targetAltitude: [this.targetAltitude],
			descentRate: [this.descentRate],
			pointSeconds: [this.pointSeconds],
		};
	}

	/** Called when any field of the form is edited, in either mode. */
	onInput(listener: () => void): void {
		this.form.addEventListener("input", listener);
		this.form.addEventListener("change", listener);
	}

	/** Dims the run button, without disabling it, when running would change nothing. */
	setRedundant(redundant: boolean): void {
		this.submit.classList.toggle("redundant", redundant);
		if (redundant) {
			this.submit.setAttribute("aria-disabled", "true");
			this.submit.title = "Nothing has changed since the last run";
		} else {
			this.submit.removeAttribute("aria-disabled");
			this.submit.removeAttribute("title");
		}
	}

	setBusy(busy: boolean): void {
		this.submit.disabled = busy;
		this.submit.classList.toggle("busy", busy);
	}

	setTime(time: Date | null): void {
		this.launchTime = time;
		this.showTime();
	}

	/** Shows the launch time, again after the time zone changes. */
	showTime(): void {
		const shown = this.launchTime ?? new Date();
		if (Number.isNaN(shown.getTime())) {
			return;
		}
		const { date, time } = this.zone.wallClock(shown);
		this.date.value = date;
		this.time.value = time;
		byId("time-zone-name").textContent = this.zone.abbreviation(shown);
	}

	private showProfileFields(): void {
		const profile = this.profile.value as Profile;
		byId("target-altitude-field").hidden = profile === "reverse";
		byId("descent-rate-field").hidden = profile !== "standard";
		byId("target-altitude-label").textContent =
			profile === "float" ? "Float (m)" : "Burst (m)";
		this.altitude.placeholder = profile === "reverse" ? "seen at" : "Ground";
		if (profile !== "standard") {
			this.frequency.value = DEFAULT_SETTINGS.frequency;
			this.window.value = String(DEFAULT_SETTINGS.windowDays);
		}
		this.frequency.disabled = profile !== "standard";
		this.window.disabled = profile !== "standard";
	}
}
