import { vi } from "vitest";
import page from "../index.html?raw";
import { byId } from "../src/ui/dom.ts";

export function loadPage(): void {
	document.documentElement.innerHTML = page;
	window.localStorage.clear();
	// jsdom does not implement modal dialogs.
	HTMLDialogElement.prototype.showModal = vi.fn();
	HTMLDialogElement.prototype.close = vi.fn();
	// jsdom rejects capture for events the test dispatches itself.
	Element.prototype.setPointerCapture = vi.fn();
}

export const input = (id: string) => byId<HTMLInputElement>(id);

export function type(id: string, value: string, event = "input"): void {
	input(id).value = value;
	input(id).dispatchEvent(new Event(event, { bubbles: true }));
}

export function click(container: string, label: string): void {
	const button = [...byId(container).querySelectorAll("button")].find(
		(candidate) => candidate.textContent?.trim() === label,
	);
	if (!button) {
		throw new Error(`No ${label} button in #${container}.`);
	}
	button.click();
}
