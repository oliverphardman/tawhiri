import L from "leaflet";
import "leaflet/dist/leaflet.css";
import burstIcon from "../assets/pop-marker.png";
import endIcon from "../assets/target-8-sm.png";
import startIcon from "../assets/target-1-sm.png";
import type { Flight, Point } from "../prediction/flight.ts";
import { normaliseLongitude } from "../prediction/flight.ts";
import type { Position } from "../prediction/geography.ts";
import { create } from "../ui/dom.ts";
import { formatPosition, formatTime } from "../ui/format.ts";

const OSM_ATTRIBUTION =
	'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export class PredictionMap {
	private readonly map: L.Map;
	private readonly flights = L.layerGroup();
	private launch: L.Marker | null = null;
	private stopPicking = () => {};

	constructor(
		element: HTMLElement,
		private readonly panel: HTMLElement,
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
			layers: [streets, this.flights],
			zoomControl: false,
		}).setView([52.2, 0.1], 8);
		L.control.zoom({ position: "topright" }).addTo(this.map);
		L.control
			.layers(
				{ Map: streets, Satellite: satellite, Topography: topography },
				{},
				{ position: "topright" },
			)
			.addTo(this.map);
		L.control.scale({ imperial: false }).addTo(this.map);
	}

	setLaunch(position: Position): void {
		if (
			!Number.isFinite(position.latitude) ||
			!Number.isFinite(position.longitude)
		) {
			return;
		}
		const latLng = toLatLng(position);
		this.launch?.remove();
		this.launch = marker(latLng, startIcon, 10, "Launch site").addTo(this.map);
		this.map.panTo(latLng);
	}

	/** The position of the next click on the map. */
	pickPosition(): Promise<Position> {
		this.stopPicking();
		this.map.getContainer().classList.add("picking");
		return new Promise((resolve) => {
			const pick = (event: L.LeafletMouseEvent) => {
				this.stopPicking();
				const { lat, lng } = event.latlng;
				resolve({ latitude: lat, longitude: normaliseLongitude(lng) });
			};
			this.stopPicking = () => {
				this.map.off("click", pick);
				this.map.getContainer().classList.remove("picking");
			};
			this.map.on("click", pick);
		});
	}

	onPointerMove(listener: (position: Position) => void): void {
		this.map.on("mousemove", (event) => {
			const { lat, lng } = event.latlng;
			listener({ latitude: lat, longitude: normaliseLongitude(lng) });
		});
	}

	clear(): void {
		this.flights.clearLayers();
	}

	showFlight(flight: Flight): void {
		this.clear();
		this.path(flight).addTo(this.flights);
		this.fit(flight.points.map(toLatLng), 10);
	}

	/** Shows where each flight lands, and its path when selected. */
	showSeries(flights: readonly Flight[]): void {
		this.clear();
		const landings = flights.map((flight) => toLatLng(flight.end));
		L.polyline(landings, { color: "#000", weight: 1 }).addTo(this.flights);
		flights.forEach((flight, index) => {
			const path = this.path(flight);
			const landing = L.circleMarker(toLatLng(flight.end), {
				radius: 6,
				color: "#000",
				weight: 1,
				fillOpacity: 1,
				// Blue for the earliest launch through to red for the latest.
				fillColor: `hsl(${240 - (240 * index) / Math.max(flights.length - 1, 1)} 90% 50%)`,
			});
			landing.bindPopup(
				create("div", {}, [
					create("strong", {
						textContent: `Launch ${formatTime(flight.start.time)}`,
					}),
					create("br"),
					`Lands ${formatPosition(flight.end)} at ${formatTime(flight.end.time)}`,
				]),
			);
			landing.on("popupopen", () => path.addTo(this.flights));
			landing.on("popupclose", () => path.remove());
			landing.addTo(this.flights);
		});
		this.fit(landings, 9);
	}

	/** Shows the positions in the part of the map the panel leaves clear. */
	private fit(positions: L.LatLng[], maxZoom: number): void {
		const map = this.map.getContainer().getBoundingClientRect();
		const panel = this.panel.getBoundingClientRect();
		const beside = panel.width < map.width / 2;
		this.map.fitBounds(L.latLngBounds(positions), {
			paddingTopLeft: [beside ? panel.right + 30 : 30, 30],
			paddingBottomRight: [30, beside ? 30 : panel.height + 30],
			maxZoom,
		});
	}

	private path(flight: Flight): L.LayerGroup {
		const reverse = flight.profile === "reverse";
		const layers: L.Layer[] = [
			L.polyline(flight.points.map(toLatLng), { color: "#000", weight: 3 }),
			marker(
				toLatLng(flight.start),
				startIcon,
				10,
				describe(reverse ? "Estimated launch" : "Launch", flight.start),
			),
			marker(
				toLatLng(flight.end),
				endIcon,
				10,
				describe(reverse ? "Balloon seen" : "Landing", flight.end),
			),
		];
		if (flight.turningPoint) {
			const event = flight.profile === "float" ? "Float" : "Burst";
			layers.push(
				marker(
					toLatLng(flight.turningPoint),
					burstIcon,
					16,
					`${describe(event, flight.turningPoint)}, ${flight.turningPoint.altitude.toFixed(0)} m`,
				),
			);
		}
		return L.layerGroup(layers);
	}
}

function toLatLng(position: Position): L.LatLng {
	return L.latLng(position.latitude, position.longitude);
}

function describe(event: string, point: Point): string {
	return `${event}: ${formatPosition(point)} at ${formatTime(point.time)}`;
}

function marker(
	position: L.LatLng,
	image: string,
	size: number,
	title: string,
): L.Marker {
	const icon = L.icon({
		iconUrl: image,
		iconSize: [size, size],
		iconAnchor: [size / 2, size / 2],
	});
	return L.marker(position, { icon, title, alt: title });
}
