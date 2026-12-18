import type { Stage, Weekday } from "../api/types.ts";
import {
	PARAMETERS,
	comparatorInfo,
	comparatorsFor,
	parameterInfo,
	type ParameterInfo,
} from "../plans/catalogue.ts";
import {
	WEEKDAYS,
	newCondition,
	newMoment,
	newRule,
	type ConditionDraft,
	type Join,
	type MomentDraft,
	type ReferenceDraft,
	type RuleDraft,
	type WhenDraft,
	type WhereDraft,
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

const STAGES: readonly Choice<Stage>[] = [
	["launch", "launch"],
	["burst", "burst"],
	["land", "landing"],
];

const WHEN_KINDS: readonly Choice<WhenDraft["kind"]>[] = [
	["always", "Throughout the flight"],
	["at", "At a stage of the flight"],
	["between", "Between two stages"],
	["clock", "During a time of day (UTC)"],
];

const WHERE_KINDS: readonly Choice<WhereDraft["kind"]>[] = [
	["anywhere", "Anywhere"],
	["region", "Only within an area"],
];

const QUANTIFIERS: readonly Choice<ConditionDraft["quantifier"]>[] = [
	["", "Usual for this part of the rule"],
	["all", "At every point"],
	["any", "At some point"],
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
	private readonly elapsed = new Set<WhenDraft>();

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

	/** Marks the dates of these conditions as needing to be changed. */
	highlight(whens: readonly WhenDraft[]): void {
		this.elapsed.clear();
		whens.forEach((when) => this.elapsed.add(when));
		this.render();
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
		if (this.rules.length === 0) {
			this.container.append(
				create("p", {
					className: "hint",
					textContent: "No rules: every launch time in the window is a flight.",
				}),
			);
		}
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
				section.append(join);
			}
			const remove = button("Remove condition", () => {
				this.editing.stop?.();
				conditions.splice(index, 1);
				const [first] = conditions;
				if (first) {
					first.join = "and";
				}
				this.rerender();
			});
			remove.disabled = part === "requirements" && conditions.length === 1;
			section.append(this.conditionView(condition), remove);
		});
		const addCondition = button("Add condition", () => {
			conditions.push(newCondition());
			this.rerender();
		});
		addCondition.disabled = conditions.length >= MAX_CONDITIONS;
		section.append(addCondition);
		return section;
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

	private conditionView(condition: ConditionDraft): HTMLElement {
		return create("div", { className: "condition" }, [
			facet("Test", this.testView(condition)),
			facet("When", this.whenControls(condition)),
			facet("Where", this.whereControls(condition)),
			facet("How often", this.quantifierControl(condition)),
		]);
	}

	private testView(condition: ConditionDraft): HTMLElement[] {
		const parameter = parameterInfo(condition.parameter);
		const comparator = comparatorInfo(condition.comparator);
		const parameters = selectOf(
			PARAMETERS.map((info): Choice<string> => [info.name, info.label]),
			condition.parameter,
			(name) => {
				condition.parameter = name;
				if (
					!comparatorsFor(name).some((c) => c.name === condition.comparator)
				) {
					condition.comparator = comparatorsFor(name)[0]?.name ?? "lt";
				}
				this.rerender();
			},
			"Parameter",
		);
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
		return view;
	}

	private valueView(
		condition: ConditionDraft,
		parameter: ParameterInfo,
		shape: "number" | "range",
	): HTMLElement {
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

	private whenControls(condition: ConditionDraft): HTMLElement[] {
		return [
			selectOf(
				WHEN_KINDS,
				condition.when.kind,
				(kind) => {
					condition.when = whenOf(kind);
					this.rerender();
				},
				"When",
			),
			...this.whenView(condition),
		];
	}

	private whereControls(condition: ConditionDraft): HTMLElement[] {
		const controls: HTMLElement[] = [
			selectOf(
				WHERE_KINDS,
				condition.where.kind,
				(kind) => {
					this.editing.stop?.();
					condition.where =
						kind === "anywhere"
							? { kind }
							: {
									kind,
									region: { shape: "polygon", vertices: [] },
								};
					this.rerender();
				},
				"Where",
			),
		];
		if (condition.where.kind === "region") {
			const where = condition.where;
			controls.push(
				regionControls(
					where.region,
					["circle", "polygon"],
					this.handlers((region) => {
						where.region = region;
					}),
				),
			);
		}
		return controls;
	}

	private quantifierControl(condition: ConditionDraft): HTMLElement[] {
		return [
			selectOf(
				QUANTIFIERS,
				condition.quantifier,
				(value) => {
					condition.quantifier = value;
					this.changed();
				},
				"How often it must hold",
			),
		];
	}

	private whenView(condition: ConditionDraft): HTMLElement[] {
		const when = condition.when;
		switch (when.kind) {
			case "always":
				return [];
			case "at":
				return [this.momentView(when.moment, "At")];
			case "between":
				return [
					this.momentView(when.start, "From"),
					this.momentView(when.end, "To"),
				];
			case "clock":
				return [
					line(
						numberInput(
							when.startTime,
							(value) => {
								when.startTime = value;
								this.changed();
							},
							"Start time",
							{ type: "time" },
						),
						"to",
						numberInput(
							when.endTime,
							(value) => {
								when.endTime = value;
								this.changed();
							},
							"End time",
							{ type: "time" },
						),
					),
					line("On", this.dateInput(when)),
					weekdayChecks(when.weekdays, () => this.changed()),
				];
		}
	}

	private dateInput(when: Extract<WhenDraft, { kind: "clock" }>): HTMLElement {
		const input = numberInput(
			when.date,
			(value) => {
				when.date = value;
				this.elapsed.delete(when);
				input.removeAttribute("aria-invalid");
				this.changed();
			},
			"Date, or blank for every day",
			{ type: "date" },
		);
		if (this.elapsed.has(when)) {
			input.setAttribute("aria-invalid", "true");
		}
		return input;
	}

	private momentView(moment: MomentDraft, prefix: string): HTMLElement {
		return line(
			prefix,
			selectOf(
				STAGES,
				moment.stage,
				(stage) => {
					moment.stage = stage;
					this.changed();
				},
				`${prefix} stage`,
			),
			"plus",
			numberInput(
				moment.offset,
				(value) => {
					moment.offset = value;
					this.changed();
				},
				"Seconds after the stage",
			),
			"s",
		);
	}
}

