import { isPosition, type Position } from "../prediction/geography.ts";
import {
	DuplicateSite,
	type Site,
	type SiteRepository,
} from "../sites/siteRepository.ts";
import { StorageFull } from "../storage/storedList.ts";
import { acceptPastedCoordinates } from "./coordinatePaste.ts";
import { byId, create } from "./dom.ts";

export interface SiteActions {
	current(): Position & { altitude: number | null };
	use(site: Site): void;
	changed(): void;
}

export class SitesDialog {
	private readonly dialog = byId<HTMLDialogElement>("sites-dialog");
	private readonly form = byId<HTMLFormElement>("site-form");
	private readonly name = byId<HTMLInputElement>("site-name");
	private readonly latitude = byId<HTMLInputElement>("site-latitude");
	private readonly longitude = byId<HTMLInputElement>("site-longitude");
	private readonly altitude = byId<HTMLInputElement>("site-altitude");
	private readonly list = byId("saved-sites");
	private readonly error = byId("site-error");
	private editing: string | null = null;

	constructor(
		private readonly repository: SiteRepository,
		private readonly actions: SiteActions,
	) {
		acceptPastedCoordinates(this.latitude, this.longitude);
		byId("edit-sites").addEventListener("click", () => {
			this.edit(null);
			this.render();
			this.dialog.showModal();
		});
		byId("cancel-site").addEventListener("click", () => this.edit(null));
		byId("copy-position").addEventListener("click", () =>
			this.fill(actions.current()),
		);
		this.form.addEventListener("submit", (event) => {
			event.preventDefault();
			this.save();
		});
	}

	private save(): void {
		const site = {
			name: this.name.value.trim(),
			latitude: this.latitude.valueAsNumber,
			longitude: this.longitude.valueAsNumber,
			altitude: this.altitude.value === "" ? null : this.altitude.valueAsNumber,
		};
		if (!site.name || !isPosition(site)) {
			this.showError("Give a name, a latitude and a longitude.");
			return;
		}
		if (this.update(() => this.repository.save(site, this.editing))) {
			this.edit(null);
		}
	}

	private edit(site: Site | null): void {
		this.editing = site?.name ?? null;
		this.error.hidden = true;
		this.form.reset();
		if (site) {
			this.name.value = site.name;
			this.fill(site);
		} else {
			this.fill(this.actions.current());
		}
		byId("save-site").textContent = site ? "Save changes" : "Add site";
		byId("cancel-site").hidden = !site;
	}

	private fill({
		latitude,
		longitude,
		altitude,
	}: Position & { altitude: number | null }): void {
		this.latitude.value = Number.isFinite(latitude) ? String(latitude) : "";
		this.longitude.value = Number.isFinite(longitude) ? String(longitude) : "";
		this.altitude.value = altitude === null ? "" : String(altitude);
	}

	private update(change: () => void): boolean {
		try {
			change();
		} catch (error) {
			if (!(error instanceof DuplicateSite || error instanceof StorageFull)) {
				throw error;
			}
			this.showError(error.message);
			return false;
		}
		this.render();
		this.actions.changed();
		return true;
	}

	private showError(message: string): void {
		this.error.textContent = message;
		this.error.hidden = false;
	}

	private render(): void {
		this.list.replaceChildren(
			...this.repository.list().map((site) => this.item(site)),
		);
	}

	private item(site: Site): HTMLLIElement {
		const button = (label: string, act: () => void) => {
			const element = create("button", { type: "button", textContent: label });
			element.addEventListener("click", act);
			return element;
		};
		return create("li", {}, [
			create("span", { textContent: site.name }),
			button("Use", () => {
				this.actions.use(site);
				this.dialog.close();
			}),
			button("Edit", () => this.edit(site)),
			button("Delete", () => {
				this.update(() => this.repository.remove(site.name));
				if (this.editing === site.name) {
					this.edit(null);
				}
			}),
		]);
	}
}
