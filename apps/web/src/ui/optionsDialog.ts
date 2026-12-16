import type { PreferenceStore } from "../preferences/preferences.ts";
import { byId } from "./dom.ts";

const TOGGLES = [
	["option-animate", "animate"],
	["option-follow", "follow"],
	["option-readout", "pointerReadout"],
] as const;

export function bindOptionsDialog(
	preferences: PreferenceStore,
	changed: () => void,
): void {
	const dialog = byId<HTMLDialogElement>("options-dialog");
	byId("open-options").addEventListener("click", () => dialog.showModal());
	for (const [id, name] of TOGGLES) {
		const input = byId<HTMLInputElement>(id);
		input.checked = preferences.get(name);
		input.addEventListener("change", () => {
			preferences.set(name, input.checked);
			changed();
		});
	}
}
