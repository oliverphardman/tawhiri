import type { PointTool } from "../ui/pointPicker.ts";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import pinIconRetina from "leaflet/dist/images/marker-icon-2x.png";
import pinIcon from "leaflet/dist/images/marker-icon.png";
import pinShadow from "leaflet/dist/images/marker-shadow.png";
import burstIcon from "../assets/pop-marker.png";
import endIcon from "../assets/target-8-sm.png";
import startIcon from "../assets/target-1-sm.png";
import type { FrameScheduler } from "../playback/playback.ts";
import type { Flight, Point } from "../prediction/flight.ts";
import { normaliseLongitude } from "../prediction/flight.ts";
import type { Position } from "../prediction/geography.ts";
import { providerLabel } from "../prediction/providers.ts";
import type { TimeZone } from "../time/timeZone.ts";
import { formatPosition } from "../ui/format.ts";
import { flightColour } from "./colours.ts";
import { partialPath } from "./partialPath.ts";
import { OthersToggle } from "./othersToggle.ts";
import { RegionLayer } from "./regionLayer.ts";
import { shadowCanvas, type ShadowOptions } from "./shadowCanvas.ts";

const OSM_ATTRIBUTION =
	'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const DRAW_MILLISECONDS = 1400;
const SELECTED: L.PathOptions = { color: "#ff6b35", weight: 4, opacity: 1 };
const DESELECTED = { weight: 3, opacity: 0.4 };
const HOVERED: ShadowOptions = { weight: 4, opacity: 0.9, shadow: true };
/** Flights starting this close together are the same launch. */
const SAME_LAUNCH_MILLISECONDS = 60_000;
const LAUNCH_PIN = L.icon({
	iconUrl: pinIcon,
	iconRetinaUrl: pinIconRetina,
	shadowUrl: pinShadow,
	iconSize: [25, 41],
	iconAnchor: [12, 41],
	popupAnchor: [0, -36],
	shadowSize: [41, 41],
});

/** Pixels of the map hidden behind other parts of the page. */
export interface Insets {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

export class PredictionMap implements PointTool {
	private readonly map: L.Map;
	readonly regions: RegionLayer;
	private readonly flights = L.layerGroup();
	private readonly events = L.layerGroup();
	private paths: L.Polyline[] = [];
	/** Each flight's burst or float marker, kept on the map while the flight is not selected. */
	private turns: (L.Marker | null)[] = [];
	/** Each flight's landing dot, drawn when there are several flights. */
	private landings: (L.CircleMarker | null)[] = [];
	private colours: string[] = [];
	private shown: readonly Flight[] = [];
	private launch: L.Marker | null = null;
	private payload: L.Marker | null = null;
	private payloadDragged: (time: number) => void = () => {};
	private drawing: number | null = null;
	private leaving = false;
	private selected = -1;
	private othersHidden = false;
	private readonly othersToggle: OthersToggle;

	constructor(
		element: HTMLElement,
		private readonly insets: () => Insets,
		private readonly scheduler: FrameScheduler,
		private readonly zone: TimeZone,
	) {
		const streets = L.tileLayer(
			"https://tile.openstreetmap.org/{z}/{x}/{y}.png",
			{ attribution: OSM_ATTRIBUTION },
		);
		const topography = L.tileLayer(
			"https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
			{
				attribution: `${OSM_ATTRIBUTION}, <a href="https://opentopomap.org">OpenTopoMap</a>`,
			},
		);
		const satellite = L.tileLayer(
			"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
			{
				maxZoom: 18,
				attribution:
					'&copy; <a href="https://www.esri.com">Esri</a>, i-cubed, USDA, USGS, AEX, GeoEye, ' +
					"Getmapping, Aerogrid, IGN, IGP, UPR-EGP and the GIS User Community",
			},
		);
		this.map = L.map(element, {
			layers: [streets, this.flights, this.events],
			zoomControl: false,
			// The tolerance makes thin paths easier to hover over and click.
			renderer: shadowCanvas({ tolerance: 5 }),
		}).setView([52.2, 0.1], 8);
		L.control.zoom({ position: "topright" }).addTo(this.map);
		L.control
			.layers(
				{ Map: streets, Satellite: satellite, Topography: topography },
				{},
				{ position: "topright" },
			)
			.addTo(this.map);
		this.othersToggle = new OthersToggle({ position: "topright" }, (hidden) => {
			this.othersHidden = hidden;
			this.paths.forEach((_, index) => this.restyle(index));
		}).addTo(this.map);
		this.othersToggle.setAvailable(false);
		L.control.scale({ imperial: false, position: "topright" }).addTo(this.map);
		this.regions = new RegionLayer(this.map);
	}

