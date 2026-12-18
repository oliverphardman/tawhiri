import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCondition } from "../src/plans/planRequest.ts";
import { byId } from "../src/ui/dom.ts";
import type { RegionTool } from "../src/ui/regionControls.ts";
import { RuleBuilder } from "../src/ui/ruleBuilder.ts";
import { loadPage } from "./page.ts";

beforeEach(loadPage);

function setUp() {
	const stop = vi.fn();
	const tool = {
		edit: vi.fn<RegionTool["edit"]>(() => stop),
	};
	const builder = new RuleBuilder(tool);
	const changed = vi.fn();
	builder.onChange(changed);
	return { builder, tool, stop, changed };
}

const click = (selector: string, index = 0) =>
	(
		byId("rules").querySelectorAll<HTMLElement>(selector)[index] as HTMLElement
	).click();

function choose(label: string, value: string, index = 0): void {
	const select = byId("rules").querySelectorAll<HTMLSelectElement>(
		`select[aria-label="${label}"]`,
	)[index] as HTMLSelectElement;
	select.value = value;
	select.dispatchEvent(new Event("change", { bubbles: true }));
}

function fill(label: string, value: string, index = 0): void {
	const input = byId("rules").querySelectorAll<HTMLInputElement>(
		`input[aria-label="${label}"]`,
	)[index] as HTMLInputElement;
	input.value = value;
	input.dispatchEvent(new Event("input", { bubbles: true }));
}

const buttons = () =>
	[...byId("rules").querySelectorAll("button")].map((b) => b.textContent);

