import type { CatalogKindModel, TrackingModel, TrackingSpec } from '@wod-sdk-beta/fe-events/contracts';
import type { EventCalendarOptions, EventProposalOptions, EventRegion } from '@wod-sdk-beta/fe-events/kit';

import { localized, ocharoFavoritesStage, trackingFieldKeys } from '@/domain/common/OcharoWorkflow';

export const eventFormats = [
  'runway',
  'trade-fair',
  'market',
  'exhibition',
  'competition',
  'festival',
  'conference',
  'other',
] as const;
export type EventFormat = (typeof eventFormats)[number];
export const formatLabels: Record<EventFormat, string> = {
  runway: 'Runway show',
  'trade-fair': 'Trade fair',
  market: 'Market',
  exhibition: 'Exhibition',
  competition: 'Competition',
  festival: 'Festival',
  conference: 'Conference',
  other: 'Other',
};

/** Ocharo's event kinds with their labels in the three interface languages, for the kind filter and badges. */
export function ocharoKinds(): CatalogKindModel[] {
  return eventFormats.map((key) => ({ key, label: localized(formatLabels[key]) }));
}

/** Uzbekistan's four neighbours that Ocharo counts as Central Asia. */
export const centralAsiaCountries: readonly string[] = ['KZ', 'KG', 'TJ', 'TM'];

/** Ocharo's scopes, derived from an event's country; an event with no country belongs to none (OE08). */
export function ocharoRegions(): EventRegion[] {
  return [
    { key: 'national', label: localized('National'), countries: ['UZ'] },
    { key: 'central-asia', label: localized('Central Asia'), countries: [...centralAsiaCountries] },
    { key: 'international', label: localized('International'), otherCountries: true },
  ];
}

/** How a member adds an event: published at once (OE03), in Favorites, with its source link and deadline. */
export function ocharoProposal(): EventProposalOptions {
  return {
    initialTracking: { stage: ocharoFavoritesStage, priority: 'normal' },
    sourceField: trackingFieldKeys.sourceUrl,
    withDeadline: true,
    withFoundAt: true,
    privateCatalog: true,
  };
}

/** Names the one-event calendar file and its `PRODID` and `UID` suffix, as the page's own export named them. */
export function ocharoCalendarOptions(eventId: string): EventCalendarOptions {
  return {
    productId: '-//Ocharo//Ocharo Events//EN',
    uidDomain: 'ocharo.local',
    fileName: `ocharo-event-${eventId}.ics`,
  };
}

/** The page an event was opened from; the history entry of the opened event carries it as `eventsOrigin`. */
export type EventsOrigin = 'feed' | 'calendar';
/** The history state an opened event is pushed with. */
export const eventsOriginState = (origin: EventsOrigin) => ({ eventsOrigin: origin });
/** The origin a history state names; the feed for an event opened any other way. */
export function readEventsOrigin(state: unknown): EventsOrigin {
  return (state as { eventsOrigin?: unknown } | null | undefined)?.eventsOrigin === 'calendar' ? 'calendar' : 'feed';
}

/** A write that moves an event to `stage` at the revision read, the rest of its tracking sent back as it was. */
export function trackingSpecAt(tracking: TrackingModel | null, stage: string): TrackingSpec {
  if (!tracking) return { stage, expectedRevision: null };
  return {
    stage,
    priority: tracking.priority,
    assignee: tracking.assignee ?? null,
    notes: tracking.notes ?? '',
    ...(tracking.fields !== undefined ? { fields: tracking.fields } : {}),
    references: tracking.references ?? [],
    expectedRevision: tracking.revision,
  };
}

/** Where this app mirrors Events' tracking, event, workflow and calendar routes for the organization (OE07). */
export function eventsApiPrefix(organizationId: string): string {
  return `/api/organizations/${encodeURIComponent(organizationId)}/events-api`;
}

/** The day before `today` (`YYYY-MM-DD`): the last day an event that has ended by today could have started. */
export function previousIsoDate(today: string): string {
  const date = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10))));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
