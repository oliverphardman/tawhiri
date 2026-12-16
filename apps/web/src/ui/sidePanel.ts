import type { PreferenceStore } from "../preferences/preferences.ts";
import { byId } from "./dom.ts";

export class SidePanel {
	private readonly panel = byId("panel");
	private readonly toggle = byId("toggle-panel");

	constructor(private readonly preferences: PreferenceStore) {
		this.toggle.addEventListener("click", () =>
			this.setCollapsed(!preferences.get("panelCollapsed")),
		);
		this.setCollapsed(preferences.get("panelCollapsed"));
	}

	private setCollapsed(collapsed: boolean): void {
		this.preferences.set("panelCollapsed", collapsed);
		this.panel.classList.toggle("collapsed", collapsed);
		this.toggle.setAttribute("aria-expanded", String(!collapsed));
		const label = collapsed ? "Show panel" : "Hide panel";
		this.toggle.setAttribute("aria-label", label);
		this.toggle.title = label;
	}
}
