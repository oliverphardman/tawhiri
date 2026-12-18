import L from "leaflet";
import type { Overlay } from "../plans/overlays.ts";
import type { Position } from "../prediction/geography.ts";
import { normaliseLongitude } from "../prediction/flight.ts";
import type { RegionTool } from "../ui/regionControls.ts";

const OVERLAY = {
	color: "#7048e8",
	weight: 2,
	fillOpacity: 0.08,
	interactive: false,
} satisfies L.PathOptions;
const KILOMETRE = 1000;

/** The regions that rules refer to, which can be drawn and dragged on the map. */
export class RegionLayer implements RegionTool {
	private readonly shown = L.layerGroup();
	private readonly editor = L.layerGroup();
	private overlays: readonly Overlay[] = [];
	private vertices: Position[] = [];
	private active = false;

	constructor(private readonly map: L.Map) {
		this.shown.addTo(map);
		this.editor.addTo(map);
	}

	get editing(): boolean {
		return this.active;
	}

	show(overlays: readonly Overlay[]): void {
		this.overlays = overlays;
		this.shown.clearLayers();
		for (const overlay of overlays) {
			if (overlay.shape === "circle") {
				const centre = L.latLng(
					overlay.center.latitude,
					overlay.center.longitude,
				);
				L.circle(centre, {
					...OVERLAY,
					radius: overlay.maxKm * KILOMETRE,
				}).addTo(this.shown);
				if (overlay.minKm > 0) {
					L.circle(centre, {
						...OVERLAY,
						radius: overlay.minKm * KILOMETRE,
						fill: false,
						dashArray: "4 6",
					}).addTo(this.shown);
				}
			} else if (!this.active || !this.isEdited(overlay.vertices)) {
				L.polygon(overlay.vertices.map(toLatLng), OVERLAY).addTo(this.shown);
			}
		}
	}

	edit(
		vertices: readonly Position[],
		changed: (vertices: Position[]) => void,
	): () => void {
		this.vertices = [...vertices];
		this.active = true;
		this.map.getContainer().classList.add("drawing");
		this.render(changed);
		this.show(this.overlays);
		const add = (event: L.LeafletMouseEvent) => {
			this.vertices.push({
				latitude: event.latlng.lat,
				longitude: normaliseLongitude(event.latlng.lng),
			});
			this.publish(changed);
		};
		this.map.on("click", add);
		return () => {
			this.map.off("click", add);
			this.active = false;
			this.editor.clearLayers();
			this.map.getContainer().classList.remove("drawing");
			this.show(this.overlays);
		};
	}

	private isEdited(vertices: readonly Position[]): boolean {
		return (
			vertices.length === this.vertices.length &&
			vertices.every(
				(vertex, index) =>
					vertex.latitude === this.vertices[index]?.latitude &&
					vertex.longitude === this.vertices[index]?.longitude,
			)
		);
	}

	private publish(changed: (vertices: Position[]) => void): void {
		changed([...this.vertices]);
		this.render(changed);
	}

	private render(changed: (vertices: Position[]) => void): void {
		this.editor.clearLayers();
		L.polygon(this.vertices.map(toLatLng), {
			...OVERLAY,
			dashArray: "6 4",
		}).addTo(this.editor);
		this.vertices.forEach((vertex, index) => {
			const handle = L.marker(toLatLng(vertex), {
				draggable: true,
				icon: L.divIcon({ className: "vertex", iconSize: [14, 14] }),
				title: "Drag to move, double-click to remove",
			});
			handle.on("drag", (event) => {
				const { lat, lng } = (event.target as L.Marker).getLatLng();
				this.vertices[index] = {
					latitude: lat,
					longitude: normaliseLongitude(lng),
				};
				changed([...this.vertices]);
			});
			handle.on("dragend", () => this.render(changed));
			handle.on("dblclick", (event) => {
				L.DomEvent.stopPropagation(event);
				this.vertices.splice(index, 1);
				this.publish(changed);
			});
			handle.addTo(this.editor);
		});
	}
}

function toLatLng(position: Position): L.LatLng {
	return L.latLng(position.latitude, position.longitude);
}
