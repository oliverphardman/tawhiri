import { StoredList } from "../storage/storedList.ts";

export interface Site {
	name: string;
	latitude: number;
	longitude: number;
	altitude: number | null;
}

export class DuplicateSite extends Error {
	override name = "DuplicateSite";
}

export class SiteRepository {
	private readonly sites: StoredList<Site>;

	constructor(storage: Storage) {
		this.sites = new StoredList(storage, "tawhiri.sites", isSite);
	}

	list(): Site[] {
		return this.sites.read();
	}

	/** Adds a site, or replaces the one saved under the previous name. */
	save(site: Site, previousName: string | null = null): void {
		const sites = this.list();
		const index = sites.findIndex((saved) => saved.name === previousName);
		if (
			sites.some((saved, other) => saved.name === site.name && other !== index)
		) {
			throw new DuplicateSite(`There is already a site called ${site.name}.`);
		}
		sites.splice(index < 0 ? sites.length : index, 1, site);
		this.sites.write(sites);
	}

	remove(name: string): void {
		this.sites.write(this.list().filter((site) => site.name !== name));
	}
}

function isSite(value: unknown): value is Site {
	const site = value as Partial<Site> | null;
	return (
		typeof site?.name === "string" &&
		Number.isFinite(site.latitude) &&
		Number.isFinite(site.longitude) &&
		(site.altitude === null || Number.isFinite(site.altitude))
	);
}
