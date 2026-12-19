import { beforeEach, describe, expect, it } from "vitest";
import { byId } from "../src/ui/dom.ts";
import { loadPage } from "./page.ts";

describe("the about dialog", () => {
	beforeEach(loadPage);

	it("shows the version the build fills in", () => {
		expect(byId("version").textContent).toBe("v%APP_VERSION%");
	});

	it("lists the forecasts available", () => {
		expect(byId("about-dialog").contains(byId("datasets"))).toBe(true);
	});

	it("names every forecast provider", () => {
		const text = byId("about-dialog").textContent ?? "";

		for (const provider of ["GFS", "IFS", "Met Office"]) {
			expect(text).toContain(provider);
		}
	});

	it("opens every link in a new tab without leaking the opener", () => {
		const links = [...byId("about-dialog").querySelectorAll("a")];

		expect(links.length).toBeGreaterThan(0);
		for (const link of links) {
			expect(link.target).toBe("_blank");
			expect(link.rel).toBe("noopener noreferrer");
		}
	});
});
