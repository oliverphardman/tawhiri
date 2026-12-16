import type { Position } from "../prediction/geography.ts";
import { normaliseLongitude } from "../prediction/flight.ts";

export function formatTime(time: Date): string {
	return `${time.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function formatPosition(position: Position): string {
	const longitude = normaliseLongitude(position.longitude);
	return `${position.latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
}

export function formatDuration(seconds: number): string {
	const minutes = Math.round(seconds / 60);
	return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}
