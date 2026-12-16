import { describe, expect, it } from "vitest";
import { partialPath } from "../src/map/partialPath.ts";
import { BASE_RATE, Playback } from "../src/playback/playback.ts";
import { fractionOf, nearestIndex, timeAt } from "../src/ui/timeline.ts";
import { FakeFrames } from "./frames.ts";

function setUp() {
	const frames = new FakeFrames();
	let state = { time: 0, direction: null as number | null };
	const playback = new Playback(frames, (next) => (state = next));
	playback.load(0, 1000 * BASE_RATE);
	return { frames, playback, state: () => state };
}

describe("Playback", () => {
	it("advances with the speed, and stops at the end", () => {
		const { frames, playback, state } = setUp();
		playback.speed = 2;
		playback.play(1);
		frames.run(0);
		frames.run(100);
		expect(state()).toEqual({ time: 200 * BASE_RATE, direction: 1 });
		frames.run(5000);
		expect(state()).toEqual({ time: 1000 * BASE_RATE, direction: null });
		expect(frames.pending).toBe(0);
	});

	it("plays backwards from the end", () => {
		const { frames, playback, state } = setUp();
		playback.play(-1);
		expect(state().time).toBe(1000 * BASE_RATE);
		frames.run(0);
		frames.run(100);
		expect(state().time).toBe(900 * BASE_RATE);
	});

	it("pauses, resumes without jumping and seeks within the flight", () => {
		const { frames, playback, state } = setUp();
		playback.play(1);
		frames.run(0);
		frames.run(100);
		playback.pause();
		expect(frames.pending).toBe(0);
		playback.play(1);
		frames.run(9000);
		expect(state().time).toBe(100 * BASE_RATE);
		playback.seek(-5);
		expect(state().time).toBe(0);
	});
});

it("positions times along the timeline", () => {
	const span = { start: 100, end: 200 };
	expect(fractionOf(span, 150)).toBe(0.5);
	expect(fractionOf(span, 999)).toBe(1);
	expect(fractionOf({ start: 1, end: 1 }, 1)).toBe(0);
	expect(timeAt(span, 0.25)).toBe(125);
	expect(nearestIndex([0, 10, 20], 14)).toBe(1);
	expect(nearestIndex([0, 10, 20], 99)).toBe(2);
});

it("draws a path part of the way", () => {
	const path = [0, 2, 4].map((longitude) => ({ latitude: 0, longitude }));
	expect(partialPath(path, 0)).toHaveLength(1);
	expect(partialPath(path, 0.75).map((point) => point.longitude)).toEqual([
		0, 2, 3,
	]);
	expect(partialPath(path, 3)).toEqual(path);
});
