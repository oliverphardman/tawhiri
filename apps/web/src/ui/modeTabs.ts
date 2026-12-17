import { byId } from "./dom.ts";

export type Mode = "simple" | "advanced";

const LABELS: Record<Mode, string> = {
	simple: "Run prediction",
	advanced: "Find flights",
};

/** Switches the left panel between the simple form and the flight plan finder. */
export class ModeTabs {
	private readonly panel = byId("panel");
	private readonly tabs: Record<Mode, HTMLElement> = {
		simple: byId("tab-simple"),
		advanced: byId("tab-advanced"),
	};
	private readonly listeners: ((mode: Mode) => void)[] = [];

	constructor() {
		for (const mode of Object.keys(this.tabs) as Mode[]) {
			const tab = this.tabs[mode];
			tab.addEventListener("click", () => this.set(mode));
			tab.addEventListener("keydown", (event) => {
				if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
					const other = mode === "simple" ? "advanced" : "simple";
					this.set(other);
					this.tabs[other].focus();
				}
			});
		}
		this.set("simple");
	}

	get mode(): Mode {
		return this.panel.dataset.mode === "advanced" ? "advanced" : "simple";
	}

	onChange(listener: (mode: Mode) => void): void {
		this.listeners.push(listener);
	}

	set(mode: Mode): void {
		const changed = this.panel.dataset.mode !== mode;
		this.panel.dataset.mode = mode;
		for (const [name, tab] of Object.entries(this.tabs)) {
			tab.setAttribute("aria-selected", String(name === mode));
			tab.tabIndex = name === mode ? 0 : -1;
		}
		byId("run").textContent = LABELS[mode];
		if (changed) {
			this.listeners.forEach((listener) => listener(mode));
		}
	}
}
