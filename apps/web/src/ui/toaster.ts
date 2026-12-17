import { create } from "./dom.ts";

export const INFORMATION_MILLISECONDS = 5000;

type Kind = "Information" | "Warning" | "Error";

export class Toaster {
	constructor(private readonly region: HTMLElement) {}

	inform(message: string): void {
		this.expire(this.show("Information", message, true));
	}

	warn(message: string, { dismissable }: { dismissable: boolean }): void {
		this.show("Warning", message, dismissable);
	}

	fail(message: string): void {
		this.show("Error", message, true);
	}

	clear(): void {
		for (const toast of [...this.region.children]) {
			this.leave(toast as HTMLElement);
		}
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
			close.addEventListener("click", () => this.leave(toast));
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

	private leave(toast: HTMLElement): void {
		if (toast.classList.contains("leaving")) {
			return;
		}
		toast.style.setProperty("--height", `${toast.offsetHeight}px`);
		toast.classList.add("leaving");
		toast.addEventListener("animationend", () => toast.remove(), {
			once: true,
		});
	}

	private expire(toast: HTMLElement): void {
		let timer: number | undefined;
		const hold = () => window.clearTimeout(timer);
		const count = () => {
			hold();
			timer = window.setTimeout(
				() => this.leave(toast),
				INFORMATION_MILLISECONDS,
			);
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
