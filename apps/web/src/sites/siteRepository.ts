export interface Site {
	name: string;
	latitude: number;
	longitude: number;
	altitude: number | null;
}

const KEY = "tawhiri.sites";

/** The launch sites the user has saved in this browser. */
export class SiteRepository {
	constructor(private readonly storage: Storage) {}

	list(): Site[] {
		try {
			const sites: unknown = JSON.parse(this.storage.getItem(KEY) ?? "[]");
			return Array.isArray(sites) ? sites.filter(isSite) : [];
		} catch {
			return [];
		}
	}

	save(site: Site): void {
		const others = this.list().filter((saved) => saved.name !== site.name);
		this.write([...others, site]);
	}

	remove(name: string): void {
		this.write(this.list().filter((site) => site.name !== name));
	}

	private write(sites: Site[]): void {
		this.storage.setItem(KEY, JSON.stringify(sites));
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
