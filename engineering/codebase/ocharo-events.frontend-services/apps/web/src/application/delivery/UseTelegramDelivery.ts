import type { EventsClient } from '@wod-sdk-beta/fe-events/kit';

import { OcharoEventsCatalog, ocharoWorkflow } from '@/domain/common/OcharoWorkflow';
import { eventLinkTemplate, ocharoDigestDefaults } from '@/domain/delivery/TelegramDelivery';
import { createDigestsClient } from '@/integration/delivery/DigestsClient';

/** Provides what the Telegram delivery page hands Events' digest editor for one organization. */
export function useTelegramDelivery(organizationId: string) {
  const client: EventsClient = createDigestsClient(organizationId);
  const linkTemplate = eventLinkTemplate(globalThis.location.origin, organizationId);
  return {
    client,
    catalog: OcharoEventsCatalog,
    defaults: ocharoDigestDefaults(),
    workflow: ocharoWorkflow(),
    linkTemplate,
  };
}
