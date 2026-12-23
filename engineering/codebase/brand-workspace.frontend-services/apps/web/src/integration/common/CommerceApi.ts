import { createApiClient, ApiFailureFactory, type ApiDecoder } from '@wod-sdk-beta/fe/foundation/http';
import type { SessionTransport } from './WorkspaceApi';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import {
  isCommerceSnapshot,
  type CommerceDraft,
  type CommerceRelease,
  type CommerceReleaseSummary,
  type CommerceSnapshot,
  type CreativeInput,
  type CreativeImport,
  type Provenance,
  type PublishInput,
} from '@/domain/common/models/Commerce';
import { eachWithNulls, memberWithNulls, withNulls } from '@/integration/common/WireNulls';
import { isRecord, isRevision } from '@/domain/common/WireGuards';
import { withTotal, type ListPage } from './ListRows';
import { formBytes, limitedSignal } from './RequestLimits';
/** @internal Restores the null members the wire leaves out, then checks the result. */
function decode<T>(guard: (v: unknown) => v is T, normalize: (v: unknown) => unknown = (v) => v): ApiDecoder<T> {
  return (value) => {
    const normalized = normalize(value);
    return guard(normalized)
      ? ResultExtensions.ok(normalized)
      : ResultExtensions.fail(ApiFailureFactory.create('protocol'));
  };
}
/** @internal Applies `normalize` to every value of a JSON object; any other value passes through unchanged. */
const eachValueWithNulls = (v: unknown, normalize: (item: unknown) => unknown): unknown =>
  isRecord(v) ? Object.fromEntries(Object.entries(v).map(([key, item]) => [key, normalize(item)])) : v;
/** @internal Applies each normalizer to its member of a JSON object, in order. */
const membersWithNulls = (v: unknown, members: Record<string, (item: unknown) => unknown>): unknown =>
  Object.entries(members).reduce((value, [key, normalize]) => memberWithNulls(value, key, normalize), v);
const words = (v: unknown) => withNulls(v, ['uz', 'ru', 'en']);
const copy = (v: unknown) => withNulls(v, ['name', 'fabric', 'decoration', 'description']);
const image = (v: unknown) => withNulls(v, ['width', 'height', 'alt', 'sourcePath']);
const provenance = (v: unknown) => withNulls(v, ['sourceUrl', 'credit', 'rights']);
const pricing = (v: unknown) =>
  memberWithNulls(withNulls(v, ['wording']), 'tiers', (tiers) =>
    eachWithNulls(tiers, (tier) => withNulls(tier, ['maximumQuantity'])),
  );
const productDocument = (v: unknown) =>
  membersWithNulls(withNulls(v, ['pricing', 'notes', 'stock']), {
    locales: (locales) =>
      membersWithNulls(locales, {
        uz: copy,
        ru: copy,
        en: copy,
        additional: (additional) => eachValueWithNulls(additional, copy),
      }),
    pricing,
    media: (media) => eachWithNulls(media, image),
  });
const product = (v: unknown) =>
  membersWithNulls(withNulls(v, ['sourceRevision']), {
    document: productDocument,
    translations: (translations) => eachValueWithNulls(translations, copy),
  });
const identity = (v: unknown) =>
  membersWithNulls(v, {
    tagline: words,
    descriptor: words,
    links: (links) => eachWithNulls(links, (link) => withNulls(link, ['handle'])),
  });
/** @internal Restores a commerce snapshot's omitted null members, as `CommerceSnapshot` declares them. */
const snapshotWithNulls = (v: unknown) =>
  membersWithNulls(v, {
    identity,
    logos: (logos) => eachValueWithNulls(logos, (logo) => withNulls(logo, ['width', 'height', 'sourcePath'])),
    products: (products) => eachWithNulls(products, product),
    collections: (collections) =>
      eachWithNulls(collections, (collection) =>
        memberWithNulls(withNulls(collection, ['description']), 'names', words),
      ),
    mediaApprovals: (approvals) => eachValueWithNulls(approvals, provenance),
    catalogueEditions: (editions) => eachWithNulls(editions, (edition) => withNulls(edition, ['pdfSha256'])),
  });
const draftWithNulls = (v: unknown) => memberWithNulls(v, 'snapshot', snapshotWithNulls);
const releaseWithNulls = (v: unknown) => memberWithNulls(withNulls(v, ['withdrawnAt']), 'snapshot', snapshotWithNulls);
const summaryWithNulls = (v: unknown) => withNulls(v, ['withdrawnAt', 'activatedAt', 'activatedBy']);
const creativeWithNulls = (v: unknown) => memberWithNulls(v, 'input', (input) => withNulls(input, ['productId']));
const draft = (v: unknown): v is CommerceDraft =>
  isRecord(v) && typeof v.brandId === 'string' && isRevision(v.revision) && isCommerceSnapshot(v.snapshot);
const releaseSummary = (v: unknown): v is CommerceReleaseSummary =>
  isRecord(v) && typeof v.id === 'string' && Number.isSafeInteger(v.revision) && typeof v.isLive === 'boolean';
const release = (v: unknown): v is CommerceRelease =>
  releaseSummary(v) && 'snapshot' in v && isCommerceSnapshot(v.snapshot);
const creative = (v: unknown): v is CreativeImport =>
  isRecord(v) && typeof v.id === 'string' && isRecord(v.input) && typeof v.status === 'string';
