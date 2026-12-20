import { beforeEach, describe, expect, it, vi } from "vitest";
import { dismissOnBackdrop } from "../src/ui/dismissOnBackdrop.ts";
import { byId } from "../src/ui/dom.ts";
import { loadPage } from "./page.ts";

beforeEach(() => {
	loadPage();
	vi.mocked(HTMLDialogElement.prototype.close).mockClear();
	dismissOnBackdrop();
});

function openAbout(): HTMLDialogElement {
	const dialog = byId<HTMLDialogElement>("about-dialog");
	dialog.getBoundingClientRect = () => new DOMRect(100, 100, 200, 200);
	dialog.open = true;
	return dialog;
}

function clickAt(target: Element, clientX: number, clientY: number): void {
	target.dispatchEvent(
		new MouseEvent("click", { bubbles: true, clientX, clientY }),
	);
}

describe("dismissOnBackdrop", () => {
	it("closes the dialog when the backdrop is clicked", () => {
		const dialog = openAbout();

		clickAt(dialog, 10, 10);

		expect(dialog.close).toHaveBeenCalledOnce();
	});

	it("keeps the dialog open when its padding is clicked", () => {
		const dialog = openAbout();

		clickAt(dialog, 150, 150);

		expect(dialog.close).not.toHaveBeenCalled();
	});

	it("keeps the dialog open when its content is clicked", () => {
		const dialog = openAbout();

		clickAt(dialog.querySelector("h2") as Element, 10, 10);

		expect(dialog.close).not.toHaveBeenCalled();
	});
});
