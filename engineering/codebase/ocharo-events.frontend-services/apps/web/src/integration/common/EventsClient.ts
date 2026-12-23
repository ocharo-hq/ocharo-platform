import { createEventsClient, type EventsClient } from '@wod-sdk-beta/fe-events/kit';

import { holdTab, identityStrategy, revalidateSession } from '@/integration/common/IdentitySession';

/** Creates a `fe-events` client over one of this app's mirrors of WoD Events, under the Ocharo session. */
export function createOcharoEventsClient(baseUrl: string): EventsClient {
  const isOwnTab = holdTab();
  return createEventsClient({
    baseUrl,
    csrfToken: () => identityStrategy.getCsrfToken(),
    onSignInRequired: () => void revalidateSession(),
    fetch: async (input, init) => {
      // A call left over from the last person would go out on the next one's session, so it is cancelled.
      if (!isOwnTab()) throw new DOMException('Another person signed in at this tab.', 'AbortError');
      const response = await globalThis.fetch(input, init);
      if (response.status === 403) void revalidateSession();
      return response;
    },
  });
}
