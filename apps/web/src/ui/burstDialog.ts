import { BALLOONS, GASES, type Balloon } from "../calc/balloons.ts";
import { descentRate, PARACHUTES } from "../calc/parachutes.ts";
import {
	calculateBurst,
	CalculationError,
	type BurstResult,
} from "../calc/burstCalculator.ts";
import { byId, create } from "./dom.ts";

export class BurstDialog {
	private readonly dialog = byId<HTMLDialogElement>("burst-dialog");
	private readonly balloon = byId<HTMLSelectElement>("balloon");
	private readonly parachute = byId<HTMLSelectElement>("parachute");
	private readonly gas = byId<HTMLSelectElement>("gas");
	private readonly targetAltitude = byId<HTMLInputElement>("target-burst");
	private readonly targetRate = byId<HTMLInputElement>("target-rate");
	private readonly use = byId<HTMLButtonElement>("use-burst");
	private result: BurstResult | null = null;
	private descentRate: number | null = null;

	constructor(
		apply: (
			ascentRate: number,
			burstAltitude: number,
			descentRate: number | null,
		) => void,
	) {
		this.balloon.append(
			...BALLOONS.map((balloon) =>
				create("option", { value: balloon.id, textContent: balloon.name }),
			),
		);
		this.balloon.value = "k1000";
		this.parachute.append(
			create("option", { value: "", textContent: "None" }),
			...PARACHUTES.map((parachute) =>
				create("option", { value: parachute.id, textContent: parachute.name }),
			),
		);
		this.gas.append(
			...GASES.map((gas) =>
				create("option", { value: gas.id, textContent: gas.name }),
			),
		);
		// Only one target applies, so typing one clears the other.
		this.targetAltitude.addEventListener("input", () => {
			this.targetRate.value = "";
		});
		this.targetRate.addEventListener("input", () => {
			this.targetAltitude.value = "";
		});
		byId("burst-form").addEventListener("input", () => this.calculate());
		byId("open-burst").addEventListener("click", () => {
			this.calculate();
			this.dialog.showModal();
		});
		this.use.addEventListener("click", () => {
			if (this.result) {
				apply(
					this.result.ascentRate,
					this.result.burstAltitude,
					this.descentRate,
				);
				this.dialog.close();
			}
		});
	}

	private calculate(): void {
		const balloon = BALLOONS.find(
			(candidate) => candidate.id === this.balloon.value,
		) as Balloon;
		const gas = GASES.find((candidate) => candidate.id === this.gas.value);
		const burstDiameter = byId<HTMLInputElement>("burst-diameter");
		const dragCoefficient = byId<HTMLInputElement>("drag-coefficient");
		burstDiameter.placeholder = String(balloon.burstDiameter);
		dragCoefficient.placeholder = String(balloon.dragCoefficient);
		const output = byId("burst-result");
		try {
			this.result = calculateBurst(
				{
					payloadGrams: numberIn("payload"),
					balloonGrams: balloon.massGrams,
				},
				this.targetRate.value === ""
					? { burstAltitude: this.targetAltitude.valueAsNumber }
					: { ascentRate: this.targetRate.valueAsNumber },
				{
					gasDensity: gas?.density ?? Number.NaN,
					airDensity: numberIn("air-density"),
					airDensityScale: numberIn("air-scale"),
					gravity: numberIn("gravity"),
					burstDiameter: burstDiameter.valueAsNumber || balloon.burstDiameter,
					dragCoefficient:
						dragCoefficient.valueAsNumber || balloon.dragCoefficient,
				},
			);
			this.descentRate = this.descend();
			output.textContent = describe(this.result, this.descentRate);
		} catch (error) {
			if (!(error instanceof CalculationError)) {
				throw error;
			}
			this.result = null;
			this.descentRate = null;
			output.textContent = error.message;
		}
		this.use.disabled = this.result === null;
	}

	private descend(): number | null {
		const parachute = PARACHUTES.find(
			(candidate) => candidate.id === this.parachute.value,
		);
		return parachute
			? descentRate(
					parachute,
					numberIn("payload"),
					numberIn("air-density"),
					numberIn("gravity"),
				)
			: null;
	}
}

function numberIn(id: string): number {
	return byId<HTMLInputElement>(id).valueAsNumber;
}

function describe(result: BurstResult, descentRate: number | null): string {
	const litres = result.launchVolume * 1000;
	const lines = [
		`Burst altitude: ${result.burstAltitude.toFixed(0)} m`,
		`Ascent rate: ${result.ascentRate.toFixed(2)} m/s`,
		`Time to burst: ${result.minutesToBurst.toFixed(0)} min`,
		`Neck lift: ${result.neckLiftGrams.toFixed(0)} g`,
		`Gas volume: ${result.launchVolume.toFixed(2)} m³ ` +
			`(${litres.toFixed(0)} L, ${(result.launchVolume * 35.31).toFixed(1)} ft³)`,
	];
	if (descentRate !== null) {
		lines.push(`Descent rate at sea level: ${descentRate.toFixed(2)} m/s`);
	}
	return lines.join("\n");
}
