import { beforeEach, describe, expect, it, vi } from "vitest";
import { byId } from "../src/ui/dom.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { ModeTabs } from "../src/ui/modeTabs.ts";
import { loadPage, utc } from "./page.ts";

beforeEach(loadPage);

describe("ModeTabs", () => {
	it("starts on the simple form", () => {
		const tabs = new ModeTabs();

		expect(tabs.mode).toBe("simple");
		expect(byId("panel").dataset.mode).toBe("simple");
		expect(byId("tab-simple").getAttribute("aria-selected")).toBe("true");
		expect(byId("tab-advanced").getAttribute("aria-selected")).toBe("false");
		expect(byId("run").textContent).toBe("Run prediction");
	});

	it("switches to the plan finder and back", () => {
		const tabs = new ModeTabs();
		const changed = vi.fn();
		tabs.onChange(changed);

		byId("tab-advanced").click();

		expect(tabs.mode).toBe("advanced");
		expect(byId("panel").dataset.mode).toBe("advanced");
		expect(byId("tab-advanced").getAttribute("aria-selected")).toBe("true");
		expect(byId("run").textContent).toBe("Find flights");
		expect(changed).toHaveBeenLastCalledWith("advanced");

		byId("tab-simple").click();

		expect(byId("run").textContent).toBe("Run prediction");
		expect(changed).toHaveBeenLastCalledWith("simple");
		expect(changed).toHaveBeenCalledTimes(2);
	});

	it("does not announce the tab it is already on", () => {
		const tabs = new ModeTabs();
		const changed = vi.fn();
		tabs.onChange(changed);

		byId("tab-simple").click();

		expect(changed).not.toHaveBeenCalled();
	});

	it("moves between tabs with the arrow keys", () => {
		const tabs = new ModeTabs();

		byId("tab-simple").dispatchEvent(
			new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
		);
		expect(tabs.mode).toBe("advanced");
		expect(byId("tab-simple").tabIndex).toBe(-1);

		byId("tab-advanced").dispatchEvent(
			new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
		);
		expect(tabs.mode).toBe("simple");
	});
});

describe("LaunchForm modes", () => {
	function submit(): void {
		byId<HTMLFormElement>("launch-form").dispatchEvent(
			new Event("submit", { cancelable: true }),
		);
	}

	it("submits to the listener of the tab in use", () => {
		const form = new LaunchForm(utc);
		const simple = vi.fn();
		const advanced = vi.fn();
		form.onSubmit(simple);
		form.onAdvancedSubmit(advanced);

		submit();
		expect([simple.mock.calls.length, advanced.mock.calls.length]).toEqual([
			1, 0,
		]);

		form.setMode("advanced");
		submit();
		expect([simple.mock.calls.length, advanced.mock.calls.length]).toEqual([
			1, 1,
		]);
	});

	it("leaves the simple prediction's prefetching alone while the finder is edited", () => {
		const form = new LaunchForm(utc);
		const edited = vi.fn();
		form.onEdit(edited);

		byId("latitude").dispatchEvent(new Event("change", { bubbles: true }));
		expect(edited).toHaveBeenCalledTimes(1);

		form.setMode("advanced");
		byId("latitude").dispatchEvent(new Event("change", { bubbles: true }));
		expect(edited).toHaveBeenCalledTimes(1);
	});
});
