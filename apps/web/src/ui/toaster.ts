import { create } from "./dom.ts";

export const INFORMATION_MILLISECONDS = 5000;

type Kind = "Information" | "Warning";

export class Toaster {
	constructor(private readonly region: HTMLElement) {}

	inform(message: string): void {
		this.expire(this.show("Information", message, true));
	}

	warn(message: string, { dismissable }: { dismissable: boolean }): void {
		this.show("Warning", message, dismissable);
	}

	clear(): void {
		this.region.replaceChildren();
	}

	private show(kind: Kind, message: string, dismissable: boolean): HTMLElement {
		const toast = create("div", { className: `toast ${kind.toLowerCase()}` }, [
			create("strong", { textContent: kind }),
			create("p", { textContent: message }),
		]);
		if (dismissable) {
			const close = create("button", {
				type: "button",
				textContent: "×",
				ariaLabel: "Dismiss",
				title: "Dismiss",
			});
			close.addEventListener("click", () => toast.remove());
			toast.append(close);
		}
		for (const shown of [...this.region.children]) {
			if (shown.querySelector("p")?.textContent === message) {
				shown.remove();
			}
		}
		this.region.append(toast);
		return toast;
	}

	private expire(toast: HTMLElement): void {
		let timer: number | undefined;
		const hold = () => window.clearTimeout(timer);
		const count = () => {
			hold();
			timer = window.setTimeout(() => toast.remove(), INFORMATION_MILLISECONDS);
		};
		toast.addEventListener("pointerenter", hold);
		toast.addEventListener("focusin", hold);
		toast.addEventListener("pointerleave", () => {
			if (!toast.contains(document.activeElement)) {
				count();
			}
		});
		toast.addEventListener("focusout", count);
		count();
	}
}
