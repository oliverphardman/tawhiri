import { beforeEach, describe, expect, it } from "vitest";
import { byId } from "../src/ui/dom.ts";
import { PanelSheet } from "../src/ui/panelSheet.ts";
import { loadPage } from "./page.ts";

function media(matches: boolean): MediaQueryList {
	return Object.assign(new EventTarget(), { matches }) as MediaQueryList;
}

const height = () => Number.parseFloat(byId("panel").style.height);

function pointer(type: string, clientY: number): Event {
	return Object.assign(new Event(type), { clientY, pointerId: 1 });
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

	it("follows a drag on the handle and stops following it afterwards", () => {
		new PanelSheet(media(true));
		const handle = byId("panel-handle");

		handle.dispatchEvent(pointer("pointerdown", 500));
		expect(byId("panel").classList.contains("dragging")).toBe(true);
		handle.dispatchEvent(pointer("pointermove", 450));
		expect(height()).toBe(450);
		handle.dispatchEvent(pointer("pointerup", 450));
		handle.dispatchEvent(pointer("pointermove", 300));

		expect(byId("panel").classList.contains("dragging")).toBe(false);
		expect(height()).toBe(450);
	});

	it("keeps a drag within the screen", () => {
		new PanelSheet(media(true));
		const handle = byId("panel-handle");

		handle.dispatchEvent(pointer("pointerdown", 500));
		handle.dispatchEvent(pointer("pointermove", -2000));

		expect(height()).toBe(640);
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
