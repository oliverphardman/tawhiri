import type { Weekday } from "../api/types.ts";
import {
	PARAMETERS,
	TARGETS,
	comparatorInfo,
	comparatorsFor,
	parameterInfo,
	type ParameterInfo,
} from "../plans/catalogue.ts";
import {
	WEEKDAYS,
	newCondition,
	newRule,
	type ConditionDraft,
	type Join,
	type Quantifier,
	type ReferenceDraft,
	type RuleDraft,
} from "../plans/draft.ts";
import { MAX_CONDITIONS, MAX_RULES } from "../plans/planRequest.ts";
import {
	button,
	line,
	numberInput,
	selectOf,
	type Choice,
} from "./controls.ts";
import { byId, create } from "./dom.ts";
import { pointFields, referenceSelect } from "./pointFields.ts";
import type { PointPicker } from "./pointPicker.ts";
import {
	regionControls,
	type RegionHandlers,
	type RegionTool,
} from "./regionControls.ts";

const QUANTIFIERS: readonly Choice<Quantifier>[] = [
	["all", "At every point"],
	["any", "At some point"],
	["launch", "At the take-off point"],
	["landing", "At the landing point"],
];

const JOINS: readonly Choice<Join>[] = [
	["and", "and"],
	["or", "or"],
];

type Part = "conditions" | "requirements";

/** Builds the rules of a plan, as IF and THEN lists of conditions. */
export class RuleBuilder {
	private rules: RuleDraft[] = [];
	private readonly container = byId("rules");
	private readonly add = byId<HTMLButtonElement>("add-rule");
	private readonly listeners: (() => void)[] = [];
	private readonly editing: RegionHandlers["editing"] = { stop: null };

	constructor(
		private readonly tool: RegionTool,
		private readonly picker: PointPicker,
	) {
		this.picker.onStart(() => this.editing.stop?.());
		this.add.addEventListener("click", () => {
			this.rules.push(newRule());
			this.render();
			this.changed();
		});
		this.render();
	}

	/** Called whenever the rules change. */
	onChange(listener: () => void): void {
		this.listeners.push(listener);
	}

	read(): RuleDraft[] {
		return this.rules;
	}

	set(rules: RuleDraft[]): void {
		this.editing.stop?.();
		this.picker.stop();
		this.rules = rules;
		this.render();
		this.changed();
	}

	private changed(): void {
		this.listeners.forEach((listener) => listener());
	}

	private render(): void {
		this.picker.stop();
		this.add.disabled = this.rules.length >= MAX_RULES;
		this.container.replaceChildren(
			...this.rules.map((rule, index) => this.ruleView(rule, index)),
		);
	}

	private rerender(): void {
		this.render();
		this.changed();
	}

	private ruleView(rule: RuleDraft, index: number): HTMLElement {
		const remove = button("Remove", () => {
			this.editing.stop?.();
			this.rules.splice(index, 1);
			this.rerender();
		});
		return create("section", { className: "rule" }, [
			create("header", {}, [
				create("strong", { textContent: `Rule ${index + 1}` }),
				remove,
			]),
			this.partView(rule, "conditions", "If", "Always applies when empty."),
			this.partView(rule, "requirements", "Then", "Must hold for the flight."),
		]);
	}

	private partView(
		rule: RuleDraft,
		part: Part,
		title: string,
		hint: string,
	): HTMLElement {
		const conditions = rule[part];
		const section = create("div", { className: "rule-part" }, [
			create("h4", { textContent: title }),
		]);
		if (conditions.length === 0) {
			section.append(create("p", { className: "hint", textContent: hint }));
		}
		conditions.forEach((condition, index) => {
			if (index > 0) {
				section.append(this.joinView(condition));
			}
			const remove = button("Remove condition", () => {
				this.editing.stop?.();
				conditions.splice(index, 1);
				if (conditions[0]) {
					conditions[0].join = "and";
				}
				this.rerender();
			});
			remove.disabled = part === "requirements" && conditions.length === 1;
			section.append(this.conditionView(conditions, index, part), remove);
		});
		const add = button("Add condition", () => {
			conditions.push(newCondition());
			this.rerender();
		});
		add.disabled = conditions.length >= MAX_CONDITIONS;
		section.append(create("div", { className: "line" }, [add]));
		return section;
	}

	private joinView(condition: ConditionDraft): HTMLElement {
		const join = selectOf(
			JOINS,
			condition.join,
			(value) => {
				condition.join = value;
				this.changed();
			},
			"How this joins the condition above",
		);
		join.classList.add("join");
		return join;
	}

	private handlers(
		set: (region: ConditionDraft["region"]) => void,
	): RegionHandlers {
		return {
			changed: () => this.changed(),
			replaced: (region) => {
				set(region);
				this.rerender();
			},
			tool: this.tool,
			picker: this.picker,
			editing: this.editing,
		};
	}

	private conditionView(
		conditions: ConditionDraft[],
		index: number,
		part: Part,
	): HTMLElement {
		const condition = conditions[index] as ConditionDraft;
		const parameters = selectOf(
			PARAMETERS.map((info): Choice<string> => [info.name, info.label]),
			condition.parameter,
			(choice) => {
				this.useParameter(condition, choice);
				this.rerender();
			},
			"Parameter",
		);
		return create(
			"div",
			{ className: "condition" },
			this.testView(condition, parameters, part),
		);
	}

