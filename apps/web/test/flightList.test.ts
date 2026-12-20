import { beforeEach, describe, expect, it, vi } from "vitest";
import { TimeZone } from "../src/time/timeZone.ts";
import { FlightList } from "../src/ui/flightList.ts";
import { byId } from "../src/ui/dom.ts";
import { plannedFlights } from "../src/plans/plannedFlights.ts";
import { Prediction } from "../src/prediction/prediction.ts";
import { entry, predictions, settings } from "./fixtures.ts";
import { planFlight, planRequest, planResponse } from "./plans.ts";
import { loadPage, utc } from "./page.ts";

beforeEach(() => {
	loadPage();
	Element.prototype.scrollIntoView = vi.fn();
});

const rows = () => [...byId("flight-rows").querySelectorAll("li button")];

function setUp() {
	const actions = {
		select: vi.fn<(index: number) => void>(),
		clear: vi.fn<() => void>(),
	};
	const list = new FlightList(utc, actions);
	return { list, actions };
}

function planned(...hours: number[]) {
	return plannedFlights(
		planResponse(...hours.map((hour) => planFlight(hour))),
		planRequest(),
	);
}

function press(key: string, target: Element): KeyboardEvent {
	const event = new KeyboardEvent("keydown", {
		key,
		bubbles: true,
		cancelable: true,
	});
	target.dispatchEvent(event);
	return event;
}

