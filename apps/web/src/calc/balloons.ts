export interface Balloon {
	id: string;
	name: string;
	massGrams: number;
	burstDiameter: number;
	dragCoefficient: number;
}

// Manufacturers' figures, as collected by the original calculator. The Hwoyee and PAWAN drag
// coefficients are estimates.
function balloon(
	maker: string,
	massGrams: number,
	burstDiameter: number,
	dragCoefficient = 0.25,
): Balloon {
	const id = `${maker[0]?.toLowerCase()}${massGrams}`;
	const name = `${maker} - ${massGrams}`;
	return { id, name, massGrams, burstDiameter, dragCoefficient };
}

export const BALLOONS: readonly Balloon[] = [
	balloon("Kaymont", 100, 1.96),
	balloon("Kaymont", 150, 2.52),
	balloon("Kaymont", 200, 3.0),
	balloon("Kaymont", 300, 3.78),
	balloon("Kaymont", 350, 4.12),
	balloon("Kaymont", 600, 6.02, 0.3),
	balloon("Kaymont", 800, 7.0, 0.3),
	balloon("Kaymont", 1000, 7.86, 0.3),
	balloon("Kaymont", 1200, 8.63),
	balloon("Kaymont", 1500, 9.44),
	balloon("Kaymont", 1600, 9.71),
	balloon("Kaymont", 1800, 9.98),
	balloon("Kaymont", 2000, 10.54),
	balloon("Kaymont", 3000, 13.0),
	balloon("Kaymont", 4000, 15.06),
	balloon("Hwoyee", 100, 2.0),
	balloon("Hwoyee", 200, 2.97),
	balloon("Hwoyee", 300, 4.3),
	balloon("Hwoyee", 350, 4.8),
	balloon("Hwoyee", 500, 5.8),
	balloon("Hwoyee", 600, 6.5, 0.3),
	balloon("Hwoyee", 750, 6.9, 0.3),
	balloon("Hwoyee", 800, 7.0, 0.3),
	balloon("Hwoyee", 1000, 8.0, 0.3),
	balloon("Hwoyee", 1200, 9.1),
	balloon("Hwoyee", 1600, 10.0),
	balloon("Hwoyee", 2000, 11.0),
	balloon("Hwoyee", 3000, 12.0),
	balloon("PAWAN", 1200, 8.0),
];

export const GASES = [
	{ id: "helium", name: "Helium", density: 0.1786 },
	{ id: "hydrogen", name: "Hydrogen", density: 0.0899 },
	{ id: "methane", name: "Methane", density: 0.6672 },
] as const;
