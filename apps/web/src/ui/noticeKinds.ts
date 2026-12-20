export type NoticeKind =
	| "coverage-gap"
	| "data-above-top"
	| "data-missing-time"
	| "above-all-levels"
	| "stale-forecast"
	| "search-stopped"
	| "search-budget"
	| "partial-failure"
	| "link-passed"
	| "found-flights"
	| "recalled-flight";

const WARNINGS: readonly [RegExp, NoticeKind][] = [
	[/ data lacks coverage between /, "coverage-gap"],
	[/ data does not reach the highest part /, "data-above-top"],
	[/ data does not cover the time of this whole flight/, "data-missing-time"],
	[
		/^The trajectory went above the highest forecast wind level/,
		"above-all-levels",
	],
	[/ forecast is (more than \d+ hours old|out of date)\.$/, "stale-forecast"],
	[/^The search stopped after /, "search-stopped"],
	[/^Each launch time was tried at most /, "search-budget"],
	[/ could not be predicted( and were skipped)?\.$/, "partial-failure"],
];

/** Warnings come from the API as plain text, so their kind is read from it. */
export function warningKind(message: string): NoticeKind | undefined {
	return WARNINGS.find(([pattern]) => pattern.test(message))?.[1];
}
