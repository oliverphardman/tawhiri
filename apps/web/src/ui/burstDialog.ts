import { BALLOONS, GASES, type Balloon } from "../calc/balloons.ts";
import {
	calculateBurst,
	CalculationError,
	type BurstResult,
} from "../calc/burstCalculator.ts";
import { byId, create } from "./dom.ts";

export class BurstDialog {
	private readonly dialog = byId<HTMLDialogElement>("burst-dialog");
	private readonly balloon = byId<HTMLSelectElement>("balloon");
	private readonly gas = byId<HTMLSelectElement>("gas");
	private readonly targetAltitude = byId<HTMLInputElement>("target-burst");
	private readonly targetRate = byId<HTMLInputElement>("target-rate");
	private readonly use = byId<HTMLButtonElement>("use-burst");
	private result: BurstResult | null = null;

	constructor(apply: (ascentRate: number, burstAltitude: number) => void) {
		this.balloon.append(
			...BALLOONS.map((balloon) =>
				create("option", { value: balloon.id, textContent: balloon.name }),
			),
		);
		this.balloon.value = "k1000";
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
				apply(this.result.ascentRate, this.result.burstAltitude);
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
			output.textContent = describe(this.result);
		} catch (error) {
			if (!(error instanceof CalculationError)) {
				throw error;
			}
			this.result = null;
			output.textContent = error.message;
		}
		this.use.disabled = this.result === null;
	}
}

function numberIn(id: string): number {
	return byId<HTMLInputElement>(id).valueAsNumber;
}

function describe(result: BurstResult): string {
	const litres = result.launchVolume * 1000;
	return [
		`Burst altitude: ${result.burstAltitude.toFixed(0)} m`,
		`Ascent rate: ${result.ascentRate.toFixed(2)} m/s`,
		`Time to burst: ${result.minutesToBurst.toFixed(0)} min`,
		`Neck lift: ${result.neckLiftGrams.toFixed(0)} g`,
		`Gas volume: ${result.launchVolume.toFixed(2)} m³ ` +
			`(${litres.toFixed(0)} L, ${(result.launchVolume * 35.31).toFixed(1)} ft³)`,
	].join("\n");
}
