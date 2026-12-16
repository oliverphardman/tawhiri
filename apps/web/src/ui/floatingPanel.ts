import type { PreferenceStore } from "../preferences/preferences.ts";
import { byId } from "./dom.ts";

export const NARROW_SCREEN = "(width <= 700px)";
const MARGIN = 8;

export class FloatingPanel {
	private readonly panel = byId("panel");
	private readonly toggle = byId("toggle-panel");
	private readonly handle = byId("panel-handle");

	constructor(
		private readonly preferences: PreferenceStore,
		private readonly narrow: MediaQueryList,
	) {
		this.toggle.addEventListener("click", () =>
			this.setCollapsed(!preferences.get("panelCollapsed")),
		);
		this.setCollapsed(preferences.get("panelCollapsed"));
		this.enableDragging();
		byId("reset-panel").addEventListener("click", () => {
			preferences.set("panelPosition", null);
			this.place();
		});
		narrow.addEventListener("change", () => this.place());
		window.addEventListener("resize", () => this.place());
		this.place();
	}

	private setCollapsed(collapsed: boolean): void {
		this.preferences.set("panelCollapsed", collapsed);
		this.panel.classList.toggle("collapsed", collapsed);
		this.toggle.setAttribute("aria-expanded", String(!collapsed));
		const label = collapsed ? "Show panel" : "Hide panel";
		this.toggle.setAttribute("aria-label", label);
		this.toggle.title = label;
	}

	private enableDragging(): void {
		let grip: { x: number; y: number } | null = null;
		this.handle.addEventListener("pointerdown", (event) => {
			if (this.narrow.matches || (event.target as Element).closest("button")) {
				return;
			}
			const { left, top } = this.panel.getBoundingClientRect();
			grip = { x: event.clientX - left, y: event.clientY - top };
			this.handle.setPointerCapture(event.pointerId);
		});
		this.handle.addEventListener("pointermove", (event) => {
			if (grip) {
				this.preferences.set("panelPosition", {
					left: event.clientX - grip.x,
					top: event.clientY - grip.y,
				});
				this.place();
			}
		});
		for (const type of ["pointerup", "pointercancel"] as const) {
			this.handle.addEventListener(type, () => (grip = null));
		}
	}

	private place(): void {
		const position = this.narrow.matches
			? null
			: this.preferences.get("panelPosition");
		const clamp = (value: number, max: number) =>
			Math.min(Math.max(value, MARGIN), Math.max(max, MARGIN));
		const { style } = this.panel;
		if (!position) {
			style.left = style.top = "";
			style.removeProperty("--panel-top");
			return;
		}
		const left = clamp(
			position.left,
			window.innerWidth - this.panel.offsetWidth - MARGIN,
		);
		const top = clamp(
			position.top,
			window.innerHeight - this.handle.offsetHeight * 2,
		);
		style.left = `${left}px`;
		style.top = `${top}px`;
		// Limits the height to the room below.
		style.setProperty("--panel-top", `${top}px`);
	}
}
