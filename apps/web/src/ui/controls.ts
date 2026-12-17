import { create } from "./dom.ts";

export type Choice<Value extends string> = readonly [Value, string];

export function selectOf<Value extends string>(
	choices: readonly Choice<Value>[],
	value: Value,
	changed: (value: Value) => void,
	label: string,
): HTMLSelectElement {
	const select = create(
		"select",
		{},
		choices.map(([choice, text]) =>
			create("option", { value: choice, textContent: text }),
		),
	);
	select.value = value;
	select.setAttribute("aria-label", label);
	select.addEventListener("change", () => changed(select.value as Value));
	return select;
}

export function numberInput(
	value: string,
	changed: (value: string) => void,
	label: string,
	options: { placeholder?: string; type?: string } = {},
): HTMLInputElement {
	const input = create("input", {
		type: options.type ?? "number",
		value,
		placeholder: options.placeholder ?? "",
	});
	if (input.type === "number") {
		input.step = "any";
	}
	input.setAttribute("aria-label", label);
	input.addEventListener("input", () => changed(input.value));
	return input;
}

/** A line of controls, with text between them. */
export function line(...parts: (Node | string)[]): HTMLElement {
	return create(
		"div",
		{ className: "line" },
		parts.map((part) =>
			typeof part === "string" ? create("span", { textContent: part }) : part,
		),
	);
}

export function button(
	text: string,
	clicked: () => void,
	className = "",
): HTMLButtonElement {
	const element = create("button", {
		type: "button",
		textContent: text,
		className,
	});
	element.addEventListener("click", clicked);
	return element;
}
