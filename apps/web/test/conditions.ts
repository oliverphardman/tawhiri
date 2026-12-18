import {
	newMoment,
	newScope,
	newTest,
	type ConditionDraft,
	type Scope,
	type TestDraft,
} from "../src/plans/draft.ts";
import { buildCondition as build } from "../src/plans/planRequest.ts";

/** A test together with the limits that apply to it. */
export interface Condition {
	test: TestDraft;
	scope: Scope;
}

/** A test that is about the landing, unless the overrides say otherwise. */
export function condition({
	when,
	where,
	quantifier,
	...test
}: Partial<TestDraft> & Partial<Scope> = {}): Condition {
	return {
		test: { ...newTest(), ...test },
		scope: {
			...newScope(),
			when: when ?? { kind: "at", moment: newMoment() },
			...(where && { where }),
			...(quantifier && { quantifier }),
		},
	};
}

export const buildCondition = ({ test, scope }: Condition) =>
	build(test, scope);

/** The rows of a list of conditions: a limit wherever the limits change. */
export function rowsOf(...conditions: Condition[]): ConditionDraft[] {
	let current = newScope();
	return conditions.flatMap(({ test, scope }) => {
		const rows: ConditionDraft[] = [];
		if (differ(scope.when, current.when)) {
			rows.push({ kind: "when", when: scope.when });
		}
		if (differ(scope.where, current.where)) {
			rows.push({ kind: "where", where: scope.where });
		}
		if (scope.quantifier !== current.quantifier) {
			rows.push({ kind: "quantifier", quantifier: scope.quantifier });
		}
		current = scope;
		return [...rows, test];
	});
}

const differ = (first: unknown, second: unknown) =>
	JSON.stringify(first) !== JSON.stringify(second);
