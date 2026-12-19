import L from "leaflet";

const SVG = "http://www.w3.org/2000/svg";

/** A map button that hides or shows the flights that are not selected. */
export class OthersToggle extends L.Control {
	private hidden = false;

	constructor(
		options: L.ControlOptions,
		private readonly toggled: (hidden: boolean) => void,
	) {
		super(options);
	}

	onAdd(): HTMLElement {
		const container = L.DomUtil.create("div", "leaflet-bar others-toggle");
		const button = L.DomUtil.create("button", "", container);
		button.type = "button";
		const svg = document.createElementNS(SVG, "svg");
		svg.setAttribute("aria-hidden", "true");
		const use = document.createElementNS(SVG, "use");
		svg.append(use);
		button.append(svg);
		const render = () => {
			const label = this.hidden
				? "Show the other flights"
				: "Hide the other flights";
			button.title = label;
			button.setAttribute("aria-label", label);
			button.setAttribute("aria-pressed", String(this.hidden));
			use.setAttribute("href", this.hidden ? "#icon-eye-off" : "#icon-eye");
		};
		L.DomEvent.disableClickPropagation(container);
		L.DomEvent.on(button, "click", () => {
			this.hidden = !this.hidden;
			render();
			this.toggled(this.hidden);
		});
		render();
		return container;
	}
}
