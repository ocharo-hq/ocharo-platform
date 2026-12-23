import { createApiClient, ApiFailureFactory, type ApiDecoder } from '@wod-sdk-beta/fe/foundation/http';
import { withTotal } from '../common/ListRows';
import { limitedSignal, watchStalls } from '../common/RequestLimits';
import type { SessionTransport } from '../common/WorkspaceApi';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { eachWithNulls, memberWithNulls, withNulls } from '@/integration/common/WireNulls';
import { hasStrings, isCount, isRecord, isRevision } from '@/domain/common/WireGuards';

import { uploadProgressFetch, type UploadProgress } from './UploadProgressFetch';

import {
  isContactChannel,
  isMediaCapture,
  isSupplierStage,
  sourcingLimits,
  type ContactRoute,
  type MediaCapture,
  type MediaFilter,
  type MediaUpdateInput,
  type PersonInput,
  type RouteInput,
  type SourcingMedia,
  type SourcingMediaSummary,
  type SourcingUploadResult,
  type Supplier,
  type SupplierFilter,
  type SupplierInput,
  type SupplierPerson,
  type SupplierSummary,
} from '@/domain/sourcing/models/Sourcing';

const nullableStrings = (v: Record<string, unknown>, keys: string[]) =>
  keys.every((key) => v[key] === null || typeof v[key] === 'string');
const nullableNumber = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));
/** @internal Restores the null members the wire leaves out, then checks the result. */
function decode<T>(guard: (v: unknown) => v is T, normalize: (v: unknown) => unknown = (v) => v): ApiDecoder<T> {
  return (value) => {
    const normalized = normalize(value);
    return guard(normalized)
      ? ResultExtensions.ok(normalized)
      : ResultExtensions.fail(ApiFailureFactory.create('protocol'));
  };
}
const list =
  <T>(guard: (v: unknown) => v is T) =>
  (v: unknown): v is T[] =>
    Array.isArray(v) && v.every(guard);

export const isSupplierSummary = (v: unknown): v is SupplierSummary =>
  isRecord(v) &&
  hasStrings(v, ['id', 'name', 'updatedAt']) &&
  nullableStrings(v, ['key', 'country', 'city', 'coverMediaId']) &&
  isSupplierStage(v.stage) &&
  (v.primaryRoute === null ||
    (isRecord(v.primaryRoute) &&
      isContactChannel(v.primaryRoute.channel) &&
      typeof v.primaryRoute.destination === 'string')) &&
  isCount(v.routeCount) &&
  isCount(v.personCount) &&
  isCount(v.mediaCount) &&
  isRevision(v.revision);
export const isSupplierPerson = (v: unknown): v is SupplierPerson =>
  isRecord(v) &&
  hasStrings(v, ['id', 'supplierId', 'name', 'notes', 'createdAt', 'updatedAt']) &&
  nullableStrings(v, ['role']) &&
  isRevision(v.revision);
export const isContactRoute = (v: unknown): v is ContactRoute =>
  isRecord(v) &&
  hasStrings(v, ['id', 'supplierId', 'destination', 'notes', 'createdAt', 'updatedAt']) &&
  nullableStrings(v, ['personId', 'label', 'sourceUrl']) &&
  isContactChannel(v.channel) &&
  typeof v.verified === 'boolean' &&
  typeof v.isPrimary === 'boolean' &&
  isRevision(v.revision);
export const isSupplier = (v: unknown): v is Supplier =>
  isRecord(v) &&
  hasStrings(v, ['id', 'name', 'notes', 'createdAt', 'updatedAt']) &&
  nullableStrings(v, ['key', 'country', 'city', 'website']) &&
  isSupplierStage(v.stage) &&
  list(isSupplierPerson)(v.people) &&
  list(isContactRoute)(v.routes) &&
  isRevision(v.revision);
export const isSourcingMedia = (v: unknown): v is SourcingMedia =>
  isRecord(v) &&
  hasStrings(v, ['id', 'sha256', 'contentType', 'originalName', 'caption', 'createdAt', 'updatedAt']) &&
  nullableStrings(v, ['supplierId', 'sourceLabel', 'sourceMessageId', 'receivedAt', 'takenAt']) &&
  isCount(v.byteSize) &&
  nullableNumber(v.width) &&
  nullableNumber(v.height) &&
  typeof v.hasThumbnail === 'boolean' &&
  isMediaCapture(v.capture) &&
  typeof v.hasLocation === 'boolean' &&
  isRevision(v.revision);