	private useParameter(condition: ConditionDraft, name: string): void {
		condition.parameter = name;
		const comparators = comparatorsFor(name);
		if (!comparators.some((info) => info.name === condition.comparator)) {
			condition.comparator = comparators[0]?.name ?? "lt";
		}
		const { choices } = parameterInfo(name);
		if (choices && !choices.some(([choice]) => choice === condition.value)) {
			condition.value = choices[0]?.[0] ?? "";
		}
	}

	private testView(
		condition: ConditionDraft,
		parameters: HTMLSelectElement,
		part: Part,
	): HTMLElement[] {
		const parameter = parameterInfo(condition.parameter);
		const comparator = comparatorInfo(condition.comparator);
		const comparators = selectOf(
			comparatorsFor(condition.parameter).map((info): Choice<string> => [
				info.name,
				info.label,
			]),
			condition.comparator,
			(name) => {
				condition.comparator = name;
				this.rerender();
			},
			"Comparison",
		);
		const view = [line(parameters, comparators)];
		if (comparator.shape === "region") {
			view.push(
				regionControls(
					condition.region,
					["circle", "polygon"],
					this.handlers((region) => {
						condition.region = region;
					}),
				),
			);
		} else if (comparator.shape === "point") {
			view.push(
				this.referenceView(
					condition.point,
					"",
					" of the point",
					(reference) => {
						condition.point = reference;
					},
				),
			);
		} else {
			view.push(this.valueView(condition, parameter, comparator.shape));
		}
		if (parameter.hasReference) {
			view.push(
				this.referenceView(
					condition.reference,
					"Measured from",
					"",
					(reference) => {
						condition.reference = reference;
					},
				),
			);
		}
		if (parameter.hasTarget) {
			view.push(
				line(
					"To",
					selectOf(
						TARGETS.map(([name, label]): Choice<string> => [name, label]),
						condition.target,
						(value) => {
							condition.target = value;
							this.changed();
						},
						"Proximity to",
					),
				),
			);
		}
		if (part === "requirements") {
			view.push(
				selectOf(
					QUANTIFIERS,
					condition.quantifier,
					(value) => {
						condition.quantifier = value;
						this.changed();
					},
					"How often it must hold",
				),
			);
		}
		return view;
	}

	private valueView(
		condition: ConditionDraft,
		parameter: ParameterInfo,
		shape: "number" | "range",
	): HTMLElement {
		if (parameter.choices) {
			return selectOf(
				parameter.choices.map(([name, label]): Choice<string> => [name, label]),
				condition.value,
				(value) => {
					condition.value = value;
					this.changed();
				},
				"Value",
			);
		}
		const unit = parameter.unit ? ` ${parameter.unit}` : "";
		const type = parameter.clock ? "text" : "number";
		const placeholder = parameter.clock ? "HH:MM" : "";
		const lower = numberInput(
			condition.value,
			(value) => {
				condition.value = value;
				this.changed();
			},
			"Value",
			{ type, placeholder },
		);
		if (shape === "number") {
			return line(lower, unit);
		}
		return line(
			lower,
			"and",
			numberInput(
				condition.upper,
				(value) => {
					condition.upper = value;
					this.changed();
				},
				"Upper value",
				{ type, placeholder },
			),
			unit,
		);
	}

	private referenceView(
		reference: ReferenceDraft,
		label: string,
		suffix: string,
		set: (reference: ReferenceDraft) => void,
	): HTMLElement {
		const choose = referenceSelect(
			reference,
			label || "Compared with",
			(replacement) => {
				set(replacement);
				this.rerender();
			},
		);
		const container = create("div", { className: "stack" }, [
			label ? line(label, choose) : choose,
		]);
		if (reference.type === "point") {
			container.append(
				pointFields(reference, suffix, this.picker, () => this.changed()),
			);
		}
		return container;
	}
}

const DAY_NAMES: Record<Weekday, string> = {
	mon: "Mon",
	tue: "Tue",
	wed: "Wed",
	thu: "Thu",
	fri: "Fri",
	sat: "Sat",
	sun: "Sun",
};

/** Day checkboxes, which change the array in place. The last day stays checked. */
export function weekdayChecks(
	days: Weekday[],
	changed: () => void,
): HTMLElement {
	const checks = WEEKDAYS.map((day) => ({
		day,
		box: create("input", {
			type: "checkbox",
			value: day,
			checked: days.includes(day),
		}),
	}));
	const keepOne = () => {
		for (const { box } of checks) {
			box.disabled = box.checked && days.length === 1;
		}
	};
	for (const { day, box } of checks) {
		box.addEventListener("change", () => {
			const index = days.indexOf(day);
			if (box.checked && index < 0) {
				days.push(day);
			} else if (!box.checked && index >= 0) {
				days.splice(index, 1);
			}
			keepOne();
			changed();
		});
	}
	keepOne();
	return create(
		"div",
		{ className: "weekdays", role: "group", ariaLabel: "Days of the week" },
		checks.map(({ day, box }) =>
			create("label", { className: "check" }, [box, DAY_NAMES[day]]),
		),
	);
}
