export const PROFILES = ["standard", "float", "reverse"] as const;
export type Profile = (typeof PROFILES)[number];

export const FREQUENCY_HOURS = {
	"1_hour": 1,
	"2_hour": 2,
	"3_hour": 3,
	"6_hour": 6,
	daily: 24,
} as const;
export type Frequency = keyof typeof FREQUENCY_HOURS;

export const WINDOW_DAYS = [1, 3, 7, 14] as const;
export type WindowDays = (typeof WINDOW_DAYS)[number];

export const DEFAULT_POINT_SECONDS = 60;
export const POINT_SECONDS_RANGE = { min: 5, max: 3600 } as const;

export interface LaunchSettings {
	latitude: number;
	longitude: number;
	/** Metres. Null uses the ground elevation. */
	altitude: number | null;
	/** Null launches now. */
	time: Date | null;
	ascentRate: number;
	/** Burst altitude, or float altitude for the float profile. */
	targetAltitude: number;
	descentRate: number;
	profile: Profile;
	/** How often a launch is predicted. */
	frequency: Frequency;
	/** How many days the launches cover; a daily frequency over one day is a single launch. */
	windowDays: WindowDays;
	/** Empty uses every provider. */
	providers: readonly string[];
	/** Predicts each provider separately instead of averaging them. */
	individual: boolean;
	/** Seconds between trajectory points. */
	pointSeconds: number;
}

export const DEFAULT_SETTINGS: LaunchSettings = {
	latitude: Number.NaN,
	longitude: Number.NaN,
	altitude: null,
	time: null,
	ascentRate: 5,
	targetAltitude: 30_000,
	descentRate: 5,
	profile: "standard",
	frequency: "daily",
	windowDays: 1,
	providers: [],
	individual: false,
	pointSeconds: DEFAULT_POINT_SECONDS,
};

export function isSingleLaunch(
	settings: Pick<LaunchSettings, "frequency" | "windowDays">,
): boolean {
	return settings.frequency === "daily" && settings.windowDays === 1;
}

export class InvalidSettings extends Error {
	override name = "InvalidSettings";

	constructor(
		message: string,
		/** The settings that need changing, when they can be told apart. */
		readonly fields: readonly (keyof LaunchSettings)[] = [],
	) {
		super(message);
	}
}
