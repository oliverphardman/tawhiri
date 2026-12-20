import { isTheme, type PreferenceStore } from "../preferences/preferences.ts";
import { deviceTimeZone } from "../time/timeZone.ts";
import { byId, create } from "./dom.ts";
import { applyTheme } from "./theme.ts";

const TOGGLES = [
	["option-animate", "animate"],
	["option-follow", "follow"],
] as const;

export function bindOptionsDialog(
	preferences: PreferenceStore,
	changed: () => void,
): void {
	const dialog = byId<HTMLDialogElement>("options-dialog");
	const reset = byId<HTMLButtonElement>("reset-notices");
	byId("open-options").addEventListener("click", () => {
		reset.disabled = preferences.get("mutedNotices").length === 0;
		dialog.showModal();
	});
	reset.addEventListener("click", () => {
		preferences.set("mutedNotices", []);
		reset.disabled = true;
	});
	for (const [id, name] of TOGGLES) {
		const input = byId<HTMLInputElement>(id);
		input.checked = preferences.get(name);
		input.addEventListener("change", () => {
			preferences.set(name, input.checked);
			changed();
		});
	}
	bindTheme(preferences);
	bindTimeZone(preferences, changed);
}

function bindTheme(preferences: PreferenceStore): void {
	const select = byId<HTMLSelectElement>("theme");
	select.value = preferences.get("theme");
	applyTheme(preferences.get("theme"));
	select.addEventListener("change", () => {
		if (isTheme(select.value)) {
			preferences.set("theme", select.value);
			applyTheme(select.value);
		}
	});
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
