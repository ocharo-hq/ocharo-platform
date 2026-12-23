const identifier = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export interface EventsLocation {
  view: 'feed' | 'event';
  eventId: string | null;
}
/** Reads the segments after `/organizations/{id}/events`; anything but one event id falls back to the feed. */
export function readEventsLocation(segments: readonly string[]): EventsLocation {
  if (segments.length === 1 && identifier.test(segments[0]!))
    return { view: 'event', eventId: segments[0]!.toLowerCase() };
  return { view: 'feed', eventId: null };
}
/** Reads an Events app address's view; `null` when the address is outside an organization's events. */
export function readEventsAddress(pathname: string): EventsLocation | null {
  const parts = pathname.split('/').filter(Boolean);
  return readEventsOrganizationId(pathname) ? readEventsLocation(parts.slice(3)) : null;
}
/** Reads the organization of an `/organizations/{id}/events…` address; `null` for any other address. */
export function readEventsOrganizationId(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  return parts[0] === 'organizations' && parts[2] === 'events' && identifier.test(parts[1] ?? '') ? parts[1]! : null;
}
export function eventsPath(organizationId: string, location: EventsLocation): string {
  if (!identifier.test(organizationId)) throw new Error('Invalid workspace destination.');
  const base = `/organizations/${organizationId}/events`;
  return location.view === 'event' && location.eventId && identifier.test(location.eventId)
    ? `${base}/${location.eventId}`
    : base;
}
export function isEventIdentifier(value: string): boolean {
  return identifier.test(value);
}

/** The places an organization has beside the feed and the Telegram delivery, each addressed by one path segment. */
export type EventsPlace = 'calendar' | 'reminders';
/** The address of one of an organization's places: `/organizations/{id}/calendar`, `/organizations/{id}/reminders`. */
export function eventsPlacePath(organizationId: string, place: EventsPlace): string {
  if (!identifier.test(organizationId)) throw new Error('Invalid workspace destination.');
  return `/organizations/${organizationId}/${place}`;
}

/** The settings page's address for an organization. */
export function deliveryPath(organizationId: string): string {
  if (!identifier.test(organizationId)) throw new Error('Invalid workspace destination.');
  return `/organizations/${organizationId}/telegram-delivery`;
}
