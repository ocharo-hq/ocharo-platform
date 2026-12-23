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

/** What the route answers: the stored set, `null` for none, and the revision it stands at. */
export interface StoredSavedFilters {
  readonly record: SavedFiltersRecord | null;
  /** 0 with nothing stored; `null` from a service that counts no revisions. */
  readonly revision: number | null;
}

/** One call's answer: its value, or the failure the transport or the service gave. No call throws. */
export type SavedFiltersResult<T> = Result<T, ApiFailure>;

/** Defines what a save may carry besides the filters. */
export interface SavedFiltersWriteOptions {
  /** The revision the set was chosen over; `null` replaces whatever is stored. */
  readonly expectedRevision?: number | null;
  readonly signal?: AbortSignal;
}

/** Defines the calls on the person's saved events filters in an organization. */
export interface SavedFiltersClient {
  /** `GET`: the stored set and its revision. */
  read(): Promise<SavedFiltersResult<StoredSavedFilters>>;
  /** `PUT`: replaces the saved set with `filters`; 409 when `expectedRevision` is no longer the stored one. */
  write(filters: SavedFilters, options?: SavedFiltersWriteOptions): Promise<SavedFiltersResult<StoredSavedFilters>>;
}

/** Whether a refusal is about the session alone: it has ended, or was renewed under this tab's antiforgery token. */
export function isSessionRefusal({ status, problem }: ApiFailure): boolean {
  return status === 401 || problem?.code === 'AntiforgeryValidationFailed';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const protocolFailure = <T>(): SavedFiltersResult<T> => ResultExtensions.fail(ApiFailureFactory.create('protocol'));

/** @internal Accepts a saved set as the service sends it; a key it leaves out reads as none. */
function decodeRecord(value: unknown): SavedFiltersResult<SavedFiltersRecord> {
  if (!isRecord(value) || !isRecord(value.filters)) return protocolFailure();
  return ResultExtensions.ok({
    filters: savedFiltersOf(value.filters),
    updatedAtUtc: typeof value.updatedAtUtc === 'string' ? value.updatedAtUtc : '',
  });
}

/** @internal Accepts the whole answer: the set or `null` under `data`, and the revision beside it. */
function decodeStored(value: unknown): SavedFiltersResult<StoredSavedFilters> {
  if (!isRecord(value) || !('data' in value)) return protocolFailure();
  const revision = typeof value.revision === 'number' ? value.revision : null;
  if (value.data === null) return ResultExtensions.ok({ record: null, revision });
  const record = decodeRecord(value.data);
  return record.ok ? ResultExtensions.ok({ record: record.value, revision }) : record;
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
    read: () => settled(() => api.get(path, { unwrap: false, decode: decodeStored })),
    write: (filters, { expectedRevision = null, signal } = {}) =>
      settled(() =>
        api.put(path, {
          body: { filters: savedFiltersOf(filters), ...(expectedRevision === null ? {} : { expectedRevision }) },
          unwrap: false,
          decode: decodeStored,
          signal: signal ?? null,
        }),
      ),
  };
}
