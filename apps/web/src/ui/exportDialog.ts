import { EXPORT_FORMATS, type ExportFormat } from "../prediction/export.ts";
import type { Prediction } from "../prediction/prediction.ts";
import { byId, create } from "./dom.ts";

export class ExportDialog {
	private readonly dialog = byId<HTMLDialogElement>("export-dialog");
	private readonly open = byId<HTMLButtonElement>("open-export");
	private prediction: Prediction | null = null;

	constructor() {
		this.open.addEventListener("click", () => this.dialog.showModal());
		byId("export-formats").replaceChildren(
			...EXPORT_FORMATS.map((format) => {
				const button = create("button", {
					type: "button",
					textContent: format.label,
				});
				button.addEventListener("click", () => {
					this.download(format);
					this.dialog.close();
				});
				return button;
			}),
		);
		this.offer(null);
	}

	offer(prediction: Prediction | null): void {
		this.prediction = prediction;
		this.open.disabled = !prediction;
	}

	private download(format: ExportFormat): void {
		const first = this.prediction?.flights[0];
		if (!this.prediction || !first) {
			return;
		}
		const href = URL.createObjectURL(
			new Blob([format.serialise(this.prediction)], { type: format.mimeType }),
		);
		const launch = first.start.time.toISOString().slice(0, 16);
		create("a", {
			href,
			download: `tawhiri_${launch.replace(":", "")}.${format.extension}`,
		}).click();
		URL.revokeObjectURL(href);
	}
}