describe("RuleBuilder", () => {
	it("starts without rules and says what that means", () => {
		const { builder } = setUp();

		expect(builder.read()).toEqual([]);
		expect(byId("rules").textContent).toContain("every launch time");
	});

	it("adds a rule with one then condition, and removes it", () => {
		const { builder, changed } = setUp();

		byId("add-rule").click();

		expect(builder.read()).toHaveLength(1);
		expect(builder.read()[0]?.conditions).toHaveLength(0);
		expect(builder.read()[0]?.requirements).toHaveLength(1);
		expect(changed).toHaveBeenCalledTimes(1);
		expect(byId("rules").textContent).toContain("Rule 1");

		click("section.rule > header > button");

		expect(builder.read()).toEqual([]);
		expect(changed).toHaveBeenCalledTimes(2);
	});

	it("allows at most ten rules", () => {
		const { builder } = setUp();

		for (let count = 0; count < 12; count++) {
			if (!byId<HTMLButtonElement>("add-rule").disabled) {
				byId("add-rule").click();
			}
		}

		expect(builder.read()).toHaveLength(10);
		expect(byId<HTMLButtonElement>("add-rule").disabled).toBe(true);
	});

	it("chains conditions with and", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		const addCondition = [...byId("rules").querySelectorAll("button")].filter(
			(button) => button.textContent === "Add condition",
		);
		addCondition[0]?.click();
		[...byId("rules").querySelectorAll("button")]
			.filter((button) => button.textContent === "Add condition")[1]
			?.click();

		expect(builder.read()[0]?.conditions).toHaveLength(1);
		expect(builder.read()[0]?.requirements).toHaveLength(2);
		expect(byId("rules").querySelectorAll(".and")).toHaveLength(1);
	});

	it("keeps the last then condition", () => {
		setUp();
		byId("add-rule").click();

		const remove = [...byId("rules").querySelectorAll("button")].find(
			(button) => button.textContent === "Remove condition",
		);

		expect(remove?.disabled).toBe(true);
	});

	it("reads the typed value", () => {
		const { builder, changed } = setUp();
		byId("add-rule").click();

		fill("Value", "5");

		expect(builder.read()[0]?.requirements[0]?.value).toBe("5");
		expect(changed).toHaveBeenCalledTimes(2);
		expect(
			buildCondition(builder.read()[0]?.requirements[0] as never),
		).toMatchObject({
			parameter: "distance",
			comparator: "lte",
			value: 5,
		});
	});

	it("offers the comparisons that suit the parameter", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		choose("Parameter", "course");
		const options = [
			...(
				byId("rules").querySelector(
					'select[aria-label="Comparison"]',
				) as HTMLSelectElement
			).options,
		].map((option) => option.value);

		expect(options).toEqual(["eq", "neq", "between", "not_between"]);
		expect(builder.read()[0]?.requirements[0]?.comparator).toBe("eq");
	});

	it("asks for two values to compare between", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		choose("Comparison", "between");
		fill("Value", "10");
		fill("Upper value", "20");

		expect(builder.read()[0]?.requirements[0]).toMatchObject({
			comparator: "between",
			value: "10",
			upper: "20",
		});
	});

	it("asks for a clock time for the time of day", () => {
		setUp();
		byId("add-rule").click();

		choose("Parameter", "time_of_day");

		expect(
			byId("rules").querySelector<HTMLInputElement>('input[aria-label="Value"]')
				?.placeholder,
		).toBe("HH:MM");
	});

	it("measures distance from a chosen point", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		choose("Measured from", "point");
		fill("Latitude", "51.5");
		fill("Longitude", "-0.1");

		expect(builder.read()[0]?.requirements[0]?.reference).toEqual({
			type: "point",
			latitude: "51.5",
			longitude: "-0.1",
		});
	});

	it("asks for a circle or an area for position", () => {
		const { builder } = setUp();
		byId("add-rule").click();
		choose("Parameter", "position");

		expect(builder.read()[0]?.requirements[0]?.comparator).toBe("inside");
		fill("Maximum distance in km", "25");
		choose("Centre of the circle", "point");
		fill("Latitude of the centre", "50");

		expect(builder.read()[0]?.requirements[0]?.region).toMatchObject({
			shape: "circle",
			maxKm: "25",
			center: { type: "point", latitude: "50" },
		});
	});

	it("draws and edits an area on the map", () => {
		const { builder, tool, stop, changed } = setUp();
		byId("add-rule").click();
		choose("Parameter", "position");
		choose("Kind of region", "polygon");
		expect(buttons()).toContain("Draw on map");

		const draw = [...byId("rules").querySelectorAll("button")].find(
			(button) => button.textContent === "Draw on map",
		);
		draw?.click();
		expect(tool.edit).toHaveBeenCalledTimes(1);
		expect(draw?.textContent).toBe("Finish drawing");

		const corners = [
			{ latitude: 1, longitude: 1 },
			{ latitude: 1, longitude: 2 },
			{ latitude: 2, longitude: 2 },
		];
		tool.edit.mock.calls[0]?.[1](corners);

		expect(builder.read()[0]?.requirements[0]?.region).toEqual({
			shape: "polygon",
			vertices: corners,
		});
		expect(byId("rules").textContent).toContain("3 corners");
		expect(changed).toHaveBeenCalled();

		draw?.click();
		expect(stop).toHaveBeenCalledTimes(1);
		expect(draw?.textContent).toBe("Edit on map");
	});

	it("clears a drawn area", () => {
		const { builder, tool } = setUp();
		byId("add-rule").click();
		choose("Parameter", "position");
		choose("Kind of region", "polygon");
		const draw = [...byId("rules").querySelectorAll("button")].find(
			(button) => button.textContent === "Draw on map",
		);
		draw?.click();
		tool.edit.mock.calls[0]?.[1]([{ latitude: 1, longitude: 1 }]);

		const clear = [...byId("rules").querySelectorAll("button")].find(
			(button) => button.textContent === "Clear",
		);
		clear?.click();

		expect(builder.read()[0]?.requirements[0]?.region).toEqual({
			shape: "polygon",
			vertices: [],
		});
	});

	it("draws one area at a time", () => {
		const { tool, stop } = setUp();
		byId("add-rule").click();
		byId("add-rule").click();
		for (const index of [0, 1]) {
			choose("Parameter", "position", index);
			choose("Kind of region", "polygon", index);
		}
		const [first, second] = [
			...byId("rules").querySelectorAll("button"),
		].filter((button) => /on map$/.test(button.textContent ?? ""));

		first?.click();
		second?.click();

		expect(tool.edit).toHaveBeenCalledTimes(2);
		expect(stop).toHaveBeenCalledTimes(1);
	});

	it("limits a condition to a time and an area", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		choose("When", "between");
		choose("From stage", "burst");
		fill("Seconds after the stage", "-600");
		choose("Where", "region");
		choose("Kind of region", "circle");
		fill("Maximum distance in km", "30");
		choose("How often it must hold", "all");

		expect(builder.read()[0]?.requirements[0]).toMatchObject({
			when: {
				kind: "between",
				start: { stage: "burst", offset: "-600" },
				end: { stage: "land" },
			},
			where: { kind: "region", region: { shape: "circle", maxKm: "30" } },
			quantifier: "all",
		});
	});

	it("limits a condition to a time of day and weekdays", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		choose("When", "clock");
		fill("Start time", "10:00");
		fill("End time", "14:00");
		fill("Date, or blank for every day", "2026-05-04");
		const monday = byId("rules").querySelector<HTMLInputElement>(
			'input[type="checkbox"][value="mon"]',
		) as HTMLInputElement;
		monday.checked = true;
		monday.dispatchEvent(new Event("change", { bubbles: true }));

		expect(builder.read()[0]?.requirements[0]?.when).toEqual({
			kind: "clock",
			startTime: "10:00",
			endTime: "14:00",
			date: "2026-05-04",
			weekdays: ["mon"],
		});

		monday.checked = false;
		monday.dispatchEvent(new Event("change", { bubbles: true }));
		expect(
			(builder.read()[0]?.requirements[0]?.when as { weekdays: string[] })
				.weekdays,
		).toEqual([]);
	});

	it("opens the limits of a condition that has some", () => {
		setUp();
		byId("add-rule").click();

		expect(byId("rules").querySelector("details")?.open).toBe(true);
		choose("When", "always");
		expect(byId("rules").querySelector("details")?.open).toBe(false);
	});

	it("replaces the rules, as when a plan is restored", () => {
		const { builder, changed } = setUp();
		byId("add-rule").click();
		const rules = [...builder.read()];

		builder.set([...rules, ...rules]);

		expect(byId("rules").querySelectorAll("section.rule")).toHaveLength(2);
		expect(changed).toHaveBeenCalledTimes(2);
	});
});

