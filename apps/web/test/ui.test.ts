import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedFlights } from "../src/flights/savedFlights.ts";
import { PreferenceStore } from "../src/preferences/preferences.ts";
import { SiteRepository } from "../src/sites/siteRepository.ts";
import { TimeZone } from "../src/time/timeZone.ts";
import { BurstDialog } from "../src/ui/burstDialog.ts";
import { byId, create } from "../src/ui/dom.ts";
import { FlightsDialog } from "../src/ui/flightsDialog.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { mapInsets } from "../src/ui/layout.ts";
import { bindOptionsDialog } from "../src/ui/optionsDialog.ts";
import { SitesDialog } from "../src/ui/sitesDialog.ts";
import { click, input, loadPage, paste, type, utc } from "./page.ts";
import { pointTool } from "./pointTool.ts";

beforeEach(loadPage);

const providerBox = (name: string) =>
	byId("providers").querySelector<HTMLInputElement>(`[value="${name}"]`);

describe("LaunchForm", () => {
	it("picks the launch position from the map when its toggle is pressed", () => {
		const form = new LaunchForm(utc);
		const map = pointTool();
		const picked = vi.fn();

		form.addPicker(map.picker, picked);
		const toggle = byId("latitude")
			.closest(".field-row")
			?.querySelector<HTMLButtonElement>("button.pick");
		toggle?.click();
		map.click({ latitude: 51.5, longitude: -0.1 });

		expect(picked).toHaveBeenCalledWith({ latitude: 51.5, longitude: -0.1 });
		expect(byId("latitude").classList.contains("picking")).toBe(false);
		expect(byId("longitude").classList.contains("picking")).toBe(false);
	});

	it("launches now until a time is typed, and again once it is cleared", () => {
		const form = new LaunchForm(utc);
		expect(form.read().time).toBeNull();
		type("date", "2026-05-02");
		type("time", "09:30");
		expect(form.read().time?.toISOString()).toBe("2026-05-02T09:30:00.000Z");
		input("time").value = "";
		input("time").dispatchEvent(new Event("blur"));
		expect(form.read().time).toBeNull();
		expect(input("time").value).not.toBe("");
	});

	it("reads and shows times in the chosen zone", () => {
		let name = "Europe/London";
		const form = new LaunchForm(new TimeZone(() => name));
		type("date", "2026-05-02");
		type("time", "09:30");
		expect(form.read().time?.toISOString()).toBe("2026-05-02T08:30:00.000Z");
		name = "Asia/Kolkata";
		form.showTime();
		expect(input("time").value).toBe("14:00");
		expect(form.read().time?.toISOString()).toBe("2026-05-02T08:30:00.000Z");
	});

	it("splits coordinates pasted into either box", () => {
		const form = new LaunchForm(utc);
		const changed = vi.fn();
		form.onPositionChange(changed);
		expect(paste("longitude", "@51.4661533,-0.9822075,18.27z")).toBe(false);
		expect(form.read()).toMatchObject({
			latitude: 51.4661533,
			longitude: -0.9822075,
		});
		expect(changed).toHaveBeenCalledTimes(1);
		expect(paste("latitude", "52.5")).toBe(true);
	});

	it("shows the fields each profile needs", () => {
		const form = new LaunchForm(utc);
		form.apply({ frequency: "6_hour", windowDays: 3 });
		form.apply({ profile: "reverse" });
		expect(byId("target-altitude-field").hidden).toBe(true);
		expect(byId("descent-rate-field").hidden).toBe(true);
		expect(form.read()).toMatchObject({ frequency: "daily", windowDays: 1 });
		expect(byId<HTMLSelectElement>("frequency").disabled).toBe(true);
	});

	it("fills in a chosen site", () => {
		const form = new LaunchForm(utc);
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

	it("selects the site an applied position matches, or Other", () => {
		const form = new LaunchForm(utc);
		form.setSites([{ name: "Field", latitude: 5, longitude: 6, altitude: 70 }]);

		form.apply({ latitude: 5, longitude: 6 });
		expect(input("site").value).toBe("0");

		form.apply({ latitude: 7, longitude: 8 });
		expect(input("site").value).toBe("");
	});

	it("clears what a flight leaves unset", () => {
		const form = new LaunchForm(utc);
		form.apply({ altitude: 5, providers: ["ecmwf"], pointSeconds: 30 });
		form.apply({ altitude: null, providers: [], pointSeconds: 60 });
		expect(form.read()).toMatchObject({ altitude: null, providers: [] });
	});

	it("combines every provider by default", () => {
		const form = new LaunchForm(utc);
		for (const name of ["noaa", "ecmwf", "metoffice"]) {
			expect(providerBox(name)?.checked).toBe(true);
		}
		expect(input("combined").checked).toBe(true);
		expect(form.read()).toMatchObject({ providers: [], individual: false });
	});

	it("names the providers when some are left out or predicted apart", () => {
		const form = new LaunchForm(utc);
		input("individual").click();
		expect(form.read()).toMatchObject({
			providers: ["noaa", "ecmwf", "metoffice"],
			individual: true,
		});
		providerBox("metoffice")?.click();
		input("combined").click();
		expect(form.read()).toMatchObject({
			providers: ["noaa", "ecmwf"],
			individual: false,
		});
	});

	it("offers no mode for one provider", () => {
		const form = new LaunchForm(utc);
		input("individual").click();
		providerBox("noaa")?.click();
		providerBox("ecmwf")?.click();
		expect(input("combined").disabled).toBe(true);
		expect(input("individual").disabled).toBe(true);
		expect(providerBox("metoffice")?.disabled).toBe(false);
		expect(form.read()).toMatchObject({
			providers: ["metoffice"],
			individual: false,
		});
		providerBox("noaa")?.click();
		expect(input("individual").disabled).toBe(false);
		expect(form.read().individual).toBe(true);
	});

	it("runs only once a provider is chosen", () => {
		const form = new LaunchForm(utc);
		const submitted = vi.fn();
		form.onSubmit(submitted);
		for (const name of ["noaa", "ecmwf", "metoffice"]) {
			providerBox(name)?.click();
		}
		byId("run").click();
		expect(submitted).not.toHaveBeenCalled();
		expect(providerBox("noaa")?.validationMessage).toBe(
			"Choose at least one provider.",
		);
		providerBox("ecmwf")?.click();
		byId("run").click();
		expect(submitted).toHaveBeenCalledOnce();
	});

	it("keeps a linked forecast choice once the datasets load", () => {
		const form = new LaunchForm(utc);
		form.apply({ providers: ["gem"] });
		form.providers.setDatasets([]);
		expect(form.read().providers).toEqual(["gem"]);
	});
});

describe("SitesDialog", () => {
	function setUp() {
		const repository = new SiteRepository(window.localStorage);
		const actions = {
			current: () => ({ latitude: 1, longitude: 2, altitude: null }),
			use: vi.fn(),
			changed: vi.fn(),
		};
		new SitesDialog(repository, actions);
		byId("edit-sites").click();
		return { repository, actions };
	}

	const add = (name: string) => {
		input("site-name").value = name;
		byId<HTMLFormElement>("site-form").requestSubmit();
	};

	it("splits pasted coordinates", () => {
		setUp();
		paste("site-latitude", "51.5, -1.25");
		expect(input("site-latitude").value).toBe("51.5");
		expect(input("site-longitude").value).toBe("-1.25");
	});

	it("creates, uses, edits and deletes sites", () => {
		const { repository, actions } = setUp();
		add("<b>Field</b>");
		expect(byId("saved-sites").querySelector("b")).toBeNull();
		click("saved-sites", "Use");
		expect(actions.use).toHaveBeenCalledWith(repository.list()[0]);
		click("saved-sites", "Edit");
		input("site-latitude").value = "3";
		add("Hill");
		expect(repository.list()).toEqual([
			{ name: "Hill", latitude: 3, longitude: 2, altitude: null },
		]);
		click("saved-sites", "Delete");
		expect(repository.list()).toEqual([]);
		expect(actions.changed).toHaveBeenCalledTimes(3);
	});

	it("explains a name already taken and a missing position", () => {
		const { repository } = setUp();
		add("Field");
		add("Field");
		expect(byId("site-error").textContent).toContain("already");
		input("site-latitude").value = "";
		add("Other");
		expect(byId("site-error").textContent).toContain("latitude");
		expect(repository.list()).toHaveLength(1);
	});
});

describe("FlightsDialog", () => {
	it("saves the flight on show, then runs and deletes it", () => {
		const flight = {
			name: "Test",
			link: "launch_latitude=1&launch_longitude=2&dataset_providers=noaa",
		};
		const stored = [flight];
		const flights = {
			list: () => stored,
			save: vi.fn(),
			remove: vi.fn(() => stored.pop()),
		};
		const actions = { current: vi.fn(() => ({}) as never), run: vi.fn() };
		new FlightsDialog(flights as unknown as SavedFlights, actions, utc);
		byId("open-flights").click();
		expect(byId("saved-flights").textContent).toContain("NOAA GFS");
		input("flight-name").value = "New";
		byId<HTMLFormElement>("flight-form").requestSubmit();
		expect(flights.save).toHaveBeenCalledWith("New", {});
		click("saved-flights", "Run");
		expect(actions.run).toHaveBeenCalledWith(flight);
		click("saved-flights", "Delete");
		expect(byId("saved-flights").textContent).toBe("");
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
		expect(apply.mock.calls[0]?.[2]).toBeNull();
	});

	it("hands over the descent rate of the chosen parachute", () => {
		const apply = vi.fn();
		new BurstDialog(apply);
		byId("open-burst").click();
		byId<HTMLSelectElement>("parachute").value = "r48";
		byId("burst-form").dispatchEvent(new Event("input", { bubbles: true }));
		expect(byId("burst-result").textContent).toContain(
			"Descent rate at sea level: 5.11 m/s",
		);
		byId("use-burst").click();
		expect(apply.mock.calls[0]?.[2]).toBeCloseTo(5.11, 2);
	});

	it("explains an impossible target", () => {
		new BurstDialog(vi.fn());
		type("payload", "1");
		expect(byId("burst-result").textContent).toContain("payload");
		expect(byId<HTMLButtonElement>("use-burst").disabled).toBe(true);
	});
});

describe("options and panel", () => {
	it("remembers each option", () => {
		const preferences = new PreferenceStore(window.localStorage, false);
		const changed = vi.fn();
		bindOptionsDialog(preferences, changed);
		input("option-follow").click();
		expect(preferences.get("follow")).toBe(true);
		type("time-zone", "Asia/Tokyo", "change");
		expect(preferences.get("timeZone")).toBe("Asia/Tokyo");
		type("time-zone", "", "change");
		expect(preferences.get("timeZone")).toBeNull();
		expect(changed).toHaveBeenCalledTimes(3);
	});

	it("brings hidden notices back", () => {
		const preferences = new PreferenceStore(window.localStorage, false);
		preferences.set("mutedNotices", ["stale-forecast"]);
		bindOptionsDialog(preferences, vi.fn());
		const reset = byId<HTMLButtonElement>("reset-notices");
		byId("open-options").click();
		expect(reset.disabled).toBe(false);
		reset.click();
		expect(preferences.get("mutedNotices")).toEqual([]);
		expect(reset.disabled).toBe(true);
	});

	it.each([
		["dark", "dark"],
		["light", "light"],
		["system", "light dark"],
	])("applies the %s theme and remembers it", (theme, colorScheme) => {
		const preferences = new PreferenceStore(window.localStorage, false);
		bindOptionsDialog(preferences, vi.fn());
		type("theme", theme, "change");
		expect(preferences.get("theme")).toBe(theme);
		expect(document.documentElement.style.colorScheme).toBe(colorScheme);
	});

	it("starts in the theme that was chosen last time", () => {
		const earlier = new PreferenceStore(window.localStorage, false);
		earlier.set("theme", "dark");
		bindOptionsDialog(new PreferenceStore(window.localStorage, false), vi.fn());
		expect(input("theme").value).toBe("dark");
		expect(document.documentElement.style.colorScheme).toBe("dark");
	});

	it("links to the source in a new tab", () => {
		const link = byId<HTMLAnchorElement>("open-github");
		expect(link.href).toBe("https://github.com/oliverphardman/tawhiri");
		expect(link.target).toBe("_blank");
		expect(link.rel).toContain("noopener");
		expect(link.getAttribute("aria-label")).toBe("Source code on GitHub");
	});

	const box = (left: number, width: number, height: number) =>
		({
			left,
			width,
			height,
			right: left + width,
			top: 0,
			bottom: height,
		}) as DOMRect;

	it.each([
		[box(0, 300, 800), { left: 300, right: 0, top: 0, bottom: 100 }],
		[box(0, 300, 60), { left: 0, right: 0, top: 0, bottom: 100 }],
		[box(0, 1200, 300), { left: 0, right: 0, top: 100, bottom: 300 }],
	])("keeps flights clear of a panel at %o", (panel, insets) => {
		expect(mapInsets(box(0, 1200, 800), panel, box(0, 800, 100))).toEqual(
			insets,
		);
	});
});

describe("mapInsets with the flight list", () => {
	const box = (left: number, width: number, height: number) =>
		({ left, width, height, right: left + width }) as DOMRect;
	const map = box(0, 1200, 800);
	const panel = box(0, 300, 800);
	const dock = box(0, 800, 100);

	it("keeps flights clear of a list that is open", () => {
		expect(mapInsets(map, panel, dock, box(960, 240, 700))).toMatchObject({
			left: 300,
			right: 240,
		});
	});

	it("ignores a list that is hidden", () => {
		expect(mapInsets(map, panel, dock, box(0, 0, 0)).right).toBe(0);
		expect(mapInsets(map, panel, dock).right).toBe(0);
	});

	it("ignores a list that has slid off the map", () => {
		expect(mapInsets(map, panel, dock, box(1200, 240, 700)).right).toBe(0);
	});
});

it("never parses text as HTML", () => {
	const element = create("p", {}, ["<img src=x>"]);
	expect(element.children).toHaveLength(0);
});
