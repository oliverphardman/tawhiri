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

export const COMBINED = "combined";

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
	provider: string;
}

export class InvalidSettings extends Error {
	override name = "InvalidSettings";
}
