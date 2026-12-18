import {
	newCircle,
	type ReferenceDraft,
	type RegionDraft,
} from "../plans/draft.ts";
import type { Position } from "../prediction/geography.ts";
import {
	button,
	line,
	numberInput,
	selectOf,
	type Choice,
} from "./controls.ts";
import { create } from "./dom.ts";

/** Draws and drags a polygon on the map. */
export interface RegionTool {
	/** Starts editing; the returned function stops. */
	edit(
		vertices: readonly Position[],
		changed: (vertices: Position[]) => void,
	): () => void;
}

export type Shape = RegionDraft["shape"];

const SHAPES: Record<Shape, string> = {
	circle: "Distance from a point",
	polygon: "Area drawn on the map",
};

const CENTRES: readonly Choice<ReferenceDraft["type"]>[] = [
	["launch", "the launch site"],
	["burst", "the burst point"],
	["landing", "the landing point"],
	["point", "a position"],
];

export interface RegionHandlers {
	/** The region was edited in place. */
	changed(): void;
	/** The region was replaced, so the controls need drawing again. */
	replaced(region: RegionDraft): void;
	tool: RegionTool;
	/** Where the one polygon being edited is stopped when another starts. */
	editing: { stop: (() => void) | null };
}

/** Controls for a distance from a point, or an area drawn on the map. */
export function regionControls(
	region: RegionDraft,
	shapes: readonly Shape[],
	handlers: RegionHandlers,
): HTMLElement {
	const shape = selectOf(
		shapes.map((name): Choice<Shape> => [name, SHAPES[name]]),
		region.shape,
		(name) => {
			handlers.editing.stop?.();
			handlers.replaced(
				name === "circle" ? newCircle() : { shape: "polygon", vertices: [] },
			);
		},
		"Kind of region",
	);
	const container = create("div", { className: "region" }, [shape]);
	container.append(
		region.shape === "circle"
			? circleControls(region, handlers)
			: polygonControls(region, handlers),
	);
	return container;
}

function circleControls(
	region: Extract<RegionDraft, { shape: "circle" }>,
	handlers: RegionHandlers,
): HTMLElement {
	const centre = region.center;
	const parts: (Node | string)[] = [
		"Within",
		numberInput(
			region.maxKm,
			(value) => {
				region.maxKm = value;
				handlers.changed();
			},
			"Maximum distance in km",
		),
		"km of",
		selectOf(
			CENTRES,
			centre.type,
			(type) => {
				region.center =
					type === "point" ? { type, latitude: "", longitude: "" } : { type };
				handlers.replaced(region);
			},
			"Centre of the circle",
		),
	];
	const container = create("div", { className: "stack" }, [line(...parts)]);
	if (centre.type === "point") {
		container.append(
			line(
				numberInput(
					centre.latitude,
					(value) => {
						centre.latitude = value;
						handlers.changed();
					},
					"Latitude of the centre",
					{ placeholder: "Latitude" },
				),
				numberInput(
					centre.longitude,
					(value) => {
						centre.longitude = value;
						handlers.changed();
					},
					"Longitude of the centre",
					{ placeholder: "Longitude" },
				),
			),
		);
	}
	container.append(
		line(
			"No closer than",
			numberInput(
				region.minKm,
				(value) => {
					region.minKm = value;
					handlers.changed();
				},
				"Minimum distance in km",
				{ placeholder: "0" },
			),
			"km",
		),
	);
	return container;
}

function polygonControls(
	region: Extract<RegionDraft, { shape: "polygon" }>,
	handlers: RegionHandlers,
): HTMLElement {
	const status = create("span", {
		className: "hint",
		textContent: describe(region),
	});
	let drawing = false;
	const toggle = button("Draw on map", () => {
		if (drawing) {
			handlers.editing.stop?.();
			return;
		}
		handlers.editing.stop?.();
		const stop = handlers.tool.edit(region.vertices, (vertices) => {
			region.vertices = vertices;
			status.textContent = describe(region);
			handlers.changed();
		});
		drawing = true;
		toggle.textContent = "Finish drawing";
		handlers.editing.stop = () => {
			stop();
			drawing = false;
			toggle.textContent = region.vertices.length
				? "Edit on map"
				: "Draw on map";
			handlers.editing.stop = null;
		};
	});
	toggle.textContent = region.vertices.length ? "Edit on map" : "Draw on map";
	const clear = button("Clear", () => {
		handlers.editing.stop?.();
		region.vertices = [];
		status.textContent = describe(region);
		toggle.textContent = "Draw on map";
		handlers.changed();
	});
	return create("div", { className: "line" }, [toggle, clear, status]);
}

function describe(region: { vertices: readonly Position[] }): string {
	const count = region.vertices.length;
	return count === 0
		? "Click the map to add corners, drag them to move."
		: `${count} ${count === 1 ? "corner" : "corners"}`;
}