	setLaunch(position: Position): void {
		if (
			!Number.isFinite(position.latitude) ||
			!Number.isFinite(position.longitude)
		) {
			return;
		}
		this.launch?.remove();
		this.launch = marker(toLatLng(position), LAUNCH_PIN, "Launch site").addTo(
			this.map,
		);
	}

	showLaunch(position: Position): void {
		this.setLaunch(position);
		if (this.launch) {
			this.map.panTo(this.launch.getLatLng());
		}
	}

	/** Passes on the position of each click, until the returned function is called. */
	pick(picked: (position: Position) => void): () => void {
		const container = this.map.getContainer();
		const click = (event: L.LeafletMouseEvent) =>
			picked({
				latitude: event.latlng.lat,
				longitude: normaliseLongitude(event.latlng.lng),
			});
		const follow = (event: L.LeafletMouseEvent) => {
			container.style.setProperty("--pick-x", `${event.containerPoint.x}px`);
			container.style.setProperty("--pick-y", `${event.containerPoint.y}px`);
		};
		container.classList.add("picking");
		this.map.on("click", click);
		this.map.on("mousemove", follow);
		return () => {
			this.map.off("click", click);
			this.map.off("mousemove", follow);
			container.style.removeProperty("--pick-x");
			container.style.removeProperty("--pick-y");
			container.classList.remove("picking");
		};
	}

	clear(): void {
		this.stopDrawing();
		this.leaving = false;
		this.flights.clearLayers();
		this.events.clearLayers();
		this.payload?.remove();
		this.payload = null;
		this.paths = [];
		this.turns = [];
		this.landings = [];
		this.colours = [];
		this.shown = [];
		this.selected = -1;
		this.othersToggle.setAvailable(false);
	}

	showFlights(
		flights: readonly Flight[],
		picked: (index: number) => void,
	): void {
		this.clear();
		this.shown = flights;
		const series = flights.length > 1;
		this.othersToggle.setAvailable(series);
		this.colours = flights.map((flight, index) =>
			flightColour(flight, index, flights.length),
		);
		for (const provider of new Set(flights.map((flight) => flight.provider))) {
			const ends = flights
				.filter((flight) => flight.provider === provider)
				.map((flight) => toLatLng(flight.end));
			if (ends.length > 1) {
				L.polyline(ends, { color: "#000", weight: 1, opacity: 0.4 }).addTo(
					this.flights,
				);
			}
		}
		this.paths = flights.map((flight, index) => {
			const path = L.polyline(flight.points.map(toLatLng), {
				...pathStyle(flight, this.colours[index] as string),
				bubblingMouseEvents: false,
			});
			const launch =
				flight.profile === "reverse" ? "Estimated launch" : "Launch";
			path.bindTooltip(
				() =>
					`${prefix(flight)}${launch} ${this.zone.format(flight.start.time)}`,
				{ sticky: true },
			);
			path.on("click", () => picked(index));
			path.on("mouseover", () => {
				if (index !== this.selected) {
					path.setStyle(HOVERED).bringToFront();
					this.fade(index, HOVERED.opacity ?? 1);
				}
			});
			path.on("mouseout", () => {
				path.setStyle({ shadow: false } as ShadowOptions);
				this.restyle(index);
			});
			return path.addTo(this.flights);
		});
		this.turns = flights.map((flight, index) => {
			const { turningPoint } = flight;
			if (!turningPoint) {
				return null;
			}
			return L.marker(toLatLng(turningPoint), {
				icon: targetIcon(burstIcon, 16),
				alt: turnName(flight),
				bubblingMouseEvents: false,
			})
				.bindTooltip(
					() =>
						`${prefix(flight)}${this.describe(turnName(flight), turningPoint)}, ${turningPoint.altitude.toFixed(0)} m`,
				)
				.on("click", () => picked(index))
				.addTo(this.flights);
		});
		this.landings = flights.map((flight, index) =>
			series
				? L.circleMarker(toLatLng(flight.end), {
						radius: 6,
						color: "#000",
						weight: 1,
						fillOpacity: 1,
						bubblingMouseEvents: false,
						fillColor: this.colours[index] as string,
					})
						.bindTooltip(
							() =>
								`${prefix(flight)}Launch ${this.zone.format(flight.start.time)}, lands ${formatPosition(flight.end)}`,
						)
						.on("click", () => picked(index))
						.addTo(this.flights)
				: null,
		);
		this.fit(
			flights.flatMap((flight) => flight.points.map(toLatLng)),
			10,
		);
	}

