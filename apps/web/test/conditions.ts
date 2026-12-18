import { newCondition, type ConditionDraft } from "../src/plans/draft.ts";

export const condition = (
	overrides: Partial<ConditionDraft> = {},
): ConditionDraft => ({ ...newCondition(), ...overrides });
