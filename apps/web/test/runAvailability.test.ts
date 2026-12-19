import { beforeEach, describe, expect, it, vi } from "vitest";
import { byId } from "../src/ui/dom.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { RunAvailability } from "../src/ui/runAvailability.ts";
import { loadPage, utc } from "./page.ts";

beforeEach(loadPage);

describe("LaunchForm run button", () => {
	it("looks disabled when redundant, but can still be used", () => {
		const form = new LaunchForm(utc);
		form.setRedundant(true);
		expect(byId("run").getAttribute("aria-disabled")).toBe("true");
		expect(byId("run").classList).toContain("redundant");
		expect(byId("run").title).not.toBe("");
		expect((byId("run") as HTMLButtonElement).disabled).toBe(false);
		form.setRedundant(false);
		expect(byId("run").hasAttribute("aria-disabled")).toBe(false);
		expect(byId("run").classList).not.toContain("redundant");
		expect(byId("run").hasAttribute("title")).toBe(false);
	});

	it("is not enabled by a run finishing", () => {
		const form = new LaunchForm(utc);
		form.setRedundant(true);
		form.setBusy(true);
		form.setBusy(false);
		expect(byId("run").getAttribute("aria-disabled")).toBe("true");
	});

	it("announces edits to any field", () => {
		const form = new LaunchForm(utc);
		const edited = vi.fn();
		form.onInput(edited);
		byId("latitude").dispatchEvent(new Event("input", { bubbles: true }));
		byId("descent-rate").dispatchEvent(new Event("change", { bubbles: true }));
		expect(edited).toHaveBeenCalledTimes(2);
	});
});

describe("RunAvailability", () => {
	const setUp = (simple: boolean | Promise<boolean>, advanced = false) => {
		const form = { setRedundant: vi.fn() };
		const tabs = { mode: "simple" as "simple" | "advanced" };
		const availability = new RunAvailability(form, tabs, {
			simple: { isRedundant: () => Promise.resolve(simple) },
			advanced: { isRedundant: () => Promise.resolve(advanced) },
		});
		return { form, tabs, availability };
	};

	it("asks the app of the current mode", async () => {
		const { form, tabs, availability } = setUp(true, false);
		await availability.refresh();
		expect(form.setRedundant).toHaveBeenLastCalledWith(true);
		tabs.mode = "advanced";
		await availability.refresh();
		expect(form.setRedundant).toHaveBeenLastCalledWith(false);
	});

	it("ignores an answer that a newer check has replaced", async () => {
		const form = { setRedundant: vi.fn() };
		let answer: (redundant: boolean) => void = () => {};
		let calls = 0;
		const availability = new RunAvailability(
			form,
			{ mode: "simple" },
			{
				simple: {
					isRedundant: () =>
						++calls === 1
							? new Promise<boolean>((resolve) => {
									answer = resolve;
								})
							: Promise.resolve(false),
				},
				advanced: { isRedundant: () => Promise.resolve(false) },
			},
		);
		const stale = availability.refresh();
		await availability.refresh();
		answer(true);
		await stale;
		expect(form.setRedundant).toHaveBeenCalledTimes(1);
		expect(form.setRedundant).toHaveBeenCalledWith(false);
	});
});