	select(index: number, animate: boolean): void {
		const flight = this.shown[index];
		const path = this.paths[index];
		if (!flight || !path) {
			return;
		}
		this.stopDrawing();
		const previous = this.shown[this.selected];
		if (previous) {
			this.paths[this.selected]?.setLatLngs(previous.points.map(toLatLng));
		}
		const earlier = this.turns[this.selected];
		if (earlier) {
			this.flights.addLayer(earlier);
		}
		this.selected = index;
		const turn = this.turns[index];
		if (turn) {
			this.flights.removeLayer(turn);
		}
		this.paths.forEach((_, position) => this.restyle(position));
		path.bringToFront();
		this.events.clearLayers();
		const reverse = flight.profile === "reverse";
		marker(
			toLatLng(flight.start),
			targetIcon(startIcon, 10),
			prefix(flight) +
				this.describe(reverse ? "Estimated launch" : "Launch", flight.start),
		).addTo(this.events);
		const later = [
			marker(
				toLatLng(flight.end),
				targetIcon(endIcon, 10),
				prefix(flight) +
					this.describe(reverse ? "Balloon seen" : "Landing", flight.end),
			),
		];
		if (flight.turningPoint) {
			const event = turnName(flight);
			later.push(
				marker(
					toLatLng(flight.turningPoint),
					targetIcon(burstIcon, 16),
					`${prefix(flight)}${this.describe(event, flight.turningPoint)}, ${flight.turningPoint.altitude.toFixed(0)} m`,
				),
			);
		}
		const finish = () => later.forEach((item) => item.addTo(this.events));
		if (animate) {
			this.drawAll(finish);
		} else {
			finish();
		}
	}

	/** Draws the paths back in, the reverse of how they appeared, and clears the map. */
	retract(): void {
		if (this.paths.length === 0 || this.leaving) {
			return;
		}
		this.stopDrawing();
		this.leaving = true;
		this.payload?.remove();
		this.events.clearLayers();
		for (const layer of this.flights.getLayers()) {
			if (!this.paths.includes(layer as L.Polyline)) {
				this.flights.removeLayer(layer);
			}
		}
		this.animate(
			(progress) =>
				this.paths.forEach((path, index) =>
					path.setLatLngs(
						partialPath((this.shown[index] as Flight).points, 1 - progress).map(
							toLatLng,
						),
					),
				),
			() => this.clear(),
		);
	}

	/** Called with the time on the selected flight nearest to where the payload is dragged. */
	onPayloadDrag(listener: (time: number) => void): void {
		this.payloadDragged = listener;
	}

	showPayload(
		position: Position | null,
		descending: boolean,
		follow: boolean,
	): void {
		if (!position) {
			this.payload?.remove();
			return;
		}
		const latLng = toLatLng(position);
		if (!this.payload) {
			this.payload = L.marker(latLng, {
				icon: L.divIcon({ className: "payload", iconSize: [22, 22] }),
				draggable: true,
				zIndexOffset: 1000,
			}).on("drag", (event: L.LeafletEvent) => this.dragPayload(event));
		}
		this.payload.setLatLng(latLng).addTo(this.map);
		this.payload.getElement()?.classList.toggle("descending", descending);
		if (follow) {
			this.map.panTo(latLng, { animate: false });
		}
	}

	private dragPayload(event: L.LeafletEvent): void {
		const flight = this.shown[this.selected];
		if (!flight) {
			return;
		}
		const held = this.map.latLngToLayerPoint(
			(event as L.LeafletMouseEvent).latlng,
		);
		this.payloadDragged(
			flight.timeNearest(held, (point) =>
				this.map.latLngToLayerPoint(toLatLng(point)),
			),
		);
	}

