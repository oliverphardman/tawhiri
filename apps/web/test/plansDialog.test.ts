import { beforeEach, describe, expect, it, vi } from "vitest";
import { SavedPlans } from "../src/plans/savedPlans.ts";
import { parsePlan } from "../src/plans/planFile.ts";
import { InvalidSettings } from "../src/prediction/settings.ts";
import { byId } from "../src/ui/dom.ts";
import { PlansDialog, type PlanActions } from "../src/ui/plansDialog.ts";
import { click, loadPage, type } from "./page.ts";
import { planRequest } from "./plans.ts";

beforeEach(loadPage);

function setUp(current: PlanActions["current"] = () => planRequest()) {
	const actions = {
		current: vi.fn(current),
		use: vi.fn<PlanActions["use"]>(),
	};
	const plans = new SavedPlans(window.localStorage);
	new PlansDialog(plans, actions);
	return { actions, plans };
}

const open = () => byId("open-plans").click();
const save = (name: string) => {
	type("plan-name", name);
	byId<HTMLFormElement>("plan-form").dispatchEvent(
		new Event("submit", { cancelable: true }),
	);
};
const names = () =>
	[...byId("saved-plans").querySelectorAll("strong")].map((n) => n.textContent);
const error = () =>
	byId("plan-error").hidden ? null : byId("plan-error").textContent;

async function importFile(contents: string): Promise<void> {
	const input = byId<HTMLInputElement>("import-plan");
	const file = new File([contents], "plan.json", { type: "application/json" });
	Object.defineProperty(input, "files", { value: [file], configurable: true });
	input.dispatchEvent(new Event("change"));
	await vi.waitFor(() => expect(error() !== undefined).toBe(true));
	await new Promise((resolve) => setTimeout(resolve));
}

describe("PlansDialog", () => {
	it("saves the plan on the form under a name", () => {
		const { plans } = setUp();
		open();

		save("  Morning  ");

		expect(plans.list()).toEqual([{ name: "Morning", request: planRequest() }]);
		expect(names()).toEqual(["Morning"]);
		expect(byId<HTMLInputElement>("plan-name").value).toBe("");
		expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalled();
	});

	it("does not save without a name", () => {
		const { plans } = setUp();
		save("   ");
		expect(plans.list()).toEqual([]);
	});

	it("says what is wrong with a plan that cannot be saved", () => {
		const { plans } = setUp(() => {
			throw new InvalidSettings("Ascent rate must be a number.");
		});
		open();

		save("Morning");

		expect(plans.list()).toEqual([]);
		expect(error()).toBe("Ascent rate must be a number.");
	});

	it("lists the plans already saved when it is opened", () => {
		const { plans } = setUp();
		plans.save({ name: "Evening", request: planRequest() });

		open();

		expect(names()).toEqual(["Evening"]);
	});

	it("loads a plan into the form without running it", () => {
		const { actions, plans } = setUp();
		plans.save({ name: "Evening", request: planRequest() });
		open();

		click("saved-plans", "Load");

		expect(actions.use).toHaveBeenCalledWith(planRequest(), false);
		expect(HTMLDialogElement.prototype.close).toHaveBeenCalled();
	});

	it("runs a plan", () => {
		const { actions, plans } = setUp();
		plans.save({ name: "Evening", request: planRequest() });
		open();

		click("saved-plans", "Run");

		expect(actions.use).toHaveBeenCalledWith(planRequest(), true);
	});

	it("deletes a plan", () => {
		const { plans } = setUp();
		plans.save({ name: "Evening", request: planRequest() });
		open();

		click("saved-plans", "Delete");

		expect(plans.list()).toEqual([]);
		expect(names()).toEqual([]);
	});

	it("exports the plan on the form as a file", async () => {
		setUp();
		const files: Blob[] = [];
		URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
			files.push(blob as Blob);
			return "blob:plan";
		});
		URL.revokeObjectURL = vi.fn();
		const names: string[] = [];
		vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
			this: HTMLAnchorElement,
		) {
			names.push(this.download);
		});

		byId("export-plan").click();

		expect(names).toEqual(["tawhiri_plan.json"]);
		expect(parsePlan(await (files[0] as Blob).text())).toEqual(planRequest());
	});

	it("will not export a plan that is incomplete", () => {
		setUp(() => {
			throw new InvalidSettings("Rule 1 needs a then condition.");
		});
		URL.createObjectURL = vi.fn(() => "blob:plan");
		open();

		byId("export-plan").click();

		expect(URL.createObjectURL).not.toHaveBeenCalled();
		expect(error()).toBe("Rule 1 needs a then condition.");
	});

	it("opens the file chooser to import a plan", () => {
		setUp();
		const chooser = vi.spyOn(byId("import-plan"), "click");

		byId("import-plan-button").click();

		expect(chooser).toHaveBeenCalled();
	});

	it("fills in the form from an imported file", async () => {
		const { actions } = setUp();
		open();

		await importFile(JSON.stringify(planRequest({ ascent_rate: 7 })));

		expect(actions.use).toHaveBeenCalledWith(
			planRequest({ ascent_rate: 7 }),
			false,
		);
		expect(error()).toBeNull();
	});

	it("says when an imported file is not a plan", async () => {
		const { actions } = setUp();
		open();

		await importFile('{"hello":"world"}');

		expect(actions.use).not.toHaveBeenCalled();
		expect(error()).toBe("That file does not hold a flight plan.");
	});
});
