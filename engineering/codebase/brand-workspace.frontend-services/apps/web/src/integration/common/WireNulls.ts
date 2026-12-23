import { isRecord } from '@/domain/common/WireGuards';

/** Restores the members the wire leaves out when null; anything else passes unchanged for the decoder to judge. */
export function withNulls(value: unknown, keys: readonly string[]): unknown {
  if (!isRecord(value)) return value;
  const missing = keys.filter((key) => !(key in value));
  return missing.length === 0 ? value : { ...value, ...Object.fromEntries(missing.map((key) => [key, null])) };
}

/** Applies `normalize` to each element of a JSON array; any other value passes through unchanged. */
export function eachWithNulls(value: unknown, normalize: (item: unknown) => unknown): unknown {
  return Array.isArray(value) ? value.map(normalize) : value;
}

/** Applies `normalize` to the `key` member of a JSON object; any other value passes through unchanged. */
export function memberWithNulls(value: unknown, key: string, normalize: (item: unknown) => unknown): unknown {
  return isRecord(value) && key in value ? { ...value, [key]: normalize(value[key]) } : value;
}
