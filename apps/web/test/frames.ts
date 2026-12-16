import type { FrameScheduler } from "../src/playback/playback.ts";

/** Animation frames that only run when the test says so. */
export class FakeFrames implements FrameScheduler {
	private frames = new Map<number, (milliseconds: number) => void>();
	private next = 0;

	get pending(): number {
		return this.frames.size;
	}

	request(frame: (milliseconds: number) => void): number {
		this.frames.set(++this.next, frame);
		return this.next;
	}

	cancel(handle: number): void {
		this.frames.delete(handle);
	}

	run(milliseconds: number): void {
		const due = [...this.frames.values()];
		this.frames.clear();
		due.forEach((frame) => frame(milliseconds));
	}
}
