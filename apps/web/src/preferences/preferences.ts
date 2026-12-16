import { isTimeZone } from "../time/timeZone.ts";

export interface Preferences {
	animate: boolean;
	follow: boolean;
	pointerReadout: boolean;
	panelCollapsed: boolean;
	/** Where the panel has been dragged to. Null leaves it in its corner. */
	panelPosition: { left: number; top: number } | null;
	playbackSpeed: number;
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
	) {
		this.values = {
			animate: !reducedMotion,
			follow: false,
			pointerReadout: true,
			panelCollapsed: false,
			panelPosition: null,
			playbackSpeed: 1,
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
			const { panelPosition, playbackSpeed, timeZone, ...flags } =
				stored as Partial<Preferences>;
			return {
				...Object.fromEntries(
					Object.entries(flags).filter(
						([, value]) => typeof value === "boolean",
					),
				),
				...(Number.isFinite(panelPosition?.left) &&
					Number.isFinite(panelPosition?.top) && { panelPosition }),
				...((PLAYBACK_SPEEDS as readonly unknown[]).includes(playbackSpeed) && {
					playbackSpeed,
				}),
				...(typeof timeZone === "string" &&
					isTimeZone(timeZone) && { timeZone }),
			};
		} catch {
			return {};
		}
	}
}
