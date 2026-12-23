import { ApiFailureFactory, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';
import type { CataloguePerson } from '../../domain/shared/CataloguePerson';

/** Whether a value is a JSON object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Restores the person an answer names; the API leaves one out when nobody was recorded. */
export function person(raw: unknown): CataloguePerson | null {
  if (!isRecord(raw) || typeof raw.subject !== 'string') return null;
  return { subject: raw.subject, name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : null };
}

/** Builds a decoder that maps the envelope's `data` when `check` accepts it; else a protocol failure. */
export function shape<T>(
  check: (value: unknown) => boolean,
  map: (value: never) => T = (value) => value as T,
): (value: unknown) => Result<T, ApiFailure> {
  return (value) =>
    check(value)
      ? ResultExtensions.ok(map(value as never))
      : ResultExtensions.fail(ApiFailureFactory.create('protocol'));
}
