import { splashScene } from "./splashScene.ts";

type Viewport = Pick<
	Window,
	"innerWidth" | "innerHeight" | "screen" | "matchMedia"
>;

export class SplashIntro {
	constructor(
		private readonly element: HTMLElement,
		private readonly viewport: Viewport,
	) {}

	play(): void {
		if (!this.viewport.matchMedia("(display-mode: standalone)").matches) {
			this.element.remove();
			return;
		}
		this.element.innerHTML = splashScene(
			this.viewport.innerWidth,
			this.sceneHeight(),
			{ withBalloon: true },
		);
		this.element.addEventListener("click", () => this.element.remove());
		this.element.addEventListener("animationend", ({ target }) => {
			if (target === this.element) {
				this.element.remove();
			}
		});
	}

	// The launch image covers the whole screen, status bar included, so a
	// full-width app draws at that height to line up with it.
	private sceneHeight(): number {
		const { innerWidth, innerHeight, screen } = this.viewport;
		const sides = [screen.width, screen.height];
		if (!sides.includes(innerWidth)) {
			return innerHeight;
		}
		return innerWidth > innerHeight ? Math.min(...sides) : Math.max(...sides);
	}
}
