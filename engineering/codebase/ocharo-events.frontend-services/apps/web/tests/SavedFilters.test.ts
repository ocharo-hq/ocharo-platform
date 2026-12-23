import { describe, expect, it } from 'vitest';

import {
  holdsSavedFilterKeys,
  isNoSavedFilters,
  noSavedFilters,
  savedFilterKeys,
  savedFiltersOf,
  savedFiltersPath,
  savedFiltersQuery,
  savedFiltersText,
} from '@/domain/events/models/SavedFilters';
import { sharedFilterQueryKeys } from '@/domain/events/parsers/EventFilterQuery';

describe('the saved filters model', () => {
  it('holds the five address keys of the filter card, and not the search, the date or the sort', () => {
    expect(savedFilterKeys).toEqual(['regions', 'kinds', 'stages', 'cities', 'sources']);
    expect(sharedFilterQueryKeys).toEqual(expect.arrayContaining([...savedFilterKeys]));
    for (const key of ['q', 'when', 'sort']) expect(savedFilterKeys).not.toContain(key);
  });

  it('reads the five keys of a query as the address reads them: trimmed, once, no empty value, nothing else', () => {
    expect(
      savedFiltersOf({
        regions: 'national',
        kinds: [' runway ', 'runway', '', 'market'],
        stages: null,
        cities: 7,
        q: 'silk',
        sort: 'added',
      }),
    ).toEqual({ regions: ['national'], kinds: ['runway', 'market'], stages: [], cities: [], sources: [] });
    expect(savedFiltersOf({})).toEqual(noSavedFilters);
  });

  it('says whether a query holds a value under any of the five keys', () => {
    expect(holdsSavedFilterKeys({})).toBe(false);
    expect(holdsSavedFilterKeys({ q: 'silk', when: 'thisweek', sort: 'added', tab: 'x' })).toBe(false);
    expect(holdsSavedFilterKeys({ kinds: '' })).toBe(false);
    expect(holdsSavedFilterKeys({ kinds: [] })).toBe(false);
    expect(holdsSavedFilterKeys({ kinds: null })).toBe(false);
    expect(holdsSavedFilterKeys({ kinds: 'runway' })).toBe(true);
    expect(holdsSavedFilterKeys({ sources: ['afisha'] })).toBe(true);
    expect(holdsSavedFilterKeys({ regions: 'national', q: 'silk' })).toBe(true);
  });

  it('is empty when no key has a choice', () => {
    expect(isNoSavedFilters(noSavedFilters)).toBe(true);
    expect(isNoSavedFilters(savedFiltersOf({ cities: 'almaty' }))).toBe(false);
  });

  it('compares as one text: the same choices in any order are the same set, and none is the empty text', () => {
    const a = savedFiltersOf({ kinds: ['runway', 'market'], regions: 'national' });
    const b = savedFiltersOf({ regions: 'national', kinds: ['market', 'runway'] });

    expect(savedFiltersText(a)).toBe(savedFiltersText(b));
    expect(savedFiltersText(a)).not.toBe(savedFiltersText(savedFiltersOf({ kinds: ['runway'], regions: 'national' })));
    expect(savedFiltersText(noSavedFilters)).toBe('');
    // A choice under one key is not the same as the same choice under another.
    expect(savedFiltersText(savedFiltersOf({ kinds: 'x' }))).not.toBe(
      savedFiltersText(savedFiltersOf({ cities: 'x' })),
    );
  });

  it('writes a key for each facet that has a choice, as an address holds them, and none for the rest', () => {
    expect(savedFiltersQuery(noSavedFilters)).toEqual({});
    expect(savedFiltersQuery(savedFiltersOf({ regions: 'central-asia', kinds: ['runway', 'market'] }))).toEqual({
      regions: ['central-asia'],
      kinds: ['runway', 'market'],
    });
  });

  it('addresses the person’s route in the organization, encoded', () => {
    expect(savedFiltersPath('11111111-1111-4111-8111-111111111111')).toBe(
      '/api/organizations/11111111-1111-4111-8111-111111111111/me/events-filters',
    );
    expect(savedFiltersPath('a/b')).toBe('/api/organizations/a%2Fb/me/events-filters');
  });
});
