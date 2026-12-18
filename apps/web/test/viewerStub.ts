import { vi } from "vitest";
import type { FlightSet } from "../src/player/flightViewer.ts";
import type { Flight } from "../src/prediction/flight.ts";

/** A viewer that tells its listeners what a real one would, without a map. */
export function viewerStub() {
	const shown: ((set: FlightSet) => void)[] = [];
	const selections: ((index: number) => void)[] = [];
	const cleared: (() => void)[] = [];
	let flights: readonly Flight[] = [];
	let selected: Flight | null = null;
	const select = (index: number) => {
		selected = flights[index] ?? null;
		selections.forEach((listener) => listener(index));
	};
	return {
		get selected() {
			return selected;
		},
		onShow: (listener: (set: FlightSet) => void) => void shown.push(listener),
		onSelect: (listener: (index: number) => void) =>
			void selections.push(listener),
		onClear: (listener: () => void) => void cleared.push(listener),
		show: vi.fn((set: FlightSet) => {
			flights = set.flights;
			shown.forEach((listener) => listener(set));
			select(0);
		}),
		select: vi.fn(select),
		clear: vi.fn(() => {
			selected = null;
			flights = [];
			cleared.forEach((listener) => listener());
		}),
		setBusy: vi.fn<(busy: boolean) => void>(),
	};
}
