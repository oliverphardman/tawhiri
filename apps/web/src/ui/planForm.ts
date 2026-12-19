import type { PlanDraft, RangeDraft, WindowDraft } from "../plans/draft.ts";
import type { Weekday } from "../api/types.ts";
import type { TimeZone } from "../time/timeZone.ts";
import type { LaunchForm } from "./launchForm.ts";
import { WEEKDAYS } from "../plans/draft.ts";
import { WINDOW_FIELDS } from "../plans/elapsedDates.ts";
import { byId, create } from "./dom.ts";
import type { RuleBuilder } from "./ruleBuilder.ts";
import { weekdayChecks } from "./ruleBuilder.ts";

const DAY = 86_400_000;
const DEFAULT_START_TIME = "09:00";
const DEFAULT_END_TIME = "17:00";
const SEARCH_DAYS = 3;

const ELAPSABLE_FIELDS = Object.values(WINDOW_FIELDS);

interface RangeRow {
	row: HTMLElement;
	label: HTMLElement;
	min: HTMLInputElement;
	max: HTMLInputElement;
}

/** The advanced fields: parameter ranges and the launch window. */
export class PlanForm {
	private readonly ascent: RangeRow;
	private readonly target: RangeRow;
	private readonly descent: RangeRow;
	private readonly duration: RangeRow;
	private readonly weekdays: Weekday[] = [...WEEKDAYS];
	private readonly profile = byId<HTMLSelectElement>("profile");

	constructor(
		private readonly launch: LaunchForm,
		private readonly rules: RuleBuilder,
		private readonly zone: TimeZone,
		now: Date = new Date(),
	) {
		const container = byId("plan-ranges");
		this.ascent = rangeRow("ascent", "Ascent (m/s)", "Ascent", "5");
		this.target = rangeRow("target", "Burst (m)", "Burst altitude", "30000");
		this.descent = rangeRow("descent", "Descent (m/s)", "Descent", "5");
		this.duration = rangeRow(
			"duration",
			"Float for (hours)",
			"Float duration",
			"1",
		);
		container.append(
			this.ascent.row,
			this.target.row,
			this.descent.row,
			this.duration.row,
		);
		this.showWeekdays();
		this.setDefaultWindow(now);
		for (const id of ELAPSABLE_FIELDS) {
			byId(id).addEventListener("input", () =>
				byId(id).removeAttribute("aria-invalid"),
			);
		}
		this.profile.addEventListener("change", () => this.showProfile());
		this.showProfile();
		this.showZone();
	}

	/** Fills in the fields from a draft, replacing what they hold. */
	apply(draft: PlanDraft): void {
		this.launch.apply({
			latitude: draft.latitude,
			longitude: draft.longitude,
			altitude: draft.altitude,
			profile: draft.profile,
			providers: draft.providers,
			pointSeconds: draft.pointSeconds,
		});
		show(this.ascent, draft.ascentRate);
		show(this.target, draft.targetAltitude);
		show(this.descent, draft.descentRate);
		show(this.duration, draft.floatDuration);
		const { window } = draft;
		byId<HTMLInputElement>("plan-start-date").value = window.startDate;
		byId<HTMLInputElement>("plan-end-date").value = window.endDate;
		byId<HTMLInputElement>("plan-start-time").value = window.startTime;
		byId<HTMLInputElement>("plan-end-time").value = window.endTime;
		const interval = byId<HTMLSelectElement>("plan-interval");
		if (
			![...interval.options].some((o) => o.value === window.intervalMinutes)
		) {
			interval.append(
				create("option", {
					value: window.intervalMinutes,
					textContent: `${window.intervalMinutes} minutes`,
				}),
			);
		}
		interval.value = window.intervalMinutes;
		this.weekdays.splice(0, this.weekdays.length, ...window.weekdays);
		this.showWeekdays();
		this.rules.set(draft.rules);
		this.highlight([]);
		this.showProfile();
	}

