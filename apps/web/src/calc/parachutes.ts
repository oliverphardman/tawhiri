export interface Parachute {
	id: string;
	name: string;
	/** The drag coefficient multiplied by the canopy area, in m². */
	dragArea: number;
}

// Figures from Random Engineering's parachute descent rate calculator.
export const PARACHUTES: readonly Parachute[] = [
	{ id: "s18", name: "Spherachute 18 in", dragArea: 0.164 },
	{ id: "r24", name: "RocketMan 2 ft", dragArea: 0.234 },
	{ id: "s24", name: "Spherachute 24 in", dragArea: 0.292 },
	{ id: "s30", name: "Spherachute 30 in", dragArea: 0.456 },
	{ id: "r36", name: "RocketMan 3 ft", dragArea: 0.526 },
	{ id: "s36", name: "Spherachute 36 in", dragArea: 0.657 },
	{ id: "s42", name: "Spherachute 42 in", dragArea: 0.894 },
	{ id: "r48", name: "RocketMan 4 ft", dragArea: 0.934 },
	{ id: "s48", name: "Spherachute 48 in", dragArea: 1.167 },
	{ id: "s54", name: "Spherachute 54 in", dragArea: 1.478 },
	{ id: "r60", name: "RocketMan 5 ft", dragArea: 1.46 },
	{ id: "s60", name: "Spherachute 60 in", dragArea: 1.824 },
	{ id: "r72", name: "RocketMan 6 ft", dragArea: 2.102 },
	{ id: "s72", name: "Spherachute 72 in", dragArea: 2.627 },
	{ id: "r84", name: "RocketMan 7 ft", dragArea: 2.862 },
	{ id: "r96", name: "RocketMan 8 ft", dragArea: 3.738 },
];

/** The speed, in m/s, at which drag balances the weight of what hangs from the parachute. */
export function descentRate(
	parachute: Parachute,
	massGrams: number,
	airDensity: number,
	gravity: number,
): number {
	return Math.sqrt(
		(massGrams * gravity) / (500 * airDensity * parachute.dragArea),
	);
}
