import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient } from '@wod-sdk-beta/fe/query';

/** Creates the cache of the public guide reads; they never retry on their own. */
export function createTrendsQueryClient() {
  return createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } });
}