	/** Marks the fields with these ids as needing to be changed. */
	highlight(ids: readonly string[]): void {
		for (const id of ELAPSABLE_FIELDS) {
			const field = byId<HTMLInputElement>(id);
			if (ids.includes(id)) {
				field.setAttribute("aria-invalid", "true");
			} else {
				field.removeAttribute("aria-invalid");
			}
		}
	}

	/** Shows the zone the window is written in, again after it changes. */
	showZone(): void {
		const name = this.zone.abbreviation(new Date());
		for (const element of document.querySelectorAll(".zone-name")) {
			element.textContent = name;
		}
	}

	read(): PlanDraft {
		const settings = this.launch.read();
		return {
			latitude: settings.latitude,
			longitude: settings.longitude,
			altitude: settings.altitude,
			profile: settings.profile,
			ascentRate: valueOf(this.ascent),
			targetAltitude: valueOf(this.target),
			descentRate: valueOf(this.descent),
			floatDuration: valueOf(this.duration),
			window: this.window(),
			rules: this.rules.read(),
			providers: settings.providers,
			pointSeconds: settings.pointSeconds,
		};
	}

	private showWeekdays(): void {
		byId("plan-weekdays").replaceChildren(
			create("span", { className: "hint", textContent: "Only on" }),
			weekdayChecks(this.weekdays, () => {}),
		);
	}

	private window(): WindowDraft {
		return {
			startDate: byId<HTMLInputElement>("plan-start-date").value,
			endDate: byId<HTMLInputElement>("plan-end-date").value,
			startTime: byId<HTMLInputElement>("plan-start-time").value,
			endTime: byId<HTMLInputElement>("plan-end-time").value,
			weekdays: [...this.weekdays],
			intervalMinutes: byId<HTMLSelectElement>("plan-interval").value,
		};
	}

	/** Tomorrow onwards, as the API refuses launch times that have passed. */
	private setDefaultWindow(now: Date): void {
		const day = (offset: number) =>
			this.zone.wallClock(new Date(now.getTime() + offset * DAY)).date;
		byId<HTMLInputElement>("plan-start-date").value = day(1);
		byId<HTMLInputElement>("plan-end-date").value = day(SEARCH_DAYS);
		byId<HTMLInputElement>("plan-start-time").value = DEFAULT_START_TIME;
		byId<HTMLInputElement>("plan-end-time").value = DEFAULT_END_TIME;
	}

	private showProfile(): void {
		const profile = this.profile.value;
		this.target.label.textContent =
			profile === "float" ? "Float (m)" : "Burst (m)";
		this.target.min.setAttribute(
			"aria-label",
			profile === "float" ? "Float altitude minimum" : "Burst altitude minimum",
		);
		this.descent.row.hidden = profile !== "standard";
		this.duration.row.hidden = profile !== "float";
		this.target.row.hidden = profile === "reverse";
	}
}

function show(row: RangeRow, draft: RangeDraft): void {
	row.min.value = draft.min;
	row.max.value = draft.max;
}

function valueOf({ min, max }: RangeRow): RangeDraft {
	return { min: min.value, max: max.value };
}

function rangeRow(
	key: string,
	text: string,
	name: string,
	value: string,
): RangeRow {
	const input = (
		label: string,
		id: string,
		initial: string,
		placeholder = "",
	) => {
		const field = create("input", {
			id,
			type: "number",
			value: initial,
			placeholder,
		});
		field.step = "any";
		field.setAttribute("aria-label", label);
		return field;
	};
	const label = create("span", { className: "range-label", textContent: text });
	const min = input(`${name} minimum`, `plan-${key}-min`, value);
	const max = input(`${name} maximum`, `plan-${key}-max`, "", "fixed");
	return {
		row: create("div", { className: "range-row" }, [
			label,
			min,
			create("span", { textContent: "to" }),
			max,
		]),
		label,
		min,
		max,
	};
}