const isSummary = (v: unknown): v is SourcingMediaSummary => isRecord(v) && isCount(v.total) && isCount(v.unassigned);
const isUpload = (v: unknown): v is SourcingUploadResult =>
  isRecord(v) &&
  isSourcingMedia(v.media) &&
  typeof v.duplicate === 'boolean' &&
  Array.isArray(v.nearDuplicateIds) &&
  v.nearDuplicateIds.every((id) => typeof id === 'string');
const isDeleted = (v: unknown): v is { id: string } => isRecord(v) && typeof v.id === 'string';
const isAssigned = (v: unknown): v is { updated: number } => isRecord(v) && isCount(v.updated);

/** @internal The members of each record the wire leaves out when null. */
const supplierSummary = (v: unknown) => withNulls(v, ['key', 'country', 'city', 'coverMediaId', 'primaryRoute']);
const person = (v: unknown) => withNulls(v, ['role']);
const route = (v: unknown) => withNulls(v, ['personId', 'label', 'sourceUrl']);
const supplier = (v: unknown) =>
  memberWithNulls(
    memberWithNulls(withNulls(v, ['key', 'country', 'city', 'website']), 'people', (people) =>
      eachWithNulls(people, person),
    ),
    'routes',
    (routes) => eachWithNulls(routes, route),
  );
const media = (v: unknown) =>
  withNulls(v, ['supplierId', 'width', 'height', 'sourceLabel', 'sourceMessageId', 'receivedAt', 'takenAt']);
const upload = (v: unknown) => memberWithNulls(v, 'media', media);

/** @internal Follows no redirect: a link to WoD Files already says that the file is there. */
const unfollowedFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, { ...init, redirect: 'manual' });
  return response.type === 'opaqueredirect' ? new Response(null, { status: 204 }) : response;
};

export interface UploadOptions {
  supplierId: string | null;
  capture: MediaCapture;
  caption: string;
}

