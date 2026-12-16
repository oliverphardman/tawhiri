import { beforeEach, describe, expect, it } from "vitest";
import { DuplicateSite, SiteRepository } from "../src/sites/siteRepository.ts";
import { StorageFull } from "../src/storage/storedList.ts";

const site = { name: "Field", latitude: 52, longitude: 0, altitude: null };

describe("SiteRepository", () => {
	const repository = new SiteRepository(window.localStorage);
	beforeEach(() => window.localStorage.clear());

	it("saves, replaces and removes sites", () => {
		repository.save(site);
		repository.save({ ...site, latitude: 53 }, "Field");
		expect(repository.list()).toEqual([{ ...site, latitude: 53 }]);
		repository.remove("Field");
		expect(repository.list()).toEqual([]);
	});

	it("renames a site in place but never onto another", () => {
		repository.save(site);
		repository.save({ ...site, name: "Hill" });
		repository.save({ ...site, name: "Meadow" }, "Field");
		expect(repository.list().map(({ name }) => name)).toEqual([
			"Meadow",
			"Hill",
		]);
		expect(() => repository.save({ ...site, name: "Hill" }, "Meadow")).toThrow(
			DuplicateSite,
		);
		expect(() => repository.save({ ...site, name: "Hill" })).toThrow(
			DuplicateSite,
		);
	});

	it("explains a full store", () => {
		const full = {
			getItem: () => null,
			setItem: () => {
				throw new DOMException("full", "QuotaExceededError");
			},
		} as unknown as Storage;
		expect(() => new SiteRepository(full).save(site)).toThrow(StorageFull);
	});

	it.each(["not json", "{}", '[{"name":1}]', "[null]"])(
		"ignores stored %s",
		(stored) => {
			window.localStorage.setItem("tawhiri.sites", stored);
			expect(repository.list()).toEqual([]);
		},
	);
});
