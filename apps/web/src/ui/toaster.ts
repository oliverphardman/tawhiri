import type { PreferenceStore } from "../preferences/preferences.ts";
import { iconButton } from "./controls.ts";
import { create } from "./dom.ts";
import { type NoticeKind, warningKind } from "./noticeKinds.ts";

export const INFORMATION_MILLISECONDS = 5000;

type Kind = "Information" | "Warning" | "Error";

export class Toaster {
	constructor(
		private readonly region: HTMLElement,
		private readonly preferences: PreferenceStore,
	) {}

	inform(message: string, notice?: NoticeKind): void {
		const toast = this.show("Information", message, true, notice);
		if (toast) {
			this.expire(toast);
		}
	}

	warn(
		message: string,
		{
			dismissable,
			ignoreMuting = false,
		}: { dismissable: boolean; ignoreMuting?: boolean },
	): void {
		this.show(
			"Warning",
			message,
			dismissable,
			warningKind(message),
			ignoreMuting,
		);
	}

	fail(message: string): void {
		this.show("Error", message, true);
	}

	clear(): void {
		for (const toast of [...this.region.children]) {
			this.leave(toast as HTMLElement);
		}
	}

	private show(
		kind: Kind,
		message: string,
		dismissable: boolean,
		notice?: NoticeKind,
		ignoreMuting = false,
	): HTMLElement | undefined {
		if (
			notice &&
			!ignoreMuting &&
			this.preferences.get("mutedNotices").includes(notice)
		) {
			return undefined;
		}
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
			const actions = create("div", { className: "actions" }, [close]);
			if (notice) {
				toast.dataset.notice = notice;
				actions.append(
					iconButton("eye-off", "Don't show again", () => this.mute(notice)),
				);
			}
			toast.append(actions);
		}
		for (const shown of [...this.region.children]) {
			if (shown.querySelector("p")?.textContent === message) {
				shown.remove();
			}
		}
		this.region.append(toast);
		return toast;
	}

	private mute(notice: NoticeKind): void {
		const muted = this.preferences.get("mutedNotices");
		this.preferences.set("mutedNotices", [...new Set([...muted, notice])]);
		for (const toast of this.region.querySelectorAll<HTMLElement>(
			`[data-notice="${notice}"]`,
		)) {
			this.leave(toast);
		}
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
