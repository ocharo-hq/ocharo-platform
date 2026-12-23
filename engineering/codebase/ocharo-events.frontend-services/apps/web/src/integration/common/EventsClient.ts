import { createEventsClient, type EventsClient } from '@wod-sdk-beta/fe-events/kit';

import { identityStrategy, revalidateSession } from '@/integration/common/IdentitySession';

/** Creates a `fe-events` client over one of this app's mirrors of WoD Events, under the Ocharo session. */
export function createOcharoEventsClient(baseUrl: string): EventsClient {
  return createEventsClient({
    baseUrl,
    csrfToken: () => identityStrategy.getCsrfToken(),
    onSignInRequired: () => void revalidateSession(),
    fetch: async (input, init) => {
      const response = await globalThis.fetch(input, init);
      if (response.status === 403) void revalidateSession();
      return response;
    },
  });
}
