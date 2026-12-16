import type { PreferenceStore } from "../preferences/preferences.ts";
import { deviceTimeZone } from "../time/timeZone.ts";
import { byId, create } from "./dom.ts";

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
	bindTimeZone(preferences, changed);
}

function bindTimeZone(preferences: PreferenceStore, changed: () => void): void {
	const select = byId<HTMLSelectElement>("time-zone");
	const zones = new Set(["UTC", ...Intl.supportedValuesOf("timeZone")]);
	const chosen = preferences.get("timeZone");
	if (chosen) {
		zones.add(chosen);
	}
	select.replaceChildren(
		create("option", {
			value: "",
			textContent: `This device (${deviceTimeZone()})`,
		}),
		...[...zones].map((zone) =>
			create("option", { value: zone, textContent: zone }),
		),
	);
	select.value = chosen ?? "";
	select.addEventListener("change", () => {
		preferences.set("timeZone", select.value || null);
		changed();
	});
}
