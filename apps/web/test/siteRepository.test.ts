import { beforeEach, describe, expect, it } from "vitest";
import { SiteRepository } from "../src/sites/siteRepository.ts";

const site = { name: "Field", latitude: 52, longitude: 0, altitude: null };

describe("SiteRepository", () => {
	const repository = new SiteRepository(window.localStorage);
	beforeEach(() => window.localStorage.clear());

	it("saves, replaces and removes sites", () => {
		repository.save(site);
		repository.save({ ...site, latitude: 53 });
		expect(repository.list()).toEqual([{ ...site, latitude: 53 }]);
		repository.remove("Field");
		expect(repository.list()).toEqual([]);
	});

	it.each(["not json", "{}", '[{"name":1}]', "[null]"])(
		"ignores stored %s",
		(stored) => {
			window.localStorage.setItem("tawhiri.sites", stored);
			expect(repository.list()).toEqual([]);
		},
	);
});
