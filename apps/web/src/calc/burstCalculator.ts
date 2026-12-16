export interface Constants {
	gasDensity: number;
	airDensity: number;
	/** Scale height of the exponential model of air density, in metres. */
	airDensityScale: number;
	gravity: number;
	burstDiameter: number;
	dragCoefficient: number;
}

export interface Fill {
	payloadGrams: number;
	balloonGrams: number;
}

export type Target = { burstAltitude: number } | { ascentRate: number };

export interface BurstResult {
	burstAltitude: number;
	ascentRate: number;
	minutesToBurst: number;
	neckLiftGrams: number;
	launchVolume: number;
}

export class CalculationError extends Error {
	override name = "CalculationError";
}

/** How much gas gives a target burst altitude or ascent rate. */
export function calculateBurst(
	fill: Fill,
	target: Target,
	constants: Constants,
): BurstResult {
	validate(fill, target, constants);
	const { airDensity, gasDensity, airDensityScale, dragCoefficient, gravity } =
		constants;
	const balloonMass = fill.balloonGrams / 1000;
	const totalMass = fill.payloadGrams / 1000 + balloonMass;
	const burstVolume = sphereVolume(constants.burstDiameter / 2);
	const launchVolume =
		"burstAltitude" in target
			? burstVolume * Math.exp(-target.burstAltitude / airDensityScale)
			: sphereVolume(
					radiusForAscentRate(target.ascentRate, totalMass, constants),
				);
	const radius = Math.cbrt((3 * launchVolume) / (4 * Math.PI));
	const lift = launchVolume * (airDensity - gasDensity);
	const freeLift = (lift - totalMass) * gravity;
	const drag = 0.5 * dragCoefficient * Math.PI * radius ** 2 * airDensity;
	const ascentRate = Math.sqrt(freeLift / drag);
	const burstAltitude = -airDensityScale * Math.log(launchVolume / burstVolume);
	if (!(ascentRate > 0) || !(burstAltitude > 0)) {
		throw new CalculationError("Unreachable with this configuration.");
	}
	return {
		ascentRate,
		burstAltitude,
		minutesToBurst: burstAltitude / ascentRate / 60,
		neckLiftGrams: (lift - balloonMass) * 1000,
		launchVolume,
	};
}

function validate(fill: Fill, target: Target, constants: Constants): void {
	if (!(fill.payloadGrams >= 20 && fill.payloadGrams <= 20_000)) {
		throw new CalculationError("The payload must be 20 g to 20 kg.");
	}
	if ("burstAltitude" in target) {
		const altitude = target.burstAltitude;
		if (!(altitude >= 10_000 && altitude <= 40_000)) {
			throw new CalculationError("The burst altitude must be 10 to 40 km.");
		}
	} else if (!(target.ascentRate > 0 && target.ascentRate <= 10)) {
		throw new CalculationError("The ascent rate must be up to 10 m/s.");
	}
	const positive = Object.values(constants).every((value) => value > 0);
	if (!positive || constants.gasDensity >= constants.airDensity) {
		throw new CalculationError(
			"The constants must be positive, with a gas lighter than air.",
		);
	}
}

/** The one positive root of the cubic balancing free lift against drag. */
function radiusForAscentRate(
	ascentRate: number,
	totalMass: number,
	constants: Constants,
): number {
	const { airDensity, gasDensity, dragCoefficient, gravity } = constants;
	const a = gravity * (airDensity - gasDensity) * (4 / 3) * Math.PI;
	const b = -0.5 * ascentRate ** 2 * dragCoefficient * airDensity * Math.PI;
	const d = -totalMass * gravity;
	// Newton's method converges from above, as the cubic is convex past its root.
	let radius = -b / a + Math.cbrt(-d / a);
	for (let step = 0; step < 50; step++) {
		const value = a * radius ** 3 + b * radius ** 2 + d;
		radius -= value / (3 * a * radius ** 2 + 2 * b * radius);
	}
	return radius;
}

function sphereVolume(radius: number): number {
	return (4 / 3) * Math.PI * radius ** 3;
}