function facet(title: string, controls: readonly HTMLElement[]): HTMLElement {
	return create("div", { className: "facet" }, [
		create("span", { className: "facet-title", textContent: title }),
		...controls,
	]);
}

function whenOf(kind: WhenDraft["kind"]): WhenDraft {
	switch (kind) {
		case "always":
			return { kind };
		case "at":
			return { kind, moment: newMoment("land") };
		case "between":
			return { kind, start: newMoment("launch"), end: newMoment("land") };
		case "clock":
			return { kind, startTime: "", endTime: "", date: "", weekdays: [] };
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

/** Day checkboxes, which change the array in place. */
export function weekdayChecks(
	days: Weekday[],
	changed: () => void,
): HTMLElement {
	return create(
		"div",
		{ className: "weekdays", role: "group", ariaLabel: "Days of the week" },
		WEEKDAYS.map((day) => {
			const box = create("input", { type: "checkbox", value: day });
			box.checked = days.includes(day);
			box.addEventListener("change", () => {
				const index = days.indexOf(day);
				if (box.checked && index < 0) {
					days.push(day);
				} else if (!box.checked && index >= 0) {
					days.splice(index, 1);
				}
				changed();
			});
			return create("label", { className: "check" }, [box, DAY_NAMES[day]]);
		}),
	);
}