/** Creates the Sourcing transport. It records outreach only; nothing here contacts a supplier. */
export function createSourcingApi(csrf: () => string, session: SessionTransport = {}) {
  const clientOptions = { credentials: 'same-origin' as const, ...session, retry: false as const };
  const client = createApiClient(clientOptions);
  const checker = createApiClient({ ...clientOptions, fetch: unfollowedFetch });
  const base = (o: string) => `/api/organizations/${encodeURIComponent(o)}/sourcing`;
  const id = encodeURIComponent;
  const write = (signal: AbortSignal) => ({
    signal: limitedSignal(signal),
    headers: { 'X-CSRF-TOKEN': csrf() },
  });
  return {
    listSuppliers: async (
      o: string,
      filter: SupplierFilter & { limit: number; offset: number },
      signal: AbortSignal,
    ) => {
      const query = new URLSearchParams();
      if (filter.query.trim()) query.set('query', filter.query.trim());
      if (filter.stage) query.set('stage', filter.stage);
      query.set('limit', String(filter.limit));
      query.set('offset', String(filter.offset));
      return withTotal(
        await client.detailed.get(`${base(o)}/suppliers?${query}`, {
          signal: limitedSignal(signal),
          decode: decode(list(isSupplierSummary), (v) => eachWithNulls(v, supplierSummary)),
        }),
      );
    },
    createSupplier: (o: string, input: SupplierInput, signal: AbortSignal) =>
      client.post(`${base(o)}/suppliers`, { ...write(signal), body: input, decode: decode(isSupplier, supplier) }),
    getSupplier: (o: string, supplierId: string, signal: AbortSignal) =>
      client.get(`${base(o)}/suppliers/${id(supplierId)}`, {
        signal: limitedSignal(signal),
        decode: decode(isSupplier, supplier),
      }),
    updateSupplier: (
      o: string,
      supplierId: string,
      expectedRevision: number,
      input: SupplierInput,
      signal: AbortSignal,
    ) =>
      client.put(`${base(o)}/suppliers/${id(supplierId)}`, {
        ...write(signal),
        body: { expectedRevision, ...input },
        decode: decode(isSupplier, supplier),
      }),
    createPerson: (o: string, supplierId: string, input: PersonInput, signal: AbortSignal) =>
      client.post(`${base(o)}/suppliers/${id(supplierId)}/people`, {
        ...write(signal),
        body: input,
        decode: decode(isSupplierPerson, person),
      }),
    updatePerson: (o: string, personId: string, expectedRevision: number, input: PersonInput, signal: AbortSignal) =>
      client.put(`${base(o)}/people/${id(personId)}`, {
        ...write(signal),
        body: { expectedRevision, ...input },
        decode: decode(isSupplierPerson, person),
      }),
    deletePerson: (o: string, personId: string, expectedRevision: number, signal: AbortSignal) =>
      client.delete(`${base(o)}/people/${id(personId)}?expectedRevision=${expectedRevision}`, {
        ...write(signal),
        decode: decode(isDeleted),
      }),
    createRoute: (o: string, supplierId: string, input: RouteInput, signal: AbortSignal) =>
      client.post(`${base(o)}/suppliers/${id(supplierId)}/routes`, {
        ...write(signal),
        body: input,
        decode: decode(isContactRoute, route),
      }),
    updateRoute: (o: string, routeId: string, expectedRevision: number, input: RouteInput, signal: AbortSignal) =>
      client.put(`${base(o)}/routes/${id(routeId)}`, {
        ...write(signal),
        body: { expectedRevision, ...input },
        decode: decode(isContactRoute, route),
      }),
    deleteRoute: (o: string, routeId: string, expectedRevision: number, signal: AbortSignal) =>
      client.delete(`${base(o)}/routes/${id(routeId)}?expectedRevision=${expectedRevision}`, {
        ...write(signal),
        decode: decode(isDeleted),
      }),
    listMedia: async (o: string, filter: MediaFilter, page: { limit: number; offset: number }, signal: AbortSignal) => {
      const query = new URLSearchParams();
      if (filter.kind === 'supplier') query.set('supplierId', filter.supplierId);
      else if (filter.kind === 'inbox') query.set('unassigned', 'true');
      query.set('limit', String(page.limit));
      query.set('offset', String(page.offset));
      return withTotal(
        await client.detailed.get(`${base(o)}/media?${query}`, {
          signal: limitedSignal(signal),
          decode: decode(list(isSourcingMedia), (v) => eachWithNulls(v, media)),
        }),
      );
    },
    mediaSummary: (o: string, signal: AbortSignal) =>
      client.get(`${base(o)}/media/summary`, { signal: limitedSignal(signal), decode: decode(isSummary) }),
    uploadMedia: async (
      o: string,
      file: File,
      options: UploadOptions,
      signal: AbortSignal,
      onProgress?: UploadProgress,
    ) => {
      const body = new FormData();
      body.append('file', file, file.name);
      if (options.supplierId) body.append('supplierId', options.supplierId);
      body.append('capture', options.capture);
      if (options.caption) body.append('caption', options.caption);
      const request = { headers: write(signal).headers, body, decode: decode(isUpload, upload) };
      // The queue sends several files at once, so without progress each is given its share of the slowest uplink.
      if (!onProgress)
        return client.post(`${base(o)}/media`, {
          ...request,
          signal: limitedSignal(signal, file.size * sourcingLimits.concurrentUploads),
        });
      const stalls = watchStalls(signal);
      const progress: UploadProgress = (sent, total) => {
        stalls.sent(sent);
        onProgress(sent, total);
      };
      const sender = createApiClient({ ...clientOptions, fetch: uploadProgressFetch(progress) });
      return sender.post(`${base(o)}/media`, { ...request, signal: stalls.signal }).finally(stalls.stop);
    },
    updateMedia: (o: string, mediaId: string, expectedRevision: number, input: MediaUpdateInput, signal: AbortSignal) =>
      client.put(`${base(o)}/media/${id(mediaId)}`, {
        ...write(signal),
        body: { expectedRevision, ...input },
        decode: decode(isSourcingMedia, media),
      }),
    assignMedia: (o: string, mediaIds: string[], supplierId: string | null, signal: AbortSignal) =>
      client.post(`${base(o)}/media/assign`, {
        ...write(signal),
        body: { mediaIds, supplierId },
        decode: decode(isAssigned),
      }),
    deleteMedia: (o: string, mediaId: string, expectedRevision: number, signal: AbortSignal) =>
      client.delete(`${base(o)}/media/${id(mediaId)}?expectedRevision=${expectedRevision}`, {
        ...write(signal),
        decode: decode(isDeleted),
      }),
    /** Asks whether a file can be read now, for one byte of it. */
    checkMedia: (o: string, mediaId: string, signal: AbortSignal) =>
      checker.get(`${base(o)}/media/${id(mediaId)}/content`, {
        signal: limitedSignal(signal),
        headers: { Range: 'bytes=0-0' },
        response: 'blob',
      }),
    contentUrl: (o: string, mediaId: string) => `${base(o)}/media/${id(mediaId)}/content`,
    thumbnailUrl: (o: string, mediaId: string) => `${base(o)}/media/${id(mediaId)}/thumbnail`,
  };
}
export type SourcingApi = ReturnType<typeof createSourcingApi>;
