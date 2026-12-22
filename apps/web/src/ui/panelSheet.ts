import { byId } from "./dom.ts";

const DEFAULT_FRACTION = 0.5;
const EXPANDED_FRACTION = 0.8;
const KEY_STEP = 48;
const PROJECTION_MS = 200;
const STALE_MS = 100;
const RESISTANCE = 0.3;
const MAX_OVERSHOOT = 48;
const FIELDS = "input, select, textarea";

/** Turns the panel into a bottom sheet whose height can be dragged on small screens. */
export class PanelSheet {
	private readonly panel = byId("panel");
	private readonly handle = byId("panel-handle");
	private height = 0;

	constructor(private readonly small: MediaQueryList) {
		for (const grip of [this.handle, byId("panel-header")]) {
			grip.addEventListener("pointerdown", (event) => this.drag(event, grip));
		}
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
		// The padding keeps the header clear of a phone's home indicator.
		const padding = parseFloat(getComputedStyle(this.panel).paddingBottom);
		return (
			this.handle.offsetHeight +
			byId("panel-header").offsetHeight +
			(padding || 0)
		);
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

	private get snapPoints(): number[] {
		return [this.peek, window.innerHeight * DEFAULT_FRACTION, this.tallest];
	}

	private set(height: number): void {
		if (!this.small.matches) {
			return;
		}
		this.render(Math.min(Math.max(height, this.peek), this.tallest));
	}

	private render(height: number): void {
		this.height = height;
		this.panel.style.height = `${this.height}px`;
		document.documentElement.style.setProperty(
			"--sheet-height",
			`${this.height}px`,
		);
		this.handle.setAttribute("aria-valuenow", String(Math.round(this.height)));
	}

	private resist(height: number): number {
		const over = Math.max(this.peek - height, height - this.tallest, 0);
		if (over === 0) {
			return height;
		}
		const damped = Math.min(over * RESISTANCE, MAX_OVERSHOOT);
		return height < this.peek ? this.peek - damped : this.tallest + damped;
	}

	private settle(velocity: number): void {
		const projected = this.height + velocity * PROJECTION_MS;
		const nearest = this.snapPoints.reduce((best, point) =>
			Math.abs(point - projected) < Math.abs(best - projected) ? point : best,
		);
		this.set(nearest);
	}

	private drag(event: PointerEvent, grip: HTMLElement): void {
		if (
			!this.small.matches ||
			(event.target as Element).closest("button, a, input, select")
		) {
			return;
		}
		const startY = event.clientY;
		const startHeight = this.height;
		let lastY = startY;
		let lastTime = event.timeStamp;
		let velocity = 0;
		this.panel.classList.add("dragging");
		grip.setPointerCapture(event.pointerId);
		const move = (moved: PointerEvent) => {
			const elapsed = moved.timeStamp - lastTime;
			if (elapsed > 0) {
				const instant = (lastY - moved.clientY) / elapsed;
				velocity = velocity * 0.6 + instant * 0.4;
				lastY = moved.clientY;
				lastTime = moved.timeStamp;
			}
			this.render(this.resist(startHeight + startY - moved.clientY));
		};
		const end = (ended: PointerEvent) => {
			this.panel.classList.remove("dragging");
			grip.removeEventListener("pointermove", move);
			grip.removeEventListener("pointerup", end);
			grip.removeEventListener("pointercancel", end);
			this.settle(ended.timeStamp - lastTime > STALE_MS ? 0 : velocity);
		};
		grip.addEventListener("pointermove", move);
		grip.addEventListener("pointerup", end);
		grip.addEventListener("pointercancel", end);
	}

	private key(event: KeyboardEvent): void {
		const step = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP }[event.key];
		if (step !== undefined) {
			event.preventDefault();
			this.set(this.height + step);
		}
	}
}
