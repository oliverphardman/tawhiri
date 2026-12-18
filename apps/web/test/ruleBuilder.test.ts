import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCondition } from "../src/plans/planRequest.ts";
import { byId } from "../src/ui/dom.ts";
import type { RegionTool } from "../src/ui/regionControls.ts";
import { RuleBuilder } from "../src/ui/ruleBuilder.ts";
import { loadPage } from "./page.ts";
import { pointTool } from "./pointTool.ts";

beforeEach(loadPage);

function setUp() {
	const stop = vi.fn();
	const tool = {
		edit: vi.fn<RegionTool["edit"]>(() => stop),
	};
	const map = pointTool();
	const builder = new RuleBuilder(tool, map.picker);
	const changed = vi.fn();
	builder.onChange(changed);
	return { builder, tool, stop, changed, map };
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

function addThenCondition(): void {
	[...byId("rules").querySelectorAll("button")]
		.filter((button) => button.textContent === "Add condition")[1]
		?.click();
}

/** The nth then condition of the first rule. */
const testOf = (builder: RuleBuilder, n = 0) =>
	builder.read()[0]?.requirements[n];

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

		const addCondition = () =>
			[...byId("rules").querySelectorAll("button")].filter(
				(button) => button.textContent === "Add condition",
			);
		addCondition()[0]?.click();
		addCondition()[1]?.click();

		expect(builder.read()[0]?.conditions).toHaveLength(1);
		expect(testOf(builder, 1)).toBeDefined();
		expect(
			byId("rules").querySelectorAll('select[aria-label^="How this joins"]'),
		).toHaveLength(1);
	});

	it("joins conditions with and, until told to use or", () => {
		const { builder, changed } = setUp();
		byId("add-rule").click();
		addThenCondition();
		const [first, second] = [testOf(builder, 0), testOf(builder, 1)];
		expect(second?.join).toBe("and");
		changed.mockClear();

		choose("How this joins the condition above", "or");

		expect(second?.join).toBe("or");
		expect(first?.join).toBe("and");
		expect(changed).toHaveBeenCalledOnce();
	});

	it("makes the next condition the first, so it is joined with and", () => {
		const { builder } = setUp();
		byId("add-rule").click();
		addThenCondition();
		choose("How this joins the condition above", "or");

		[...byId("rules").querySelectorAll("button")]
			.filter((button) => button.textContent === "Remove condition")[1]
			?.click();

		expect(testOf(builder, 1)).toBeUndefined();
		expect(testOf(builder)?.join).toBe("and");
	});

	it("keeps the last then condition", () => {
		setUp();
		byId("add-rule").click();

		const removes = [...byId("rules").querySelectorAll("button")].filter(
			(button) => button.textContent === "Remove condition",
		);

		expect(removes.map((remove) => remove.disabled)).toEqual([true]);
	});

	it("reads the typed value", () => {
		const { builder, changed } = setUp();
		byId("add-rule").click();

		fill("Value", "5");

		expect(testOf(builder)?.value).toBe("5");
		expect(changed).toHaveBeenCalledTimes(2);
		expect(buildCondition(testOf(builder) as never)).toMatchObject({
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
		expect(testOf(builder)?.comparator).toBe("eq");
	});

	it("asks for two values to compare between", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		choose("Comparison", "between");
		fill("Value", "10");
		fill("Upper value", "20");

		expect(testOf(builder)).toMatchObject({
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

		expect(testOf(builder)?.reference).toEqual({
			type: "point",
			latitude: "51.5",
			longitude: "-0.1",
		});
	});

	it("asks for a circle or an area for position", () => {
		const { builder } = setUp();
		byId("add-rule").click();
		choose("Parameter", "position");

		expect(testOf(builder)?.comparator).toBe("inside");
		fill("Maximum distance in km", "25");
		choose("Centre of the circle", "point");
		fill("Latitude of the centre", "50");

		expect(testOf(builder)?.region).toMatchObject({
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

		expect(testOf(builder)?.region).toEqual({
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

		expect(testOf(builder)?.region).toEqual({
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

	it("measures proximity to a chosen kind of place", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		choose("Parameter", "proximity");
		expect(testOf(builder)).toMatchObject({
			parameter: "proximity",
			comparator: "lte",
			target: "airport",
		});
		expect(
			[
				...byId("rules").querySelectorAll<HTMLOptionElement>(
					'select[aria-label="Proximity to"] option',
				),
			].map((option) => option.textContent),
		).toEqual([
			"airports",
			"busy airports",
			"lakes and rivers",
			"lakes, rivers and oceans",
			"military bases",
			"buildings over 150 m",
		]);

		choose("Proximity to", "military_base");
		choose("Comparison", "gte");
		expect(testOf(builder)).toMatchObject({
			comparator: "gte",
			target: "military_base",
		});
	});

	it("names a stage", () => {
		const { builder } = setUp();
		byId("add-rule").click();

		choose("Parameter", "stage");
		expect(testOf(builder)).toMatchObject({
			parameter: "stage",
			comparator: "lte",
			value: "ascent",
		});
		expect(
			[
				...byId("rules").querySelectorAll<HTMLOptionElement>(
					'select[aria-label="Value"] option',
				),
			].map((option) => option.value),
		).toEqual(["ascent", "float", "descent"]);

		choose("Value", "descent");
		expect(testOf(builder)?.value).toBe("descent");
		expect(
			[
				...byId("rules").querySelectorAll<HTMLOptionElement>(
					'select[aria-label="Comparison"] option',
				),
			].map((option) => option.value),
		).not.toContain("between");
	});

	it("asks how often a then condition must hold, but not an if condition", () => {
		const { builder } = setUp();
		byId("add-rule").click();
		[...byId("rules").querySelectorAll("button")]
			.filter((button) => button.textContent === "Add condition")[0]
			?.click();

		expect(
			byId("rules").querySelectorAll(
				'select[aria-label="How often it must hold"]',
			),
		).toHaveLength(1);
		expect(testOf(builder)?.quantifier).toBe("all");

		choose("How often it must hold", "any");

		expect(testOf(builder)?.quantifier).toBe("any");
	});

	it("compares a position with a point by compass direction", () => {
		const { builder } = setUp();
		byId("add-rule").click();
		choose("Parameter", "position");

		choose("Comparison", "north_of");
		fill("Latitude of the point", "51.5");
		fill("Longitude of the point", "-0.1");

		expect(testOf(builder)).toMatchObject({
			comparator: "north_of",
			point: { type: "point", latitude: "51.5", longitude: "-0.1" },
		});
	});

	it("compares a position with a stage of the flight instead of a point", () => {
		const { builder } = setUp();
		byId("add-rule").click();
		choose("Parameter", "position");
		choose("Comparison", "east_of");

		choose("Compared with", "launch");

		expect(testOf(builder)?.point).toEqual({
			type: "launch",
		});
		expect(
			byId("rules").querySelector('input[aria-label="Latitude of the point"]'),
		).toBeNull();
	});

	describe("picking a position on the map", () => {
		function pointCondition() {
			const set = setUp();
			byId("add-rule").click();
			choose("Parameter", "position");
			choose("Comparison", "north_of");
			return set;
		}

		const toggle = () =>
			byId("rules").querySelector<HTMLButtonElement>("button.pick");

		it("fills the latitude and longitude of the point from a click", () => {
			const { builder, map } = pointCondition();

			toggle()?.click();
			map.click({ latitude: 51.50074, longitude: -0.12463 });

			expect(
				byId("rules").querySelector<HTMLInputElement>(
					'input[aria-label="Latitude of the point"]',
				)?.value,
			).toBe("51.5007");
			expect(testOf(builder)?.point).toEqual({
				type: "point",
				latitude: "51.5007",
				longitude: "-0.1246",
			});
		});

		it("marks the fields while it waits for a click", () => {
			const { map } = pointCondition();

			toggle()?.click();

			expect(map.picking).toBe(true);
			expect(toggle()?.getAttribute("aria-pressed")).toBe("true");
			expect(
				[...byId("rules").querySelectorAll("input.picking")].map((input) =>
					input.getAttribute("aria-label"),
				),
			).toEqual(["Latitude of the point", "Longitude of the point"]);
		});

		it("stops when the toggle is pressed again, or when Escape is", () => {
			const { map } = pointCondition();
			toggle()?.click();
			toggle()?.click();
			expect(map.picking).toBe(false);
			expect(byId("rules").querySelector(".picking")).toBeNull();

			toggle()?.click();
			document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

			expect(map.picking).toBe(false);
			expect(toggle()?.getAttribute("aria-pressed")).toBe("false");
		});

		it("stops when the rules are drawn again", () => {
			const { map } = pointCondition();
			toggle()?.click();

			choose("Comparison", "south_of");

			expect(map.picking).toBe(false);
		});

		it("fills the point that a distance is measured from", () => {
			const { builder, map } = setUp();
			byId("add-rule").click();
			choose("Measured from", "point");

			toggle()?.click();
			map.click({ latitude: 50, longitude: 1 });

			expect(testOf(builder)?.reference).toEqual({
				type: "point",
				latitude: "50.0000",
				longitude: "1.0000",
			});
		});

		it("fills the centre of a circle", () => {
			const { builder, map } = setUp();
			byId("add-rule").click();
			choose("Parameter", "position");
			choose("Centre of the circle", "point");

			toggle()?.click();
			map.click({ latitude: 49, longitude: 2 });

			expect(testOf(builder)?.region).toMatchObject({
				center: { type: "point", latitude: "49.0000", longitude: "2.0000" },
			});
		});

		it("stops drawing an area when picking starts, and the reverse", () => {
			const { map, stop } = setUp();
			byId("add-rule").click();
			choose("Parameter", "position");
			choose("Kind of region", "polygon");
			const draw = () =>
				[...byId("rules").querySelectorAll("button")].find(
					(button) => button.textContent === "Draw on map",
				);
			draw()?.click();
			expect(stop).not.toHaveBeenCalled();

			map.picker.toggle([], () => {}).click();
			expect(stop).toHaveBeenCalledOnce();

			expect(map.picking).toBe(true);

			draw()?.click();
			expect(map.picking).toBe(false);
		});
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
