/** Closes an open modal dialog when the click lands outside its box. */
export function dismissOnBackdrop(): void {
	document.addEventListener("click", (event) => {
		const dialog = event.target;
		if (!(dialog instanceof HTMLDialogElement) || !dialog.open) {
			return;
		}
		const box = dialog.getBoundingClientRect();
		const inside =
			event.clientX >= box.left &&
			event.clientX <= box.right &&
			event.clientY >= box.top &&
			event.clientY <= box.bottom;
		if (!inside) {
			dialog.close();
		}
	});
}
