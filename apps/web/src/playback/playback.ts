export type Direction = 1 | -1;

/** Simulated seconds per real second at 1x speed. */
export const BASE_RATE = 300;

export interface FrameScheduler {
	request(frame: (milliseconds: number) => void): number;
	cancel(handle: number): void;
}

export interface PlaybackState {
	time: number;
	/** Null while paused. */
	direction: Direction | null;
}

export class Playback {
	speed = 1;
	private start = 0;
	private end = 0;
	private time = 0;
	private direction: Direction | null = null;
	private frame: number | null = null;
	private previous: number | null = null;

	constructor(
		private readonly scheduler: FrameScheduler,
		private readonly changed: (state: PlaybackState) => void,
	) {}

	load(start: number, end: number): void {
		this.stop();
		this.start = start;
		this.end = end;
		this.time = start;
		this.notify();
	}

	play(direction: Direction): void {
		const finished = direction === 1 ? this.end : this.start;
		if (this.time === finished) {
			this.time = direction === 1 ? this.start : this.end;
		}
		this.stop();
		this.direction = direction;
		this.schedule();
		this.notify();
	}

	pause(): void {
		this.stop();
		this.notify();
	}

	seek(time: number): void {
		this.time = Math.min(this.end, Math.max(this.start, time));
		this.notify();
	}

	private schedule(): void {
		this.frame = this.scheduler.request((now) => this.advance(now));
	}

	private advance(now: number): void {
		const direction = this.direction as Direction;
		const elapsed = now - (this.previous ?? now);
		this.previous = now;
		const moved = this.time + direction * elapsed * BASE_RATE * this.speed;
		this.time = Math.min(this.end, Math.max(this.start, moved));
		if (this.time === (direction === 1 ? this.end : this.start)) {
			this.stop();
		} else {
			this.schedule();
		}
		this.notify();
	}

	private stop(): void {
		if (this.frame !== null) {
			this.scheduler.cancel(this.frame);
		}
		this.frame = null;
		this.previous = null;
		this.direction = null;
	}

	private notify(): void {
		this.changed({ time: this.time, direction: this.direction });
	}
}
