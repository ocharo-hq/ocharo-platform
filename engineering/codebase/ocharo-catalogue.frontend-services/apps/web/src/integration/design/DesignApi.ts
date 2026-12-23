import type { ApiClient, ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';
import { catalogueSettings, productDetail } from '../catalogue/CatalogueWire';
import { isRecord, person, shape } from '../common/EnvelopeDecoder';
import { catalogueHttp } from '../common/IdentitySession';
import type { DesignSource } from '../../domain/design/CatalogueDesign';
import { decodePublishedCatalogue, type PublishedCatalogue } from '../../domain/public/PublishedCatalogue';
import type { CataloguePerson } from '../../domain/shared/CataloguePerson';
import {
  validateSnapshot,
  type DesignDocument,
  type DesignSnapshot,
  type DesignSummary,
} from '../../domain/design/EditorModels';
import type { CatalogueRenderBundle } from './DesignExport';
import { withDeadline } from './RequestDeadline';

/** How long one design request may run before the designer stops waiting for it (ms). */
export const DesignRequestTimeoutMs = 60_000;
/** How long a prepared release's upload may run (ms). */
export const ReleaseUploadTimeoutMs = 600_000;

/** Represents what a release must be rendered from: the saved revision, its fingerprint and its PDF pages. */
export interface Preparation {
  designRevision: number;
  fingerprint: string;
  pdfPageIds: string[];
}
/** Represents a product an edition leaves out, with the first rule it breaks. */
export interface ReleaseExclusion {
  id: string;
  /** One of `ExclusionReason`, or a rule this app does not know yet. */
  reason: string;
}
/** Represents a product as an edition froze it. */
export interface ReleaseProduct {
  id: string;
  name: string | null;
  revision: number;
}
/** Represents a page of an edition's PDF with its rendered files. */
export interface ReleasePage {
  id: string;
  title: string;
  widthMm: number;
  heightMm: number;
  pngAsset: string;
  pdfAsset: string;
}
/** Represents a prepared edition with everything a publish makes public. */
export interface PreparedRelease {
  id: string;
  designId: string;
  designRevision: number;
  slug: string;
  locale: string;
  title: string;
  createdAtUtc: string;
  products: ReleaseProduct[];
  pages: ReleasePage[];
  pdfAsset: string | null;
  /** The website readers would open, or null when the edition is a PDF only. */
  web: PublishedCatalogue | null;
  /** The products it leaves out, or null for an edition prepared before the API recorded them. */
  excludedProducts: ReleaseExclusion[] | null;
}
/** Represents one edition in a catalogue's history: prepared, published or withdrawn. */
export interface ReleaseSummary {
  id: string;
  designRevision: number;
  slug: string;
  locale: string;
  createdAtUtc: string;
  /** Who prepared it; null when nobody was recorded, as in the two below. */
  preparedBy: CataloguePerson | null;
  /** When it was published last, and by whom. */
  publishedAtUtc: string | null;
  publishedBy: CataloguePerson | null;
  /** When it was published the first time, and by whom; null unless it was published again since. */
  firstPublishedAtUtc: string | null;
  firstPublishedBy: CataloguePerson | null;
  withdrawnAtUtc: string | null;
  withdrawnBy: CataloguePerson | null;
  /** Whether its language's public address opens it. */
  isCurrent: boolean;
  /** Whether the catalogue, one of its products or the settings were saved since, so that a publish is refused. */
  isOutdated: boolean;
  /** The products it leaves out, or null for an edition prepared before the API recorded them. */
  excludedProducts: ReleaseExclusion[] | null;
}
/** Represents one saved revision in a catalogue's history. */
export interface DesignRevision {
  revision: number;
  title: string;
  savedAtUtc: string;
  /** Who saved it; null when nobody was recorded. */
  savedBy: CataloguePerson | null;
}
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const exclusions = (value: unknown): ReleaseExclusion[] | null =>
  Array.isArray(value) ? (value as ReleaseExclusion[]) : null;
/** Restores the null fields the API's JSON leaves out of an edition in the history. */
function releaseSummary(raw: Record<string, unknown>): ReleaseSummary {
  return {
    ...(raw as unknown as ReleaseSummary),
    preparedBy: person(raw.preparedBy),
    publishedAtUtc: text(raw.publishedAtUtc),
    publishedBy: person(raw.publishedBy),
    firstPublishedAtUtc: text(raw.firstPublishedAtUtc),
    firstPublishedBy: person(raw.firstPublishedBy),
    withdrawnAtUtc: text(raw.withdrawnAtUtc),
    withdrawnBy: person(raw.withdrawnBy),
    isCurrent: raw.isCurrent === true,
    isOutdated: raw.isOutdated === true,
    excludedProducts: exclusions(raw.excludedProducts),
  };
}
/** Restores the null person the API's JSON leaves out of a saved revision. */
function designRevision(raw: Record<string, unknown>): DesignRevision {
  return { ...(raw as unknown as DesignRevision), savedBy: person(raw.savedBy) };
}
/** Maps a prepared edition; its website reads as a published one does, so that the review shows what readers get. */
function preparedRelease(raw: Record<string, unknown>): PreparedRelease {
  const release = raw as unknown as PreparedRelease;
  const products = (Array.isArray(raw.products) ? raw.products : []).filter(isRecord);
  const { id, slug, locale, createdAtUtc } = release;
  return {
    ...release,
    products: products.map((product) => ({
      id: String(product.id),
      name: text(product.name),
      revision: Number(product.revision),
    })),
    pdfAsset: text(raw.pdfAsset),
    web: raw.web ? decodePublishedCatalogue({ ...raw, pdf: null, updatedAt: createdAtUtc }, slug, locale, id) : null,
    excludedProducts: exclusions(raw.excludedProducts),
  };
}
/** Builds the address a member reads an edition's file at, before and after it is public. */
export function releaseAssetUrl(
  { designId, id }: PreparedRelease,
  asset: string,
  variant: '' | '/preview' = '',
): string {
  const [design, release, file] = [designId, id, asset].map(encodeURIComponent);
  return `/api/catalogue/designs/${design}/releases/${release}/assets/${file}${variant}`;
}
/** Maps the designer's source: every product with its null fields restored, and the settings. */
function designSource(raw: Record<string, unknown>): DesignSource {
  return {
    products: (raw.products as never[]).map(productDetail),
    settings: catalogueSettings(raw.settings as never),
  };
}
function validDocument(v: unknown) {
  if (!isRecord(v) || typeof v.id !== 'string' || typeof v.title !== 'string' || !Number.isSafeInteger(v.revision))
    return false;
  try {
    validateSnapshot(v.snapshot);
    return true;
  } catch {
    return false;
  }
}
/** Creates the client of the saved catalogues, their revisions and their releases; no call throws. */
export function createDesignApi(client: ApiClient = catalogueHttp) {
  const root = '/api/catalogue/designs',
    path = (id: string) => `${root}/${encodeURIComponent(id)}`,
    bounded = (signal?: AbortSignal) => withDeadline(DesignRequestTimeoutMs, signal);
  const isRelease = (v: unknown) => isRecord(v) && typeof v.id === 'string';
  const isPrepared = (v: unknown) => isRelease(v) && Array.isArray((v as Record<string, unknown>).pages);
  return {
    /** `GET /api/catalogue/designs`: the saved catalogues, newest first; `archived` adds the archived ones. */
    list: (signal?: AbortSignal, archived = false): Promise<Result<DesignSummary[], ApiFailure>> =>
      client.get<DesignSummary[]>(root, {
        query: archived ? { archived } : undefined,
        signal: bounded(signal),
        decode: shape(Array.isArray),
      }),
    /** `GET /api/catalogue/designs/{id}`: one catalogue with its validated snapshot. */
    get: (id: string, signal?: AbortSignal): Promise<Result<DesignDocument, ApiFailure>> =>
      client.get<DesignDocument>(path(id), { signal: bounded(signal), decode: shape(validDocument) }),
    /** `GET /api/catalogue/design-source`: every product and the settings the designers place. */
    source: (signal?: AbortSignal): Promise<Result<DesignSource, ApiFailure>> =>
      client.get<DesignSource>('/api/catalogue/design-source', {
        signal: bounded(signal),
        decode: shape((v) => isRecord(v) && Array.isArray(v.products) && isRecord(v.settings), designSource),
      }),
    /** `POST /api/catalogue/designs` creates a catalogue; `PUT /api/catalogue/designs/{id}` saves one at a revision. */
    save: (
      id: string | null,
      title: string,
      snapshot: DesignSnapshot,
      expectedRevision?: number,
    ): Promise<Result<DesignDocument, ApiFailure>> => {
      const body = {
        title,
        snapshot: validateSnapshot(snapshot),
        ...(expectedRevision !== undefined ? { expectedRevision } : {}),
      };
      const request = { body, signal: bounded(), decode: shape<DesignDocument>(validDocument) };
      return id ? client.put<DesignDocument>(path(id), request) : client.post<DesignDocument>(root, request);
    },
    /** `POST /api/catalogue/designs/{id}/duplicate`: copies a catalogue. */
    duplicate: (id: string): Promise<Result<DesignDocument, ApiFailure>> =>
      client.post<DesignDocument>(`${path(id)}/duplicate`, {
        body: {},
        signal: bounded(),
        decode: shape(validDocument),
      }),
    /** `DELETE /api/catalogue/designs/{id}?expectedRevision=`: archives a catalogue at its revision. */
    archive: (id: string, revision: number): Promise<Result<void, ApiFailure>> =>
      client.delete(`${path(id)}?expectedRevision=${revision}`, { signal: bounded(), response: 'empty' }),
    /** `POST /api/catalogue/designs/{id}/restore`: brings an archived catalogue back; its releases stay withdrawn. */
    restore: (id: string, revision: number): Promise<Result<DesignDocument, ApiFailure>> =>
      client.post<DesignDocument>(`${path(id)}/restore`, {
        body: { expectedRevision: revision },
        signal: bounded(),
        decode: shape(validDocument),
      }),
    /** `GET /api/catalogue/designs/{id}/releases`: the catalogue's prepared and published editions. */
    releases: (id: string, signal?: AbortSignal): Promise<Result<ReleaseSummary[], ApiFailure>> =>
      client.get<ReleaseSummary[]>(`${path(id)}/releases`, {
        signal: bounded(signal),
        decode: shape(Array.isArray, (list: Record<string, unknown>[]) => list.map(releaseSummary)),
      }),
    /** `GET /api/catalogue/designs/{id}/releases/{release}`: an edition with its products and pages, to review. */
    release: (id: string, release: string, signal?: AbortSignal): Promise<Result<PreparedRelease, ApiFailure>> =>
      client.get<PreparedRelease>(`${path(id)}/releases/${encodeURIComponent(release)}`, {
        signal: bounded(signal),
        decode: shape(isPrepared, preparedRelease),
      }),
    /** `POST /api/catalogue/designs/{id}/withdraw`: withdraws every published edition, in every language. */
    withdraw: (id: string, revision: number): Promise<Result<void, ApiFailure>> =>
      client.post(`${path(id)}/withdraw`, {
        body: { expectedRevision: revision },
        signal: bounded(),
        response: 'empty',
      }),
    /** `GET /api/catalogue/designs/{id}/revisions`: the catalogue's saved revisions. */
    revisions: (id: string): Promise<Result<DesignRevision[], ApiFailure>> =>
      client.get<DesignRevision[]>(`${path(id)}/revisions`, {
        signal: bounded(),
        decode: shape(Array.isArray, (list: Record<string, unknown>[]) => list.map(designRevision)),
      }),
    /** `GET /api/catalogue/designs/{id}/revisions/{revision}`: one saved revision's document. */
    revision: (id: string, revision: number): Promise<Result<DesignDocument, ApiFailure>> =>
      client.get<DesignDocument>(`${path(id)}/revisions/${revision}`, {
        signal: bounded(),
        decode: shape(validDocument),
      }),
    /** `GET /api/catalogue/designs/{id}/preparation`: what a release must be rendered from. */
    preparation: (id: string, signal?: AbortSignal): Promise<Result<Preparation, ApiFailure>> =>
      client.get<Preparation>(`${path(id)}/preparation`, {
        signal: bounded(signal),
        decode: shape(
          (v) =>
            isRecord(v) &&
            typeof v.fingerprint === 'string' &&
            Number.isSafeInteger(v.designRevision) &&
            Array.isArray(v.pdfPageIds),
        ),
      }),
    /** `POST /api/catalogue/designs/{id}/prepare`: prepares a release, with its rendered files when it has a PDF. */
    prepare(
      id: string,
      metadata: { expectedRevision: number; fingerprint: string },
      bundle?: CatalogueRenderBundle,
      signal?: AbortSignal,
    ): Promise<Result<PreparedRelease, ApiFailure>> {
      if (!bundle)
        return client.post<PreparedRelease>(`${path(id)}/prepare`, {
          body: metadata,
          signal: bounded(signal),
          decode: shape(isPrepared, preparedRelease),
        });
      const form = new FormData();
      form.append('metadata', JSON.stringify(metadata));
      form.append('files', new File([bundle.pdf], 'catalogue.pdf', { type: 'application/pdf' }));
      for (const page of bundle.pages) {
        form.append('files', new File([page.pdf], `page-${page.id}.pdf`, { type: 'application/pdf' }));
        form.append('files', new File([page.png], `page-${page.id}.png`, { type: 'image/png' }));
      }
      return client.post<PreparedRelease>(`${path(id)}/prepare`, {
        body: form,
        signal: withDeadline(ReleaseUploadTimeoutMs, signal),
        decode: shape(isPrepared, preparedRelease),
      });
    },
    /** `POST /api/catalogue/designs/{id}/releases/{release}/publish`: publishes a release in its own language. */
    publish: (id: string, release: string, revision: number): Promise<Result<ReleaseSummary, ApiFailure>> =>
      client.post<ReleaseSummary>(`${path(id)}/releases/${encodeURIComponent(release)}/publish`, {
        body: { expectedRevision: revision },
        signal: bounded(),
        decode: shape(isRelease, releaseSummary),
      }),
  };
}
export type DesignApi = ReturnType<typeof createDesignApi>;
/** The saved catalogues over the session's transport. */
export const designApi = createDesignApi();
