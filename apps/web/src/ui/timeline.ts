export interface Span {
	start: number;
	end: number;
}

export function fractionOf({ start, end }: Span, time: number): number {
	return end > start
		? Math.min(1, Math.max(0, (time - start) / (end - start)))
		: 0;
}

export function timeAt({ start, end }: Span, fraction: number): number {
	return start + Math.min(1, Math.max(0, fraction)) * (end - start);
}

export function nearestIndex(times: readonly number[], time: number): number {
	let nearest = 0;
	times.forEach((candidate, index) => {
		if (
			Math.abs(candidate - time) < Math.abs((times[nearest] as number) - time)
		) {
			nearest = index;
		}
	});
	return nearest;
}