describe("RuleBuilder highlighting", () => {
	function withDate() {
		const { builder } = setUp();
		byId("add-rule").click();
		const condition = builder.read()[0]?.requirements[0];
		if (!condition) {
			throw new Error("No condition.");
		}
		condition.when = {
			kind: "clock",
			startTime: "10:00",
			endTime: "11:00",
			date: "2026-01-01",
			weekdays: [],
		};
		builder.set(builder.read());
		return { builder, when: condition.when };
	}

	const dateInput = () =>
		byId("rules").querySelector<HTMLInputElement>('input[type="date"]');

	it("marks the date of a condition until it is changed", () => {
		const { builder, when } = withDate();

		builder.highlight([when]);
		expect(dateInput()?.getAttribute("aria-invalid")).toBe("true");

		if (dateInput()) {
			(dateInput() as HTMLInputElement).value = "2030-01-01";
			dateInput()?.dispatchEvent(new Event("input", { bubbles: true }));
		}
		expect(dateInput()?.hasAttribute("aria-invalid")).toBe(false);
		expect(builder.read()[0]?.requirements[0]?.when).toMatchObject({
			date: "2030-01-01",
		});
	});

	it("marks nothing when nothing is given", () => {
		const { builder, when } = withDate();
		builder.highlight([when]);

		builder.highlight([]);

		expect(dateInput()?.hasAttribute("aria-invalid")).toBe(false);
	});
});
