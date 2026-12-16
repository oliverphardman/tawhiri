export const PROFILES = ["standard", "float", "reverse"] as const;
export type Profile = (typeof PROFILES)[number];

export const REPEAT_HOURS = {
	single: null,
	"1_hour": 1,
	"3_hour": 3,
	"6_hour": 6,
	"12_hour": 12,
	daily: 24,
} as const;
export type Repeat = keyof typeof REPEAT_HOURS;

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
	repeat: Repeat;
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
	repeat: "single",
	providers: [],
	individual: false,
	pointSeconds: DEFAULT_POINT_SECONDS,
};

export class InvalidSettings extends Error {
	override name = "InvalidSettings";
}