	private restyle(index: number): void {
		const flight = this.shown[index];
		const colour = this.colours[index];
		if (flight && colour) {
			const style = pathStyle(flight, colour, this.shown[this.selected]);
			this.paths[index]?.setStyle(style);
			this.fade(index, style.opacity ?? 1);
			this.setShown(index, !this.othersHidden || index === this.selected);
		}
	}

	private setShown(index: number, shown: boolean): void {
		const layers: (L.Layer | null | undefined)[] = [
			this.paths[index],
			this.landings[index],
		];
		if (index !== this.selected) {
			layers.push(this.turns[index]);
		}
		for (const layer of layers) {
			if (!layer || shown === this.flights.hasLayer(layer)) {
				continue;
			}
			if (shown) {
				this.flights.addLayer(layer);
			} else {
				this.flights.removeLayer(layer);
			}
		}
	}

	/** Gives a flight's markers the opacity of its path. */
	private fade(index: number, opacity: number): void {
		this.turns[index]?.setOpacity(opacity);
		this.landings[index]?.setStyle({ opacity, fillOpacity: opacity });
	}

	private describe(event: string, point: Point): string {
		const time = this.zone.format(point.time);
		return `${event}: ${formatPosition(point)} at ${time}`;
	}

	/** Draws every path in together, then restores the markers that were hidden meanwhile. */
	private drawAll(done: () => void): void {
		const markers = this.flights
			.getLayers()
			.filter((layer) => !this.paths.includes(layer as L.Polyline));
		markers.forEach((layer) => this.flights.removeLayer(layer));
		this.paths.forEach((path) => path.setLatLngs([]));
		this.animate(
			(progress) =>
				this.paths.forEach((path, index) =>
					path.setLatLngs(
						partialPath((this.shown[index] as Flight).points, progress).map(
							toLatLng,
						),
					),
				),
			() => {
				markers.forEach((layer) => this.flights.addLayer(layer));
				done();
			},
		);
	}

	/** Steps from 0 to 1 over the drawing time, then says it is done. */
	private animate(step: (progress: number) => void, done: () => void): void {
		let started: number | null = null;
		const frame = (now: number) => {
			started ??= now;
			const progress = Math.min(1, (now - started) / DRAW_MILLISECONDS);
			step(progress);
			if (progress < 1) {
				this.drawing = this.scheduler.request(frame);
			} else {
				this.drawing = null;
				done();
			}
		};
		this.drawing = this.scheduler.request(frame);
	}

	private stopDrawing(): void {
		if (this.drawing !== null) {
			this.scheduler.cancel(this.drawing);
			this.drawing = null;
		}
	}

	private fit(positions: L.LatLng[], maxZoom: number): void {
		const { top, right, bottom, left } = this.insets();
		this.map.fitBounds(L.latLngBounds(positions), {
			paddingTopLeft: [left + 30, top + 30],
			paddingBottomRight: [right + 30, bottom + 30],
			maxZoom,
		});
	}
}

function pathStyle(
	flight: Flight,
	color: string,
	selected?: Flight,
): L.PathOptions {
	if (flight === selected) {
		return { ...SELECTED, color, weight: 5 };
	}
	const sameLaunch =
		!!flight.provider &&
		(!selected ||
			Math.abs(flight.start.time.getTime() - selected.start.time.getTime()) <
				SAME_LAUNCH_MILLISECONDS);
	return sameLaunch
		? { color, weight: 3, opacity: 0.85 }
		: { color, ...DESELECTED };
}

function turnName(flight: Flight): string {
	return flight.profile === "float" ? "Float" : "Burst";
}

function prefix({ provider }: Flight): string {
	return provider ? `${providerLabel(provider)}: ` : "";
}

function toLatLng(position: Position): L.LatLng {
	return L.latLng(position.latitude, position.longitude);
}

function targetIcon(image: string, size: number): L.Icon {
	return L.icon({
		iconUrl: image,
		iconSize: [size, size],
		iconAnchor: [size / 2, size / 2],
	});
}

function marker(position: L.LatLng, icon: L.Icon, title: string): L.Marker {
	// A popup shows the details where there is no pointer to hover with.
	return L.marker(position, { icon, title, alt: title }).bindPopup(title);
}