/** @internal Reads the draft envelope: `data` is left out before the first save. */
const draftData = (v: unknown): unknown =>
  isRecord(v) ? (Object.hasOwn(v, 'data') ? draftWithNulls(v.data) : null) : undefined;
const draftEnvelope = (v: unknown): v is CommerceDraft | null => v === null || draft(v);

/** @internal The server copies a preserved brand's images before it answers, so adoption gets these bytes' time. */
const PreservedImageBytes = 16 * 1024 * 1024;

/** Creates the Commerce transport: a brand's draft, its media, editions, releases and creative imports. */
export function createCommerceApi(csrf: () => string, session: SessionTransport = {}) {
  const client = createApiClient({ credentials: 'same-origin', ...session, retry: false });
  const org = (id: string) => `/api/organizations/${encodeURIComponent(id)}`;
  const path = (o: string, b: string) => `${org(o)}/brands/${encodeURIComponent(b)}/commerce`;
  const write = (signal: AbortSignal, uploadBytes = 0) => ({
    signal: limitedSignal(signal, uploadBytes),
    headers: { 'X-CSRF-TOKEN': csrf() },
  });
  return {
    get: (o: string, b: string, signal: AbortSignal) =>
      client.get(path(o, b), {
        signal: limitedSignal(signal),
        unwrap: false,
        decode: decode(draftEnvelope, draftData),
      }),
    save: (o: string, b: string, expectedRevision: number, snapshot: CommerceSnapshot, signal: AbortSignal) =>
      client.put(path(o, b), {
        ...write(signal),
        body: { expectedRevision, snapshot },
        decode: decode(draft, draftWithNulls),
      }),
    adopt: (o: string, b: string, slug: string, signal: AbortSignal) =>
      client.post(`${path(o, b)}/adopt-preserved`, {
        ...write(signal, PreservedImageBytes),
        body: { slug },
        decode: decode(draft, draftWithNulls),
      }),
    /** Reads one page of a brand's releases, the last one first, and how many there are. */
    releases: async (o: string, b: string, { limit, offset }: ListPage, signal: AbortSignal) =>
      withTotal(
        await client.detailed.get(`${path(o, b)}/releases?limit=${limit}&offset=${offset}`, {
          signal: limitedSignal(signal),
          decode: decode(
            (v): v is CommerceReleaseSummary[] => Array.isArray(v) && v.every(releaseSummary),
            (v) => eachWithNulls(v, summaryWithNulls),
          ),
        }),
      ),
    /** Reads one release with what it published. */
    release: (o: string, b: string, id: string, signal: AbortSignal) =>
      client.get(`${path(o, b)}/releases/${encodeURIComponent(id)}`, {
        signal: limitedSignal(signal),
        decode: decode(release, releaseWithNulls),
      }),
    publish: (o: string, b: string, input: PublishInput, signal: AbortSignal) =>
      client.post(`${path(o, b)}/releases`, {
        ...write(signal),
        body: input,
        decode: decode(release, releaseWithNulls),
      }),
    /** Makes an earlier release the one the public site serves. */
    activate: (o: string, b: string, id: string, signal: AbortSignal) =>
      client.post(`${path(o, b)}/releases/${encodeURIComponent(id)}/activate`, {
        ...write(signal),
        decode: decode(releaseSummary, summaryWithNulls),
      }),
    withdraw: (o: string, b: string, id: string, reason: string, signal: AbortSignal) =>
      client.post(`${path(o, b)}/releases/${encodeURIComponent(id)}/withdraw`, {
        ...write(signal),
        body: { reason },
        response: 'empty',
      }),
    attach: (
      o: string,
      b: string,
      expectedRevision: number,
      mediaId: string,
      provenance: Provenance,
      signal: AbortSignal,
    ) =>
      client.post(`${path(o, b)}/media`, {
        ...write(signal),
        body: { expectedRevision, mediaId, provenance },
        decode: decode(draft, draftWithNulls),
      }),
    creative: (o: string, input: CreativeInput, signal: AbortSignal) =>
      client.post(`${org(o)}/creative-imports`, {
        ...write(signal),
        body: input,
        decode: decode(creative, creativeWithNulls),
      }),
    imports: (o: string, b: string, signal: AbortSignal) =>
      client.get(`${org(o)}/brands/${encodeURIComponent(b)}/creative-imports`, {
        signal: limitedSignal(signal),
        decode: decode(
          (v): v is CreativeImport[] => Array.isArray(v) && v.every(creative),
          (v) => eachWithNulls(v, creativeWithNulls),
        ),
      }),
    uploadEdition: (o: string, b: string, body: FormData, signal: AbortSignal) =>
      client.post(`${path(o, b)}/catalogue-editions`, {
        ...write(signal, formBytes(body)),
        body,
        decode: decode(draft, draftWithNulls),
      }),
    publishEdition: (o: string, b: string, editionId: string, input: PublishInput, signal: AbortSignal) =>
      client.post(`${path(o, b)}/catalogue-editions/${encodeURIComponent(editionId)}/publish`, {
        ...write(signal),
        body: input,
        decode: decode(release, releaseWithNulls),
      }),
  };
}
export type CommerceApi = ReturnType<typeof createCommerceApi>;
