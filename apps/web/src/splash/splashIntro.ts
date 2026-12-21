import { splashScene } from "./splashScene.ts";

type Viewport = Pick<Window, "innerWidth" | "innerHeight" | "matchMedia">;

export class SplashIntro {
	constructor(
		private readonly element: HTMLElement,
		private readonly viewport: Viewport,
	) {}

	/** Resolves once the app is uncovered. */
	play(): Promise<void> {
		if (!this.matches("(display-mode: standalone)")) {
			this.element.remove();
			return Promise.resolve();
		}
		const { innerWidth, innerHeight } = this.viewport;
		this.element.innerHTML = splashScene(innerWidth, innerHeight, {
			withBalloon: true,
			wiggle: !this.matches("(prefers-reduced-motion: reduce)"),
		});
		return new Promise((resolve) => {
			const finish = () => {
				this.element.remove();
				resolve();
			};
			this.element.addEventListener("click", finish);
			this.element.addEventListener("animationend", ({ target }) => {
				if (target === this.element) {
					finish();
				}
			});
		});
	}

	private matches(query: string): boolean {
		return this.viewport.matchMedia(query).matches;
	}
}
