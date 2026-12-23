import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient } from '@wod-sdk-beta/fe/query';

import { identityBridge } from '../integration/common/IdentitySession';

/** Creates the query client bound to the session; a read never retries by itself. */
export function createEventsQueryClient() {
  return createQueryClient({ scope: identityBridge.scope, retry: { ...DefaultRetryPolicy, maxRetries: 0 } });
}
