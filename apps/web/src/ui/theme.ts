import type { Theme } from "../preferences/preferences.ts";

const COLOR_SCHEMES: Record<Theme, string> = {
	system: "light dark",
	light: "light",
	dark: "dark",
};

export function applyTheme(theme: Theme): void {
	document.documentElement.style.colorScheme = COLOR_SCHEMES[theme];
}
