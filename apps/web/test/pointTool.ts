import { vi } from "vitest";
import type { Position } from "../src/prediction/geography.ts";
import { PointPicker, type PointTool } from "../src/ui/pointPicker.ts";

/** A map that can be clicked from a test. */
export function pointTool() {
	const stop = vi.fn();
	let listener: ((position: Position) => void) | null = null;
	const tool: PointTool = {
		pick: vi.fn((picked) => {
			listener = picked;
			return () => {
				listener = null;
				stop();
			};
		}),
	};
	return {
		tool,
		stop,
		picker: new PointPicker(tool),
		click: (position: Position) => listener?.(position),
		get picking() {
			return listener !== null;
		},
	};
}
