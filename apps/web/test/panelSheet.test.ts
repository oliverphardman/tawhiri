import { beforeEach, describe, expect, it } from "vitest";
import { byId } from "../src/ui/dom.ts";
import { PanelSheet } from "../src/ui/panelSheet.ts";
import { loadPage } from "./page.ts";

function media(matches: boolean): MediaQueryList {
	return Object.assign(new EventTarget(), { matches }) as MediaQueryList;
}

const height = () => Number.parseFloat(byId("panel").style.height);

function pointer(type: string, clientY: number, timeStamp = 0): Event {
	const event = Object.assign(new Event(type), { clientY, pointerId: 1 });
	Object.defineProperty(event, "timeStamp", { value: timeStamp });
	return event;
}

function drag(path: [number, number][]): void {
	const handle = byId("panel-handle");
	const points = path.map(([y, time]) => ({ y, time }));
	const start = points.shift();
	const end = points.pop();
	if (!start || !end) {
		throw new Error("A drag needs at least two points");
	}
	handle.dispatchEvent(pointer("pointerdown", start.y, start.time));
	for (const { y, time } of points) {
		handle.dispatchEvent(pointer("pointermove", y, time));
	}
	handle.dispatchEvent(pointer("pointerup", end.y, end.time));
}

beforeEach(() => {
	loadPage();
	window.innerHeight = 800;
});

describe("PanelSheet", () => {
	it("starts half way up the screen", () => {
		new PanelSheet(media(true));

		expect(height()).toBe(400);
	});

	it("shares its height with the stylesheet", () => {
		new PanelSheet(media(true));

		expect(
			document.documentElement.style.getPropertyValue("--sheet-height"),
		).toBe("400px");
	});

	it("leaves the panel to the stylesheet on a wide screen", () => {
		const sheet = new PanelSheet(media(false));

		sheet.expand();

		expect(byId("panel").style.height).toBe("");
		expect(
			document.documentElement.style.getPropertyValue("--sheet-height"),
		).toBe("");
	});

	it("expands when a field is focused", () => {
		new PanelSheet(media(true));

		byId("latitude").dispatchEvent(
			new FocusEvent("focusin", { bubbles: true }),
		);

		expect(height()).toBe(640);
	});

	it("ignores focus on buttons and keeps a panel that is already taller", () => {
		const sheet = new PanelSheet(media(true));
		sheet.expand();

		byId("run").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

		expect(height()).toBe(640);
	});

	it("collapses to just the header", () => {
		const sheet = new PanelSheet(media(true));

		sheet.collapse();

		expect(height()).toBe(0);
		expect(sheet.bounds.height).toBe(0);
	});

	it("follows the finger during a drag and stops following it afterwards", () => {
		new PanelSheet(media(true));
		const handle = byId("panel-handle");

		handle.dispatchEvent(pointer("pointerdown", 500, 0));
		expect(byId("panel").classList.contains("dragging")).toBe(true);
		handle.dispatchEvent(pointer("pointermove", 450, 100));
		expect(height()).toBe(450);
		handle.dispatchEvent(pointer("pointerup", 450, 400));
		handle.dispatchEvent(pointer("pointermove", 300, 500));

		expect(byId("panel").classList.contains("dragging")).toBe(false);
		expect(height()).toBe(400);
	});

	it("eases back with resistance past the tallest height", () => {
		new PanelSheet(media(true));
		const handle = byId("panel-handle");

		handle.dispatchEvent(pointer("pointerdown", 500, 0));
		handle.dispatchEvent(pointer("pointermove", 100, 100));
		handle.dispatchEvent(pointer("pointermove", -2000, 200));

		expect(height()).toBe(688);
	});

	it("settles on the nearest height when released slowly", () => {
		new PanelSheet(media(true));

		drag([
			[500, 0],
			[300, 500],
			[300, 1000],
		]);

		expect(height()).toBe(640);
	});

	it("flicks up to the next height from a short, fast swipe", () => {
		new PanelSheet(media(true));

		drag([
			[500, 0],
			[470, 20],
			[440, 40],
			[440, 50],
		]);

		expect(height()).toBe(640);
	});

	it("flicks down to the header from a fast swipe", () => {
		new PanelSheet(media(true));

		drag([
			[300, 0],
			[330, 20],
			[360, 40],
			[360, 50],
		]);

		expect(height()).toBe(0);
	});

	it("ignores the speed of a swipe that paused before release", () => {
		new PanelSheet(media(true));

		drag([
			[500, 0],
			[470, 20],
			[440, 40],
			[440, 500],
		]);

		expect(height()).toBe(400);
	});

	it("drags from the header but not from its buttons", () => {
		new PanelSheet(media(true));
		const header = byId("panel-header");

		header.dispatchEvent(pointer("pointerdown", 500, 0));
		header.dispatchEvent(pointer("pointermove", 450, 100));
		expect(height()).toBe(450);
		header.dispatchEvent(pointer("pointerup", 450, 400));

		const button = header.querySelector("button") as HTMLElement;
		const press = Object.assign(new Event("pointerdown", { bubbles: true }), {
			clientY: 500,
			pointerId: 1,
		});
		button.dispatchEvent(press);
		expect(byId("panel").classList.contains("dragging")).toBe(false);
	});

	it("resizes with the arrow keys", () => {
		new PanelSheet(media(true));
		const handle = byId("panel-handle");

		handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp" }));
		expect(height()).toBe(448);
		handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
		handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));

		expect(height()).toBe(352);
	});

	it("gives the panel back to the stylesheet when the screen widens", () => {
		const query = media(true);
		new PanelSheet(query);

		Object.assign(query, { matches: false });
		query.dispatchEvent(new Event("change"));

		expect(byId("panel").style.height).toBe("");
	});
});
