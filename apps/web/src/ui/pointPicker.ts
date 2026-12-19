import type { Position } from "../prediction/geography.ts";
import { iconButton } from "./controls.ts";

/** Takes the clicks of the map. */
export interface PointTool {
	/** Starts taking clicks; the returned function stops. */
	pick(picked: (position: Position) => void): () => void;
}

const COORDINATE_DIGITS = 4;
const IDLE_LABEL = "Pick on map";
const PICKING_LABEL = "Click the map";

/** Lets one pair of fields at a time be filled by clicking the map, once. */
export class PointPicker {
	private stopCurrent: (() => void) | null = null;
	private readonly starts: (() => void)[] = [];

	constructor(private readonly tool: PointTool) {
		document.addEventListener("keydown", (event) => {
			if (event.key === "Escape") {
				this.stop();
			}
		});
	}

	/** Called when picking starts, so that other uses of the map can stop. */
	onStart(listener: () => void): void {
		this.starts.push(listener);
	}

	stop(): void {
		this.stopCurrent?.();
	}

	/** A toggle that has the fields take their position from the next map click. */
	toggle(
		fields: readonly HTMLElement[],
		picked: (position: Position) => void,
	): HTMLButtonElement {
		const toggle = iconButton(
			"pin",
			IDLE_LABEL,
			() => {
				const wasPicking = pressed(toggle);
				this.stop();
				if (!wasPicking) {
					this.start(toggle, fields, picked);
				}
			},
			"pick",
		);
		toggle.setAttribute("aria-pressed", "false");
		return toggle;
	}

	private start(
		toggle: HTMLButtonElement,
		fields: readonly HTMLElement[],
		picked: (position: Position) => void,
	): void {
		this.starts.forEach((listener) => listener());
		const release = this.tool.pick((position) => {
			this.stop();
			picked(position);
		});
		toggle.setAttribute("aria-pressed", "true");
		setLabel(toggle, PICKING_LABEL);
		fields.forEach((field) => field.classList.add("picking"));
		this.stopCurrent = () => {
			release();
			toggle.setAttribute("aria-pressed", "false");
			setLabel(toggle, IDLE_LABEL);
			fields.forEach((field) => field.classList.remove("picking"));
			this.stopCurrent = null;
		};
	}
}

function setLabel(toggle: HTMLElement, label: string): void {
	toggle.setAttribute("aria-label", label);
	toggle.title = label;
}

function pressed(toggle: HTMLElement): boolean {
	return toggle.getAttribute("aria-pressed") === "true";
}

/** Writes a position into a pair of fields, as if it had been typed. */
export function fillPosition(
	latitude: HTMLInputElement,
	longitude: HTMLInputElement,
	position: Position,
): void {
	for (const [input, value] of [
		[latitude, position.latitude],
		[longitude, position.longitude],
	] as const) {
		input.value = value.toFixed(COORDINATE_DIGITS);
		input.dispatchEvent(new Event("input", { bubbles: true }));
		input.dispatchEvent(new Event("change", { bubbles: true }));
	}
}