describe("FlightList", () => {
	it("selects the neighbouring flight with the up and down keys", () => {
		const { list, actions } = setUp();
		list.show(planned(0, 1, 2));
		const [first, second, third] = rows() as HTMLElement[];

		first?.focus();
		const down = press("ArrowDown", first as Element);
		expect(actions.select).toHaveBeenLastCalledWith(1);
		expect(document.activeElement).toBe(second);
		expect(down.defaultPrevented).toBe(true);

		press("ArrowDown", second as Element);
		expect(actions.select).toHaveBeenLastCalledWith(2);
		expect(document.activeElement).toBe(third);

		press("ArrowUp", third as Element);
		expect(actions.select).toHaveBeenLastCalledWith(1);
		expect(document.activeElement).toBe(second);
	});

	it("gives a flight's row the keyboard, so that the arrow keys step from it", () => {
		const { list, actions } = setUp();
		list.show(planned(0, 1, 2));
		const [, second, third] = rows() as HTMLElement[];

		list.focus(1);
		expect(document.activeElement).toBe(second);
		press("ArrowDown", second as Element);

		expect(actions.select).toHaveBeenLastCalledWith(2);
		expect(document.activeElement).toBe(third);
	});

	it("has nothing to focus for a flight that is not listed", () => {
		const { list } = setUp();
		list.show(planned(0, 1));

		expect(() => list.focus(5)).not.toThrow();
	});

	it("stays on the first and last flights, and ignores other keys", () => {
		const { list, actions } = setUp();
		list.show(planned(0, 1));
		const [first, last] = rows() as HTMLElement[];

		press("ArrowUp", first as Element);
		press("ArrowDown", last as Element);
		press("Enter", first as Element);

		expect(actions.select).not.toHaveBeenCalled();
	});

	it("is hidden until there are flights to choose between", () => {
		const { list } = setUp();
		expect(byId("flight-list").hidden).toBe(true);

		list.show(
			Prediction.fromResponse(
				predictions(
					entry([
						[0, 0],
						[1, 0],
					]),
				),
				settings(),
			),
		);

		expect(byId("flight-list").hidden).toBe(true);
	});

	it("lists the flights of a prediction, with where they land and how long they take", () => {
		const { list } = setUp();
		const flight = entry(
			[
				[0, 0],
				[1, 30_000],
				[2, 0],
			],
			1,
		);

		list.show(Prediction.fromResponse(predictions(flight, flight), settings()));

		expect(byId("flight-list").hidden).toBe(false);
		expect(byId("flight-count").textContent).toBe("2 flights");
		expect(rows()).toHaveLength(2);
		expect(rows()[0]?.textContent).toContain("1 May, 10:15");
		expect(rows()[0]?.textContent).toMatch(/Lands 1\d\d\.\d km E · 2 h 00 min/);
	});

	it("names the provider of each flight", () => {
		const { list } = setUp();
		const flight = entry(
			[
				[0, 0],
				[1, 30_000],
			],
			1,
		);

		list.show(
			Prediction.fromResponse(
				predictions(
					{ ...flight, provider: "noaa" },
					{ ...flight, provider: "ecmwf" },
				),
				settings(),
			),
		);

		expect(
			rows().map((row) => row.querySelector(".provider")?.textContent),
		).toEqual(["NOAA GFS", "ECMWF"]);
	});

	it("shows a single planned flight, with what the search chose", () => {
		const { list } = setUp();

		list.show(planned(0));

		expect(byId("flight-list").hidden).toBe(false);
		expect(byId("flight-count").textContent).toBe("1 flight");
		expect(rows()[0]?.querySelector(".note")?.textContent).toBe(
			"Descent 7.3 m/s",
		);
	});

	it("selects the flight that is clicked", () => {
		const { list, actions } = setUp();
		list.show(planned(0, 2, 4));

		(rows()[2]?.querySelector(".launch") as HTMLElement).click();

		expect(actions.select).toHaveBeenCalledWith(2);
	});

	it("marks the selected flight", () => {
		const { list } = setUp();
		list.show(planned(0, 2));
		expect(rows()[0]?.getAttribute("aria-current")).toBe("true");

		list.select(1);

		expect(rows().map((row) => row.getAttribute("aria-current"))).toEqual([
			"false",
			"true",
		]);
		expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
	});

	it("slides away and back, keeping the map's controls clear while open", () => {
		const { list } = setUp();
		list.show(planned(0, 2));
		expect(document.body.classList.contains("has-flight-list")).toBe(true);

		byId("toggle-flight-list").click();
		expect(byId("flight-list").classList.contains("collapsed")).toBe(true);
		expect(byId("toggle-flight-list").getAttribute("aria-label")).toBe(
			"Show flights",
		);
		expect(document.body.classList.contains("has-flight-list")).toBe(false);

		byId("toggle-flight-list").click();
		expect(byId("flight-list").classList.contains("collapsed")).toBe(false);
		expect(document.body.classList.contains("has-flight-list")).toBe(true);
	});

	it("opens again for each new set of flights", () => {
		const { list } = setUp();
		list.show(planned(0, 2));
		byId("toggle-flight-list").click();

		list.show(planned(0, 3));

		expect(byId("flight-list").classList.contains("collapsed")).toBe(false);
	});

	it("goes away when cleared", () => {
		const { list } = setUp();
		list.show(planned(0, 2));

		list.clear();

		expect(byId("flight-list").hidden).toBe(true);
		expect(rows()).toHaveLength(0);
		expect(document.body.classList.contains("has-flight-list")).toBe(false);
	});

	it("asks for the flights to be cleared from the trash button", () => {
		const { list, actions } = setUp();
		list.show(planned(0, 1));

		byId("clear-flights").click();

		expect(actions.clear).toHaveBeenCalledTimes(1);
	});

	it("writes the times again for another time zone", () => {
		let zone = "UTC";
		const list = new FlightList(new TimeZone(() => zone), {
			select: vi.fn(),
			clear: vi.fn(),
		});
		list.show(planned(0, 2));
		expect(rows()[0]?.textContent).toContain("10:15");

		zone = "Asia/Kolkata";
		list.refresh();

		expect(rows()[0]?.textContent).toContain("15:45");
	});

	describe("sorting", () => {
		const order = (value?: string) => {
			const field = byId<HTMLSelectElement>("flight-order");
			if (value) {
				field.value = value;
				field.dispatchEvent(new Event("change"));
			}
		};
		const launches = () =>
			rows().map((row) => row.querySelector(".launch")?.textContent);

		function peaking(hour: number, burst: number, longitude: number) {
			return planFlight(hour, {
				trajectory: {
					apex: 1,
					points: [0, 1, 2].map((step) => ({
						datetime: new Date(
							Date.parse(planFlight(hour).commence_datetime) + step * 3_600_000,
						).toISOString(),
						latitude: 52,
						longitude: (longitude * step) / 2,
						altitude: step === 1 ? burst : 100,
					})),
				},
			});
		}

		const varied = () =>
			plannedFlights(
				planResponse(
					peaking(0, 20_000, 3),
					peaking(1, 30_000, 1),
					peaking(2, 10_000, 2),
				),
				planRequest(),
			);

		it("starts with the sort options hidden, ordered by commence time", () => {
			const { list } = setUp();
			list.show(varied());

			expect(byId("flight-order").hidden).toBe(true);
			expect(byId("flight-order").getAttribute("aria-label")).toBe(
				"Sort flights by",
			);
			expect(byId<HTMLSelectElement>("flight-order").value).toBe(
				"commenced:asc",
			);
			expect(rows().map((row) => (row as HTMLElement).dataset.index)).toEqual([
				"0",
				"1",
				"2",
			]);
		});

		it("shows and hides the options with the sort button", () => {
			const { list } = setUp();
			list.show(varied());
			const button = byId("sort-flights");

			button.click();
			expect(byId("flight-order").hidden).toBe(false);
			expect(button.getAttribute("aria-expanded")).toBe("true");

			button.click();
			expect(byId("flight-order").hidden).toBe(true);
			expect(button.getAttribute("aria-expanded")).toBe("false");
		});

		it.each([
			["commenced:desc", ["2", "1", "0"]],
			["displacement:asc", ["1", "2", "0"]],
			["displacement:desc", ["0", "2", "1"]],
			["burst:asc", ["2", "0", "1"]],
			["burst:desc", ["1", "0", "2"]],
			["duration:asc", ["0", "1", "2"]],
		])("orders by %s", (value, indices) => {
			const { list } = setUp();
			list.show(varied());

			order(value);

			expect(rows().map((row) => (row as HTMLElement).dataset.index)).toEqual(
				indices,
			);
			expect(launches()).toHaveLength(3);
		});

		it("keeps the selected flight, and steps through the sorted rows", () => {
			const { list, actions } = setUp();
			list.show(varied());
			order("commenced:desc");
			list.select(0);

			const current = rows().filter(
				(row) => row.getAttribute("aria-current") === "true",
			);
			expect(current.map((row) => (row as HTMLElement).dataset.index)).toEqual([
				"0",
			]);

			const [top] = rows() as HTMLElement[];
			press("ArrowDown", top as Element);
			expect(actions.select).toHaveBeenLastCalledWith(1);
		});
	});
});
