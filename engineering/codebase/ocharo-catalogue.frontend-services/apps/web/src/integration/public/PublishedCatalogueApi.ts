import { ApiFailureFactory, createApiClient, wodEnvelope } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { decodePublishedCatalogue, type PublishedCatalogue } from '../../domain/public/PublishedCatalogue';

/** Creates the reader's client of published editions; without a language the API answers the edition's own. */
export function createPublishedCatalogueApi(fetchImplementation: typeof fetch = globalThis.fetch) {
  const client = createApiClient({ envelope: wodEnvelope, retry: false, fetch: fetchImplementation });
  return {
    read(slug: string, locale?: string, release?: string, signal?: AbortSignal) {
      return client.get<PublishedCatalogue>(`/api/public/catalogue/editions/${encodeURIComponent(slug)}`, {
        query: { ...(locale ? { locale } : {}), ...(release ? { release } : {}) },
        signal,
        decode: (value) => {
          const decoded = decodePublishedCatalogue(value, slug, locale, release);
          return decoded ? ResultExtensions.ok(decoded) : ResultExtensions.fail(ApiFailureFactory.create('protocol'));
        },
      });
    },
  };
}
export type PublishedCatalogueApi = ReturnType<typeof createPublishedCatalogueApi>;
/** The published editions over the browser's own `fetch`; it reads no session. */
export const publishedCatalogueApi = createPublishedCatalogueApi();
