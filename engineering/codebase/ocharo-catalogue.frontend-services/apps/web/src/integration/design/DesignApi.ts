import type { ApiClient, ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';
import { catalogueSettings, productDetail } from '../catalogue/CatalogueWire';
import { isRecord, shape } from '../common/EnvelopeDecoder';
import { catalogueHttp } from '../common/IdentitySession';
import type { DesignSource } from '../../domain/design/CatalogueDesign';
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
  /** The catalogue's products the release leaves out, because they are not confirmed for its language. */
  excludedProductIds: string[];
}
/** Represents a release waiting to be published. */
export interface PreparedRelease {
  id: string;
  designId: string;
  designRevision: number;
  slug: string;
  locale: string;
  title: string;
  createdAtUtc: string;
  pdfAsset?: string | null;
  pdfUrl?: string | null;
  pages: unknown[];
}
/** Represents one edition in a catalogue's history: prepared, published or withdrawn. */
export interface ReleaseSummary {
  id: string;
  designRevision: number;
  slug: string;
  locale: string;
  createdAtUtc: string;
  publishedAtUtc: string | null;
  withdrawnAtUtc?: string | null;
}
/** Represents one saved revision in a catalogue's history. */
export interface DesignRevision {
  revision: number;
  title: string;
  savedAtUtc: string;
}
/** The API's JSON leaves a null field out; a release keeps reading `null` for a time it never reached. */
function releaseSummary(raw: Record<string, unknown>): ReleaseSummary {
  return {
    ...(raw as unknown as ReleaseSummary),
    publishedAtUtc: (raw.publishedAtUtc as string | undefined) ?? null,
    withdrawnAtUtc: (raw.withdrawnAtUtc as string | undefined) ?? null,
  };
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
        decode: shape(Array.isArray),
      }),
    /** `GET /api/catalogue/designs/{id}/revisions/{revision}`: one saved revision's document. */
    revision: (id: string, revision: number): Promise<Result<DesignDocument, ApiFailure>> =>
      client.get<DesignDocument>(`${path(id)}/revisions/${revision}`, {
        signal: bounded(),
        decode: shape(validDocument),
      }),
    /** `GET /api/catalogue/designs/{id}/preparation`: what a release must carry, and the products it leaves out. */
    preparation: (id: string, signal?: AbortSignal): Promise<Result<Preparation, ApiFailure>> =>
      client.get<Preparation>(`${path(id)}/preparation`, {
        signal: bounded(signal),
        decode: shape(
          (v) =>
            isRecord(v) &&
            typeof v.fingerprint === 'string' &&
            Number.isSafeInteger(v.designRevision) &&
            Array.isArray(v.pdfPageIds) &&
            Array.isArray(v.excludedProductIds),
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
          decode: shape(isRelease),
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
        decode: shape(isRelease),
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
