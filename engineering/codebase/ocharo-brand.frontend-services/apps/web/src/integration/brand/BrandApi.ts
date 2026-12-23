import { ApiFailureFactory, type ApiClient, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import type {
  AppearanceInput,
  BrandAppearance,
  BrandIdentity,
  ConsumerView,
  DraftView,
  LogoVersion,
  PublicBrand,
  ReleaseSummary,
  RevisionSummary,
} from '../../domain/brand/BrandModels';
import { oversizedImageWords } from '../../domain/brand/ImageLimits';
import { brandHttp } from '../common/IdentitySession';

function shape<T>(check: (value: unknown) => boolean) {
  return (value: unknown) =>
    check(value) ? ResultExtensions.ok(value as T) : ResultExtensions.fail(ApiFailureFactory.create('protocol'));
}
const isObject = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isArray = (value: unknown) => Array.isArray(value);

/** The refusals (`brandCode`) of an upload that have their own copy. */
const UploadRefusal = {
  TooLarge: 'image_too_large',
  TypeUnsupported: 'image_type_unsupported',
  DimensionsTooLarge: 'image_dimensions_too_large',
} as const;

/** The refusal of a picture over the limits, for one the page finds before sending it. */
export const oversizedImageRefusal = (): ApiFailure =>
  ApiFailureFactory.create(
    'validation',
    { status: 400, headers: new Headers() },
    { brandCode: UploadRefusal.DimensionsTooLarge },
  );

/** Selects safe operator copy without displaying server diagnostics. */
export function describeFailure(failure: ApiFailure): string {
  if (failure.code === 'cancelled') return '';
  const refusal = failure.problem?.['brandCode'];
  // A body over the request limit is refused before Brand can name it, so the status counts too.
  if (refusal === UploadRefusal.TooLarge || failure.status === 413)
    return 'That image is empty or too large. Choose a smaller file; your changes are still kept.';
  if (refusal === UploadRefusal.TypeUnsupported)
    return 'Only PNG, JPEG and WebP images can be uploaded. Choose another file; your changes are still kept.';
  if (refusal === UploadRefusal.DimensionsTooLarge) return oversizedImageWords;
  if (failure.status === 401) return 'Sign in again. Your changes are still kept.';
  if (failure.status === 403) return 'Your permissions changed. Your changes are still kept.';
  if (failure.status === 409) return 'A newer version exists. Your changes are still kept; check the current state.';
  if ([400, 422].includes(failure.status)) return 'Check the values you entered. Your changes are still kept.';
  return 'The request did not complete. Your changes are still kept; try again.';
}

/** The server's own sentence for a refusal Brand cannot word better; the safe copy when it sends none. */
export function describeRefusal(failure: ApiFailure): string {
  const detail = failure.problem?.['detail'];
  return typeof detail === 'string' && detail.trim() ? detail : describeFailure(failure);
}

/** Brand's same-origin endpoints over `client`, by default {@link brandHttp}; a mutation is never retried. */
export function createBrandApi(client: ApiClient = brandHttp) {
  const root = '/api/brand';
  return {
    /** `GET /api/brand/draft`: the draft, its revision, every logo version and what waits to be published. */
    draft: (signal?: AbortSignal) => client.get<DraftView>(`${root}/draft`, { signal, decode: shape(isObject) }),
    /** `PUT /api/brand/identity`: saves the draft identity against the revision it was edited from. */
    saveIdentity: (expectedRevision: number, identity: BrandIdentity) =>
      client.put<DraftView>(`${root}/identity`, { body: { expectedRevision, identity }, decode: shape(isObject) }),
    /** `POST /api/brand/logos/{slot}/current`: makes a version the slot's draft file. */
    setCurrent: (slot: string, expectedRevision: number, versionId: string) =>
      client.post<DraftView>(`${root}/logos/${encodeURIComponent(slot)}/current`, {
        body: { expectedRevision, versionId },
        decode: shape(isObject),
      }),
    /** `POST /api/brand/logos/versions/{id}/status`: approves a version or returns it to draft. */
    setStatus: (id: string, status: string) =>
      client.post<LogoVersion>(`${root}/logos/versions/${encodeURIComponent(id)}/status`, {
        body: { status },
        decode: shape(isObject),
      }),
    /** `POST /api/brand/publish`: publishes the draft as the next release. */
    publish: (expectedRevision: number, note: string | null) =>
      client.post<ReleaseSummary>(`${root}/publish`, { body: { expectedRevision, note }, decode: shape(isObject) }),
    /** `GET /api/brand/releases`: one page of releases, newest first, from below the version `before`. */
    releases: (signal?: AbortSignal, before?: number) =>
      client.get<ReleaseSummary[]>(`${root}/releases`, { query: { before }, signal, decode: shape(isArray) }),
    /** `GET /api/brand/history`: one page of saved draft revisions, newest first, from below `before`. */
    history: (signal?: AbortSignal, before?: number) =>
      client.get<RevisionSummary[]>(`${root}/history`, { query: { before }, signal, decode: shape(isArray) }),
    /** `GET /api/brand/appearances`: every scheduled, running, ended or cancelled event look. */
    appearances: (signal?: AbortSignal) =>
      client.get<BrandAppearance[]>(`${root}/appearances`, { signal, decode: shape(isArray) }),
    /** `POST /api/brand/appearances`: schedules a new event look or edits a scheduled one. */
    saveAppearance: (body: AppearanceInput) =>
      client.post<BrandAppearance>(`${root}/appearances`, { body, decode: shape(isObject) }),
    /** `POST /api/brand/appearances/{id}/cancel`: cancels a scheduled event look at the revision the person saw. */
    cancelAppearance: (id: string, expectedRevision: number) =>
      client.post<BrandAppearance>(`${root}/appearances/${encodeURIComponent(id)}/cancel`, {
        body: { expectedRevision },
        decode: shape(isObject),
      }),
    /** `GET /api/brand/consumers`: the apps that read the brand and the release each last saw. */
    consumers: (signal?: AbortSignal) =>
      client.get<ConsumerView[]>(`${root}/consumers`, { signal, decode: shape(isArray) }),
    /** `GET /api/public/brand`: the published kit, anonymous and not enveloped. */
    publicKit: (signal?: AbortSignal) =>
      client.get<PublicBrand>('/api/public/brand', { signal, unwrap: false, decode: shape(isObject) }),
    /** `POST /api/brand/logos/{slot}`: uploads an image as a new version of the slot. */
    upload(slot: string, file: File, note: string | null) {
      const form = new FormData();
      form.append('file', file);
      if (note) form.append('note', note);
      return client.post<LogoVersion>(`${root}/logos/${encodeURIComponent(slot)}`, {
        body: form,
        decode: shape(isObject),
      });
    },
  } as const;
}

export const brandApi = createBrandApi();

export const brandUrls = {
  logo: (slot: string) => `/api/public/brand/logo/${slot}`,
  /** Admin media, drafts included; consumers get disclosed files through the kit's public URLs. */
  media: (sha: string, preview = false) => `/api/brand/media/${sha}${preview ? '/preview' : ''}`,
  kit: '/api/public/brand',
  tokens: '/api/public/brand/tokens.css',
} as const;
