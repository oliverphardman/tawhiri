type Shortcuts = Record<string, () => void>;

/** Runs what an installed app's shortcut asks for in its link. */
export function runShortcut(link: URLSearchParams, shortcuts: Shortcuts): void {
	const name = link.get("open");
	if (name && Object.hasOwn(shortcuts, name)) {
		shortcuts[name]?.();
	}
}
