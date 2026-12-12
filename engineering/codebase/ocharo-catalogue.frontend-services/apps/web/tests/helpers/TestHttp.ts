import { createApiClient, wodEnvelope, type ApiClient } from '@wod-sdk-beta/fe/foundation/http';

/** The private API's transport over a mocked `fetch`: the SDK envelope and no retry, as the session's client sends. */
export function httpOver(fetch: typeof globalThis.fetch): ApiClient {
  return createApiClient({ envelope: wodEnvelope, retry: false, fetch });
}
