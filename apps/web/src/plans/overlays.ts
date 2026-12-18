import type { Position } from "../prediction/geography.ts";
import type { ConditionDraft, RegionDraft, RuleDraft } from "./draft.ts";

export type Overlay =
	| { shape: "circle"; center: Position; minKm: number; maxKm: number }
	| { shape: "polygon"; vertices: readonly Position[] };

/**
 * The regions the rules mention that can be drawn before there is a flight:
 * those around the launch site or a fixed point, and the drawn areas.
 */
export function overlays(
	rules: readonly RuleDraft[],
	launch: Position,
): Overlay[] {
	return rules
		.flatMap((rule) => [...rule.conditions, ...rule.requirements])
		.flatMap((condition) => regionsOf(condition))
		.flatMap((region) => overlay(region, launch));
}

function regionsOf(condition: ConditionDraft): RegionDraft[] {
	const regions: RegionDraft[] = [];
	if (condition.comparator === "inside" || condition.comparator === "outside") {
		regions.push(condition.region);
	}
	if (condition.where.kind === "region") {
		regions.push(condition.where.region);
	}
	return regions;
}

function overlay(region: RegionDraft, launch: Position): Overlay[] {
	if (region.shape === "polygon") {
		return region.vertices.length > 0
			? [{ shape: "polygon", vertices: region.vertices }]
			: [];
	}
	const max = Number(region.maxKm);
	if (region.maxKm.trim() === "" || !(max > 0)) {
		return [];
	}
	const min = Number(region.minKm) || 0;
	const { center } = region;
	if (center.type === "launch") {
		return Number.isFinite(launch.latitude) && Number.isFinite(launch.longitude)
			? [{ shape: "circle", center: launch, minKm: min, maxKm: max }]
			: [];
	}
	if (center.type === "point") {
		const position = {
			latitude: Number(center.latitude),
			longitude: Number(center.longitude),
		};
		return center.latitude.trim() !== "" &&
			center.longitude.trim() !== "" &&
			Number.isFinite(position.latitude) &&
			Number.isFinite(position.longitude)
			? [{ shape: "circle", center: position, minKm: min, maxKm: max }]
			: [];
	}
	return [];
}
