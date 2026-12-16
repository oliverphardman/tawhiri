import { parseCoordinates } from "../prediction/geography.ts";

/** Splits a pair of coordinates pasted into either box between the two. */
export function acceptPastedCoordinates(
	latitude: HTMLInputElement,
	longitude: HTMLInputElement,
): void {
	for (const input of [latitude, longitude]) {
		input.addEventListener("paste", (event) => {
			const position = parseCoordinates(
				event.clipboardData?.getData("text") ?? "",
			);
			if (position) {
				event.preventDefault();
				latitude.value = String(position.latitude);
				longitude.value = String(position.longitude);
				input.dispatchEvent(new Event("change", { bubbles: true }));
			}
		});
	}
}
