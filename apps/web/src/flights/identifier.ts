const IDENTIFIER =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a link's parameter can be the identifier of a plan or flight. */
export function isIdentifier(value: string | null): value is string {
	return value !== null && IDENTIFIER.test(value);
}
