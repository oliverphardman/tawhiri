export class StorageFull extends Error {
	override name = "StorageFull";
}

/** A list kept as JSON in the browser, ignoring entries that are not valid. */
export class StoredList<Item> {
	constructor(
		private readonly storage: Storage,
		private readonly key: string,
		private readonly isItem: (value: unknown) => value is Item,
	) {}

	read(): Item[] {
		try {
			const items: unknown = JSON.parse(this.storage.getItem(this.key) ?? "[]");
			return Array.isArray(items) ? items.filter(this.isItem) : [];
		} catch {
			return [];
		}
	}

	write(items: readonly Item[]): void {
		try {
			this.storage.setItem(this.key, JSON.stringify(items));
		} catch (cause) {
			throw new StorageFull(
				"This browser has no room to save that. Delete something saved first.",
				{ cause },
			);
		}
	}
}
