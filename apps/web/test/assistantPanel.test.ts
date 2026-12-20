import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanPatch } from "../src/api/types.ts";
import { AssistantPanel } from "../src/ui/assistantPanel.ts";
import { byId } from "../src/ui/dom.ts";
import { loadPage, type } from "./page.ts";

beforeEach(loadPage);

const settle = () => new Promise((resolve) => setTimeout(resolve));
const prompt = () => byId<HTMLInputElement>("assistant-prompt");

function submit(): void {
	byId<HTMLFormElement>("assistant-form").requestSubmit();
}

function setUp(draft: (text: string) => Promise<PlanPatch | null>) {
	const fill = vi.fn<(request: PlanPatch) => void>();
	const drafting = vi.fn(draft);
	new AssistantPanel(drafting, fill);
	return { fill, drafting };
}

describe("AssistantPanel", () => {
	it("toggles the help caption on tap and closes it on outside tap or Escape", () => {
		setUp(async () => null);
		const help = byId("assistant-help");
		const expanded = () => help.getAttribute("aria-expanded");

		help.click();
		expect(expanded()).toBe("true");
		help.click();
		expect(expanded()).toBe("false");

		help.click();
		document.body.click();
		expect(expanded()).toBe("false");

		help.click();
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		expect(expanded()).toBe("false");
	});

	it("ignores an empty prompt", () => {
		const { drafting } = setUp(async () => null);
		type("assistant-prompt", "   ");

		submit();

		expect(drafting).not.toHaveBeenCalled();
	});

	it("fills the form in from the draft", async () => {
		const request: PlanPatch = { launch_latitude: 51.5 };
		const { drafting, fill } = setUp(async () => request);
		type("assistant-prompt", " A flight from Reading ");

		submit();
		await settle();

		expect(drafting).toHaveBeenCalledWith("A flight from Reading");
		expect(fill).toHaveBeenCalledWith(request);
		expect(prompt().value).toBe("");
	});

	it("disables and shimmers the fields while it waits", async () => {
		let answer: (request: PlanPatch) => void = () => {};
		const { fill } = setUp(() => new Promise((resolve) => (answer = resolve)));
		type("assistant-prompt", "A flight");

		submit();

		expect(byId("panel").hasAttribute("data-assisting")).toBe(true);
		for (const id of ["latitude", "profile", "plan-start-date", "run"]) {
			expect(byId<HTMLInputElement>(id).disabled).toBe(true);
		}
		expect(prompt().readOnly).toBe(true);
		expect(byId<HTMLButtonElement>("assistant-send").disabled).toBe(true);

		answer({ launch_latitude: 51.5 });
		await settle();

		expect(byId("panel").hasAttribute("data-assisting")).toBe(false);
		expect(byId<HTMLInputElement>("latitude").disabled).toBe(false);
		expect(byId<HTMLButtonElement>("assistant-send").disabled).toBe(false);
		expect(fill).toHaveBeenCalledOnce();
	});

	it("keeps what was disabled before disabled afterwards", async () => {
		const { drafting } = setUp(async () => null);
		byId<HTMLSelectElement>("frequency").disabled = true;
		type("assistant-prompt", "A flight");

		submit();
		await settle();

		expect(drafting).toHaveBeenCalled();
		expect(byId<HTMLSelectElement>("frequency").disabled).toBe(true);
		expect(byId<HTMLInputElement>("latitude").disabled).toBe(false);
	});

	it("keeps the prompt when there was no plan, and ignores a second send", async () => {
		let answer: (request: PlanPatch | null) => void = () => {};
		const { fill, drafting } = setUp(
			() => new Promise((resolve) => (answer = resolve)),
		);
		type("assistant-prompt", "Gibberish");

		submit();
		submit();
		answer(null);
		await settle();

		expect(drafting).toHaveBeenCalledOnce();
		expect(fill).not.toHaveBeenCalled();
		expect(prompt().value).toBe("Gibberish");
	});

	it("sends on Enter", async () => {
		const { drafting } = setUp(async () => null);
		type("assistant-prompt", "A flight");

		prompt().form?.requestSubmit();
		await settle();

		expect(drafting).toHaveBeenCalledOnce();
	});
});
