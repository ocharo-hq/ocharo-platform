import type { ApiClient, Page } from '@wod-sdk-beta/fe/foundation/http';
import type {
  ProductRelease,
  ReleaseChange,
  ReleaseChanges,
  ReleaseChangeSet,
} from '../../domain/releases/ProductReleases';
import { isRecord, person, shape } from '../common/EnvelopeDecoder';
import { catalogueHttp } from '../common/IdentitySession';

type Raw = Record<string, unknown>;

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const isRelease = (value: unknown) =>
  isRecord(value) && typeof value.id === 'string' && Number.isSafeInteger(value.revision);

const isReleasePage = (value: unknown) =>
  isRecord(value) &&
  Array.isArray(value.items) &&
  value.items.every(isRelease) &&
  Number.isSafeInteger(value.totalCount);

/** Restores the null fields the API's JSON leaves out of a release. */
function productRelease(raw: Raw): ProductRelease {
  return {
    ...(raw as unknown as ProductRelease),
    publishedBy: person(raw.publishedBy),
    isMadeBySystem: raw.isMadeBySystem === true,
    sourceReleaseId: text(raw.sourceReleaseId),
    withdrawnAtUtc: text(raw.withdrawnAtUtc),
    withdrawnBy: person(raw.withdrawnBy),
    withdrawalReason: text(raw.withdrawalReason),
    isLive: raw.isLive === true,
    hasSnapshot: raw.hasSnapshot === true,
  };
}

function change(raw: Raw): ReleaseChange {
  const id = String(raw.id);
  return {
    id,
    name: text(raw.name) ?? id,
    addedLocales: strings(raw.addedLocales),
    removedLocales: strings(raw.removedLocales),
    fields: strings(raw.fields),
  };
}

function changeSet(raw: unknown): ReleaseChangeSet {
  const set = isRecord(raw) ? raw : {};
  const items = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord).map(change) : []);
  return { added: items(set.added), changed: items(set.changed), removed: items(set.removed) };
}

function releaseChanges(raw: Raw): ReleaseChanges {
  return {
    ...(raw as unknown as ReleaseChanges),
    liveRelease: isRecord(raw.liveRelease) ? productRelease(raw.liveRelease) : null,
    products: changeSet(raw.products),
    collections: changeSet(raw.collections),
    feed: strings(raw.feed),
  };
}

/** Defines which page of the history is read. */
export interface ReleasePageRequest {
  /** The page, from 1. */
  readonly pageNumber: number;
  /** How many releases a page holds; the API serves at most 100. */
  readonly pageSize: number;
}

/** Represents the confirmed changes of a publish: exactly those the fingerprint names. */
export interface ReleasePublication {
  readonly fingerprint: string;
  readonly note: string;
  readonly allowRemovals: boolean;
}

/** Creates the client of product releases, which decide what the public feed serves; no write is retried. */
export function createProductReleaseApi(client: ApiClient = catalogueHttp) {
  const root = '/api/catalogue/releases';
  const path = (id: string) => `${root}/${encodeURIComponent(id)}`;
  const decodeChanges = shape(
    (value) => isRecord(value) && typeof value.fingerprint === 'string' && typeof value.hasChanges === 'boolean',
    releaseChanges,
  );
  return {
    /** `GET /api/catalogue/releases`: one page of the releases, newest first, with how many there are. */
    list({ pageNumber, pageSize }: ReleasePageRequest, signal?: AbortSignal) {
      return client.get<Page<ProductRelease>>(root, {
        query: { pageNumber, pageSize },
        signal,
        decode: shape(isReleasePage, (page: Page<Raw>) => ({ ...page, items: page.items.map(productRelease) })),
      });
    },
    /** `GET /api/catalogue/releases/changes`: what a publish now would change on the public sites. */
    changes(signal?: AbortSignal) {
      return client.get<ReleaseChanges>(`${root}/changes`, { signal, decode: decodeChanges });
    },
    /** `POST /api/catalogue/releases`: publishes exactly the changes the fingerprint names. */
    publish(body: ReleasePublication) {
      return client.post<ProductRelease>(root, { body, decode: shape(isRelease, productRelease) });
    },
    /** `POST /api/catalogue/releases/{id}/withdraw`: takes the live release off the public feed. */
    withdraw(id: string, reason: string) {
      return client.post<ProductRelease>(`${path(id)}/withdraw`, {
        body: { reason },
        decode: shape(isRelease, productRelease),
      });
    },
    /** `GET /api/catalogue/releases/{id}/changes`: what putting an older release back would change. */
    returnChanges(id: string, signal?: AbortSignal) {
      return client.get<ReleaseChanges>(`${path(id)}/changes`, { signal, decode: decodeChanges });
    },
    /** `POST /api/catalogue/releases/{id}/activate`: makes a new release that shows what an older one showed. */
    activate(id: string, body: ReleasePublication) {
      return client.post<ProductRelease>(`${path(id)}/activate`, { body, decode: shape(isRelease, productRelease) });
    },
  } as const;
}

export type ProductReleaseApi = ReturnType<typeof createProductReleaseApi>;

/** The product releases over the session's transport. */
export const productReleaseApi = createProductReleaseApi();
