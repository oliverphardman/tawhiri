const PROVIDERS: Record<string, { label: string; colour: string }> = {
	noaa: { label: "NOAA GFS", colour: "#ff6b35" },
	ecmwf: { label: "ECMWF", colour: "#7048e8" },
	metoffice: { label: "Met Office", colour: "#0a8f4e" },
};

export const PROVIDER_NAMES: readonly string[] = Object.keys(PROVIDERS);

export function providerLabel(name: string): string {
	return PROVIDERS[name]?.label ?? name;
}

export function providerColour(name: string): string {
	return PROVIDERS[name]?.colour ?? "#c2255c";
}
