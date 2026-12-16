import type { Position } from "../prediction/geography.ts";
import type { Site, SiteRepository } from "../sites/siteRepository.ts";
import { byId, create } from "./dom.ts";

/** Saves the current launch position and removes saved ones. */
export class SitesDialog {
	private readonly dialog = byId<HTMLDialogElement>("sites-dialog");
	private readonly name = byId<HTMLInputElement>("site-name");
	private readonly list = byId("saved-sites");

	constructor(
		private readonly repository: SiteRepository,
		current: () => Position & { altitude: number | null },
		private readonly changed: () => void,
	) {
		byId("edit-sites").addEventListener("click", () => {
			this.render();
			this.dialog.showModal();
		});
		byId("save-site-form").addEventListener("submit", (event) => {
			event.preventDefault();
			const { latitude, longitude, altitude } = current();
			const name = this.name.value.trim();
			if (name && Number.isFinite(latitude) && Number.isFinite(longitude)) {
				this.update(() =>
					this.repository.save({ name, latitude, longitude, altitude }),
				);
				this.name.value = "";
			}
		});
	}

	private update(change: () => void): void {
		change();
		this.render();
		this.changed();
	}

	private render(): void {
		this.list.replaceChildren(
			...this.repository.list().map((site) => this.item(site)),
		);
	}

	private item(site: Site): HTMLLIElement {
		const remove = create("button", { type: "button", textContent: "Delete" });
		remove.addEventListener("click", () =>
			this.update(() => this.repository.remove(site.name)),
		);
		return create("li", {}, [
			create("span", { textContent: site.name }),
			remove,
		]);
	}
}
