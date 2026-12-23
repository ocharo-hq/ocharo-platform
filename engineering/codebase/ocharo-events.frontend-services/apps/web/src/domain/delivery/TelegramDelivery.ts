import type { DigestSpec } from '@wod-sdk-beta/fe-events/contracts';

import { isEventIdentifier } from '@/domain/common/EventsAddresses';
import { ocharoClosedStages } from '@/domain/common/OcharoWorkflow';

/** Where this app mirrors Events' digest routes for the organization: the `fe-events` client's prefix. */
export function deliveryApiPrefix(organizationId: string): string {
  return `/api/organizations/${encodeURIComponent(organizationId)}/delivery`;
}

/** Each event's link in a message, `{id}` filled by Events; `null` for an origin that is not http(s). */
export function eventLinkTemplate(origin: string, organizationId: string): string | null {
  if (!/^https?:\/\/[^/]+$/i.test(origin) || !isEventIdentifier(organizationId)) return null;
  return `${origin}/organizations/${organizationId.toLowerCase()}/events/{id}`;
}

/** Ocharo's default digest (O17): weekly on Monday at 09:00 in Tashkent, in Uzbek, to every member. */
export function ocharoDigestDefaults(): Partial<DigestSpec> {
  return {
    name: 'Ocharo events',
    enabled: true,
    channel: 'telegram',
    schedule: { days: ['monday'], times: ['09:00'], timeZone: 'Asia/Tashkent' },
    selection: {
      newSinceLastRun: true,
      startingWithinDays: 30,
      deadlineWithinDays: 14,
      excludeStages: [...ocharoClosedStages],
    },
    recipients: [{ role: 'member' }],
    language: 'uz-Latn',
    itemCap: 20,
  };
}
