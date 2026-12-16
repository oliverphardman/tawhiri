import { beforeEach, describe, expect, it, vi } from "vitest";
import page from "../index.html?raw";
import { SiteRepository } from "../src/sites/siteRepository.ts";
import { BurstDialog } from "../src/ui/burstDialog.ts";
import { byId, create } from "../src/ui/dom.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { SitesDialog } from "../src/ui/sitesDialog.ts";

const input = (id: string) => byId<HTMLInputElement>(id);

function type(id: string, value: string, event = "input") {
	input(id).value = value;
	input(id).dispatchEvent(new Event(event, { bubbles: true }));
}

beforeEach(() => {
	document.documentElement.innerHTML = page;
	window.localStorage.clear();
	// jsdom does not implement modal dialogs.
	HTMLDialogElement.prototype.showModal = vi.fn();
	HTMLDialogElement.prototype.close = vi.fn();
});

describe("LaunchForm", () => {
	it("launches now until a time is typed", () => {
		const form = new LaunchForm();
		expect(form.read().time).toBeNull();
		type("date", "2026-05-02");
		type("time", "09:30");
		expect(form.read().time?.toISOString()).toBe("2026-05-02T09:30:00.000Z");
		byId("launch-now").click();
		expect(form.read().time).toBeNull();
	});

	it("shows the fields each profile needs", () => {
		const form = new LaunchForm();
		form.apply({ repeat: "daily" });
		form.apply({ profile: "reverse" });
		expect(byId("target-altitude-field").hidden).toBe(true);
		expect(byId("descent-rate-field").hidden).toBe(true);
		expect(form.read().repeat).toBe("single");
	});

	it("fills in a chosen site", () => {
		const form = new LaunchForm();
		const changed = vi.fn();
		form.onPositionChange(changed);
		form.setSites([{ name: "Field", latitude: 5, longitude: 6, altitude: 70 }]);
		type("site", "0", "change");
		expect(form.read()).toMatchObject({
			latitude: 5,
			longitude: 6,
			altitude: 70,
		});
		type("latitude", "7", "change");
		expect(input("site").value).toBe("");
		expect(changed).toHaveBeenCalledTimes(2);
	});

	it("keeps a linked forecast choice once the datasets load", () => {
		const form = new LaunchForm();
		form.apply({ provider: "ecmwf" });
		form.setDatasets([]);
		expect(form.read().provider).toBe("ecmwf");
	});
});

describe("SitesDialog", () => {
	it("saves and deletes the current position", () => {
		const repository = new SiteRepository(window.localStorage);
		const changed = vi.fn();
		new SitesDialog(
			repository,
			() => ({ latitude: 1, longitude: 2, altitude: null }),
			changed,
		);
		input("site-name").value = "<b>Field</b>";
		byId<HTMLFormElement>("save-site-form").requestSubmit();
		expect(repository.list()).toHaveLength(1);
		expect(byId("saved-sites").querySelector("b")).toBeNull();
		byId("saved-sites").querySelector("button")?.click();
		expect(repository.list()).toEqual([]);
		expect(changed).toHaveBeenCalledTimes(2);
	});
});

describe("BurstDialog", () => {
	it("hands over the calculated flight", () => {
		const apply = vi.fn();
		new BurstDialog(apply);
		byId("open-burst").click();
		type("target-rate", "5");
		expect(input("target-burst").value).toBe("");
		expect(byId("burst-result").textContent).toContain("30532 m");
		byId("use-burst").click();
		expect(apply.mock.calls[0]?.[0]).toBeCloseTo(5, 2);
	});

	it("explains an impossible target", () => {
		new BurstDialog(vi.fn());
		type("payload", "1");
		expect(byId("burst-result").textContent).toContain("payload");
		expect(byId<HTMLButtonElement>("use-burst").disabled).toBe(true);
	});
});

it("never parses text as HTML", () => {
	const element = create("p", {}, ["<img src=x>"]);
	expect(element.children).toHaveLength(0);
});
