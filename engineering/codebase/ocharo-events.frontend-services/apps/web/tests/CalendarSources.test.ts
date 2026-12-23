import { describe, expect, it } from 'vitest';
import type { TrackedEventModel } from '@wod-sdk-beta/fe-events/contracts';

import {
  calendarFacetCounts,
  calendarRows,
  filterCalendarEvents,
  noCalendarFilters,
  readCalendarFilters,
  writeCalendarFilters,
} from '@/domain/events/models/CalendarFilters';
import type { EventsCalendarOptions } from '@/domain/events/models/EventsCalendar';

const options: EventsCalendarOptions = { locale: 'en', zone: 'Asia/Tashkent' };
const at = '2026-10-01T00:00:00Z';

/** An event on one day, reported by the given sources. */
function item(id: string, sources: ReadonlyArray<{ name: string; url?: string }>): TrackedEventModel {
  return {
    event: {
      id,
      catalog: 'ocharo-fashion',
      facts: { title: { en: id }, starts: { value: '2026-10-12', precision: 'day', certainty: 'confirmed' } },
      sources: sources.map((source, n) => ({ kind: 'scfd', id: `${id}-${n}`, ...source, firstSeenAtUtc: at })),
      review: 'published',
      revision: 1,
      createdAtUtc: at,
      updatedAtUtc: at,
    },
    tracking: null,
  } as unknown as TrackedEventModel;
}

const events = [
  item('instagram', [{ name: 'Afisha', url: 'https://www.instagram.com/p/1' }]),
  item('website', [{ name: 'Afisha', url: 'https://afisha.example.test/1' }]),
  item('both', [
    { name: 'Afisha', url: 'https://instagram.com/p/2' },
    { name: 'Afisha', url: 'https://afisha.example.test/2' },
  ]),
  item('unlinked', [{ name: 'Timepad' }]),
];
const window = calendarRows(events, options);
const chosen = (...source: string[]) =>
  filterCalendarEvents(window, { ...noCalendarFilters, source }).map((entry) => entry.id);
const sourceFacet = (...source: string[]) =>
  calendarFacetCounts(window, options, { ...noCalendarFilters, source }).facets.find((facet) => facet.key === 'source')!
    .options;

describe('one channel of a source on the calendar (E1)', () => {
  it('keeps the events that channel reported, and no other of the source', () => {
    expect(chosen('@instagram:afisha')).toEqual(['instagram', 'both']);
    expect(chosen('@website:afisha')).toEqual(['website', 'both']);
    expect(chosen('afisha')).toEqual(['instagram', 'website', 'both']);
  });

  it('offers each source once, with its channels and the events each would match', () => {
    expect(sourceFacet('@instagram:afisha')).toEqual([
      {
        value: 'afisha',
        label: 'Afisha',
        count: 3,
        sourceChannels: [
          { value: '@instagram:afisha', platform: 'instagram', count: 2 },
          { value: '@website:afisha', platform: 'website', count: 2 },
        ],
      },
      { value: 'timepad', label: 'Timepad', count: 1 },
    ]);
  });

  it('keeps a chosen channel the window does not hold, so it can be unchosen', () => {
    expect(sourceFacet('@telegram:afisha').at(-1)).toEqual({
      value: '@telegram:afisha',
      label: '@telegram:afisha',
      count: 0,
    });
  });

  it('reads and writes a channel in the address as the feed writes it', () => {
    const filters = readCalendarFilters({ sources: '@instagram:afisha' });

    expect(filters.source).toEqual(['@instagram:afisha']);
    expect(writeCalendarFilters(filters).sources).toEqual(['@instagram:afisha']);
  });
});
