/** Checks an untrusted JSON object. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Checks that every named member is a string. */
export const hasStrings = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  keys.every((key) => typeof value[key] === 'string');

/** Checks a whole number of zero or more. */
export const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

/** Checks a revision: a whole number of one or more. */
export const isRevision = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
