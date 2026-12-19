import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanRequest } from "../src/api/types.ts";
import { AssistantPanel } from "../src/ui/assistantPanel.ts";
import { byId } from "../src/ui/dom.ts";
import { loadPage, type } from "./page.ts";
import { planRequest } from "./plans.ts";

beforeEach(loadPage);

const settle = () => new Promise((resolve) => setTimeout(resolve));
const prompt = () => byId<HTMLInputElement>("assistant-prompt");

function submit(): void {
	byId<HTMLFormElement>("assistant-form").requestSubmit();
}

function setUp(draft: (text: string) => Promise<PlanRequest | null>) {
	const fill = vi.fn<(request: PlanRequest) => void>();
	const drafting = vi.fn(draft);
	new AssistantPanel(drafting, fill);
	return { fill, drafting };
}

describe("AssistantPanel", () => {
	it("ignores an empty prompt", () => {
		const { drafting } = setUp(async () => null);
		type("assistant-prompt", "   ");

		submit();

		expect(drafting).not.toHaveBeenCalled();
	});

	it("fills the form in from the draft", async () => {
		const request = planRequest();
		const { drafting, fill } = setUp(async () => request);
		type("assistant-prompt", " A flight from Reading ");

		submit();
		await settle();

		expect(drafting).toHaveBeenCalledWith("A flight from Reading");
		expect(fill).toHaveBeenCalledWith(request);
		expect(prompt().value).toBe("");
	});

	it("disables and shimmers the fields while it waits", async () => {
		let answer: (request: PlanRequest) => void = () => {};
		const { fill } = setUp(() => new Promise((resolve) => (answer = resolve)));
		type("assistant-prompt", "A flight");

		submit();

		expect(byId("panel").hasAttribute("data-assisting")).toBe(true);
		for (const id of ["latitude", "profile", "plan-start-date", "run"]) {
			expect(byId<HTMLInputElement>(id).disabled).toBe(true);
		}
		expect(prompt().readOnly).toBe(true);
		expect(byId<HTMLButtonElement>("assistant-send").disabled).toBe(true);

		answer(planRequest());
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
		let answer: (request: PlanRequest | null) => void = () => {};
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
