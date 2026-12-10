import { ApiFailureFactory, createApiClient, type ApiFailure } from '@wow-two-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wow-two-beta/fe/foundation/results';
import { EventsCsrfHeader } from '@wow-two-beta/fe-events/kit';

import { savedFiltersOf, savedFiltersPath, type SavedFilters } from '@/domain/events/SavedFilters';
import { identityStrategy } from '@/integration/common/IdentitySession';

/** The person's saved set as the backend answers it: the choices and when they were last saved. */
export interface SavedFiltersRecord {
  readonly filters: SavedFilters;
  readonly updatedAtUtc: string;
}

/** One call's answer: its value, or the failure the transport or the service gave. No call throws. */
export type SavedFiltersResult<T> = Result<T, ApiFailure>;

/** The three calls on the person's saved events filters in an organization. */
export interface SavedFiltersClient {
  /** `GET`: the saved set, or `null` when nothing is saved. */
  read(): Promise<SavedFiltersResult<SavedFiltersRecord | null>>;
  /** `PUT`: replaces the saved set with `filters`, and answers what is now saved. */
  write(filters: SavedFilters): Promise<SavedFiltersResult<SavedFiltersRecord>>;
  /** `DELETE`: removes the saved set; there is then nothing saved. Nothing calls it now: "Clear all" writes the empty set instead. */
  clear(): Promise<SavedFiltersResult<void>>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** @internal Accepts a saved set as the service sends it; a key it leaves out reads as none, anything else is a protocol failure. */
function decodeRecord(value: unknown): SavedFiltersResult<SavedFiltersRecord> {
  if (!isRecord(value) || !isRecord(value.filters)) return ResultExtensions.fail(ApiFailureFactory.create('protocol'));
  return ResultExtensions.ok({
    filters: savedFiltersOf(value.filters),
    updatedAtUtc: typeof value.updatedAtUtc === 'string' ? value.updatedAtUtc : '',
  });
}

/** @internal Accepts what `GET` answers: a saved set, or `null` for none. */
function decodeMaybeRecord(value: unknown): SavedFiltersResult<SavedFiltersRecord | null> {
  return value === null ? ResultExtensions.ok(null) : decodeRecord(value);
}

/** @internal Runs one call and turns anything it throws into a transport failure, so a caller only ever reads a result. */
async function settled<T>(call: () => Promise<SavedFiltersResult<T>>): Promise<SavedFiltersResult<T>> {
  try {
    return await call();
  } catch {
    return ResultExtensions.fail(ApiFailureFactory.create('transport'));
  }
}

/**
 * The saved events filters of the signed-in person in an organization
 * (`/api/organizations/{id}/me/events-filters`, `{ data }` envelope): the session cookie and, on a write, its CSRF
 * token, over the fe sdk's API client like this app's other clients. A call answers a result and never throws, so a
 * failing read or write is the caller's to ignore; a 400, 401 or 404 problem body, a refused connection and an answer of
 * another shape are all a failure.
 */
export function createSavedFiltersClient(organizationId: string): SavedFiltersClient {
  const path = savedFiltersPath(organizationId);
  const api = createApiClient({
    antiforgery: { headerName: EventsCsrfHeader, getToken: () => identityStrategy.getCsrfToken() || null },
  });
  return {
    read: () => settled(() => api.get(path, { decode: decodeMaybeRecord })),
    write: (filters) =>
      settled(() => api.put(path, { body: { filters: savedFiltersOf(filters) }, decode: decodeRecord })),
    clear: () => settled(() => api.delete(path, { response: 'empty' })),
  };
}
