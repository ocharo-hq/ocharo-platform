import type { EventsClient } from '@wod-sdk-beta/fe-events/kit';

import { deliveryApiPrefix } from '@/domain/delivery/TelegramDelivery';
import { createOcharoEventsClient } from '@/integration/common/EventsClient';

/** Creates the digest editor's client over this app's mirror of WoD Events' digest routes. */
export function createDigestsClient(organizationId: string): EventsClient {
  return createOcharoEventsClient(deliveryApiPrefix(organizationId));
}
