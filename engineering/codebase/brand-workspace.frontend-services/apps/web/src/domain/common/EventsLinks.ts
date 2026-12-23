/** The parts of an address a link carries over. */
export interface LinkAddress {
  readonly path: string;
  readonly search: string;
  readonly hash: string;
}

/** @internal The places Events keeps beside its feed, each on its own path under the organization. */
const EventsPlaces: readonly string[] = ['calendar', 'reminders', 'telegram-delivery'];

/** Finds the page of the Events app, served at `base`, that an address under Desk's old Events section names. */
export function eventsLink(base: string, { path, search, hash }: LinkAddress): string {
  const [organizations = '', id = '', events = '', ...rest] = path.split('/').filter(Boolean);
  const place = rest.length === 1 && EventsPlaces.includes(rest[0]!) ? rest : [events, ...rest];
  const target = new URL([organizations, id, ...place].join('/'), base.endsWith('/') ? base : `${base}/`);
  target.search = search;
  target.hash = hash;
  return target.href;
}
