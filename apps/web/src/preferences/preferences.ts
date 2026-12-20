import { isTimeZone } from "../time/timeZone.ts";

export const THEMES = ["system", "light", "dark"] as const;

export type Theme = (typeof THEMES)[number];

export function isTheme(value: unknown): value is Theme {
	return (THEMES as readonly unknown[]).includes(value);
}

export interface Preferences {
	animate: boolean;
	follow: boolean;
	mutedNotices: readonly string[];
	playbackSpeed: number;
	theme: Theme;
	/** Null follows the device's time zone. */
	timeZone: string | null;
}

export const PLAYBACK_SPEEDS = [0.5, 1, 1.5, 2, 4, 8] as const;

const KEY = "tawhiri.preferences";

export class PreferenceStore {
	private values: Preferences;

	constructor(
		private readonly storage: Storage,
		reducedMotion: boolean,
		touchDevice = false,
	) {
		this.values = {
			animate: !reducedMotion,
			follow: touchDevice,
			mutedNotices: [],
			playbackSpeed: 1,
			theme: "system",
			timeZone: null,
			...this.stored(),
		};
	}

	get<Name extends keyof Preferences>(name: Name): Preferences[Name] {
		return this.values[name];
	}

	set<Name extends keyof Preferences>(
		name: Name,
		value: Preferences[Name],
	): void {
		this.values[name] = value;
		try {
			this.storage.setItem(KEY, JSON.stringify(this.values));
		} catch {
			// A full or blocked store only loses the choice on the next visit.
		}
	}

	private stored(): Partial<Preferences> {
		try {
			const stored: unknown = JSON.parse(this.storage.getItem(KEY) ?? "{}");
			const { mutedNotices, playbackSpeed, theme, timeZone, ...flags } =
				stored as Partial<Preferences>;
			return {
				...Object.fromEntries(
					Object.entries(flags).filter(
						([, value]) => typeof value === "boolean",
					),
				),
				...(Array.isArray(mutedNotices) && {
					mutedNotices: mutedNotices.filter(
						(kind): kind is string => typeof kind === "string",
					),
				}),
				...((PLAYBACK_SPEEDS as readonly unknown[]).includes(playbackSpeed) && {
					playbackSpeed,
				}),
				...(isTheme(theme) && { theme }),
				...(typeof timeZone === "string" &&
					isTimeZone(timeZone) && { timeZone }),
			};
		} catch {
			return {};
		}
	}
}
