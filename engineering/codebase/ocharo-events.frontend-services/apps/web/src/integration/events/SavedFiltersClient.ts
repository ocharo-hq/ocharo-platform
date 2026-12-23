import { ApiFailureFactory, createApiClient, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';
import { EventsCsrfHeader } from '@wod-sdk-beta/fe-events/kit';

import { savedFiltersOf, savedFiltersPath, type SavedFilters } from '@/domain/events/models/SavedFilters';
import { identityStrategy } from '@/integration/common/IdentitySession';

/** The person's saved set as the backend answers it: the choices and when they were last saved. */
export interface SavedFiltersRecord {
  readonly filters: SavedFilters;
  readonly updatedAtUtc: string;
}

/** One call's answer: its value, or the failure the transport or the service gave. No call throws. */
export type SavedFiltersResult<T> = Result<T, ApiFailure>;

/** Defines the calls on the person's saved events filters in an organization. */
export interface SavedFiltersClient {
  /** `GET`: the saved set, or `null` when nothing is saved. */
  read(): Promise<SavedFiltersResult<SavedFiltersRecord | null>>;
  /** `PUT`: replaces the saved set with `filters`, and answers what is now saved. */
  write(filters: SavedFilters, signal?: AbortSignal): Promise<SavedFiltersResult<SavedFiltersRecord>>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** @internal Accepts a saved set as the service sends it; a key it leaves out reads as none. */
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

/** @internal Runs one call and turns anything it throws into a transport failure. */
async function settled<T>(call: () => Promise<SavedFiltersResult<T>>): Promise<SavedFiltersResult<T>> {
  try {
    return await call();
  } catch {
    return ResultExtensions.fail(ApiFailureFactory.create('transport'));
  }
}

/** Creates the client of the signed-in person's saved filters in an organization; no call throws. */
export function createSavedFiltersClient(organizationId: string): SavedFiltersClient {
  const path = savedFiltersPath(organizationId);
  const api = createApiClient({
    antiforgery: { headerName: EventsCsrfHeader, getToken: () => identityStrategy.getCsrfToken() || null },
    // A write outlives the tab it was made in.
    fetch: (input, init) => globalThis.fetch(input, { ...init, keepalive: init?.method === 'PUT' }),
  });
  return {
    read: () => settled(() => api.get(path, { decode: decodeMaybeRecord })),
    write: (filters, signal) =>
      settled(() =>
        api.put(path, { body: { filters: savedFiltersOf(filters) }, decode: decodeRecord, signal: signal ?? null }),
      ),
  };
}
