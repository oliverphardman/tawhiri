import { byId } from "./dom.ts";

const DEFAULT_FRACTION = 0.5;
const EXPANDED_FRACTION = 0.8;
const KEY_STEP = 48;
const FIELDS = "input, select, textarea";

/** Turns the panel into a bottom sheet whose height can be dragged on small screens. */
export class PanelSheet {
	private readonly panel = byId("panel");
	private readonly handle = byId("panel-handle");
	private height = 0;

	constructor(private readonly small: MediaQueryList) {
		this.handle.addEventListener("pointerdown", (event) => this.drag(event));
		this.handle.addEventListener("keydown", (event) => this.key(event));
		this.panel.addEventListener("focusin", (event) => {
			if ((event.target as Element).matches(FIELDS)) {
				this.expand();
			}
		});
		small.addEventListener("change", () => this.apply());
		window.addEventListener("resize", () => this.apply());
		this.apply();
	}

	/** The panel as it will be once it has finished moving. */
	get bounds(): DOMRect {
		const rect = this.panel.getBoundingClientRect();
		return this.small.matches
			? new DOMRect(
					rect.x,
					window.innerHeight - this.height,
					rect.width,
					this.height,
				)
			: rect;
	}

	expand(): void {
		this.set(Math.max(this.height, window.innerHeight * EXPANDED_FRACTION));
	}

	collapse(): void {
		this.set(this.peek);
	}

	private get peek(): number {
		return this.handle.offsetHeight + byId("panel-header").offsetHeight;
	}

	private get tallest(): number {
		return window.innerHeight * EXPANDED_FRACTION;
	}

	private apply(): void {
		if (!this.small.matches) {
			this.panel.style.removeProperty("height");
			document.documentElement.style.removeProperty("--sheet-height");
			this.handle.removeAttribute("aria-valuenow");
			return;
		}
		this.set(this.height || window.innerHeight * DEFAULT_FRACTION);
	}

	private set(height: number): void {
		if (!this.small.matches) {
			return;
		}
		this.height = Math.min(Math.max(height, this.peek), this.tallest);
		this.panel.style.height = `${this.height}px`;
		document.documentElement.style.setProperty(
			"--sheet-height",
			`${this.height}px`,
		);
		this.handle.setAttribute("aria-valuenow", String(Math.round(this.height)));
	}

	private drag(event: PointerEvent): void {
		if (!this.small.matches) {
			return;
		}
		const startY = event.clientY;
		const startHeight = this.height;
		this.panel.classList.add("dragging");
		this.handle.setPointerCapture(event.pointerId);
		const move = (moved: PointerEvent) =>
			this.set(startHeight + startY - moved.clientY);
		const end = () => {
			this.panel.classList.remove("dragging");
			this.handle.removeEventListener("pointermove", move);
			this.handle.removeEventListener("pointerup", end);
			this.handle.removeEventListener("pointercancel", end);
		};
		this.handle.addEventListener("pointermove", move);
		this.handle.addEventListener("pointerup", end);
		this.handle.addEventListener("pointercancel", end);
	}

	private key(event: KeyboardEvent): void {
		const step = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP }[event.key];
		if (step !== undefined) {
			event.preventDefault();
			this.set(this.height + step);
		}
	}
}
