import type { PlanRequest } from "../api/types.ts";
import { byId } from "./dom.ts";

const BUSY_CONTROLS =
	"#launch-form :is(input, select, button), #tab-simple, #tab-advanced, #run, #share";

/** A prompt box that fills in the form from a description of the flight. */
export class AssistantPanel {
	private readonly root = byId("assistant");
	private readonly form = byId<HTMLFormElement>("assistant-form");
	private readonly prompt = byId<HTMLInputElement>("assistant-prompt");
	private readonly send = byId<HTMLButtonElement>("assistant-send");
	private busy = false;

	/** The form is filled in only once the fields are enabled again. */
	constructor(
		private readonly draft: (prompt: string) => Promise<PlanRequest | null>,
		private readonly fill: (request: PlanRequest) => void,
	) {
		this.form.addEventListener("submit", (event) => {
			event.preventDefault();
			void this.submit();
		});
	}

	private async submit(): Promise<void> {
		const text = this.prompt.value.trim();
		if (this.busy || text === "") {
			return;
		}
		this.setBusy(true);
		let request: PlanRequest | null;
		try {
			request = await this.draft(text);
		} finally {
			this.setBusy(false);
		}
		if (request) {
			this.fill(request);
			this.prompt.value = "";
		}
		this.prompt.focus();
	}

	private setBusy(busy: boolean): void {
		this.busy = busy;
		this.root.toggleAttribute("data-busy", busy);
		byId("panel").toggleAttribute("data-assisting", busy);
		this.form.setAttribute("aria-busy", String(busy));
		for (const control of this.controls()) {
			if (busy) {
				control.toggleAttribute("data-was-disabled", control.disabled);
				control.disabled = true;
			} else {
				control.disabled = control.hasAttribute("data-was-disabled");
				control.removeAttribute("data-was-disabled");
			}
		}
		this.prompt.readOnly = busy;
		this.send.disabled = busy;
	}

	private controls(): (
		HTMLInputElement | HTMLButtonElement | HTMLSelectElement
	)[] {
		return [...document.querySelectorAll<HTMLInputElement>(BUSY_CONTROLS)];
	}
}
