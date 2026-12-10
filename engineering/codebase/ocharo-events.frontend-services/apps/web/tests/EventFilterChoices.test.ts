import { describe, expect, it } from 'vitest';
import { EventsFacetKind, EventsFacetPlacement, type EventsFacet } from '@wow-two-beta/fe-events/kit';

import {
  chosenValue,
  chosenValues,
  hasChoices,
  isChosen,
  isSwitchedOn,
  popoverFacets,
  withChoice,
} from '@/domain/events/EventFilterChoices';

const facets: readonly EventsFacet[] = [
  {
    key: 'scope',
    label: 'Region',
    kind: EventsFacetKind.Single,
    placement: EventsFacetPlacement.Inline,
    options: [
      { value: 'all', label: 'All' },
      { value: 'national', label: 'National', count: 1 },
    ],
  },
  {
    key: 'kind',
    label: 'Kind',
    kind: EventsFacetKind.Multi,
    placement: EventsFacetPlacement.Inline,
    options: [
      { value: 'runway', label: 'Runway show', count: 1 },
      { value: 'market', label: 'Market', count: 0 },
    ],
  },
  {
    key: 'city',
    label: 'City',
    kind: EventsFacetKind.Multi,
    placement: EventsFacetPlacement.Popover,
    options: [
      { value: 'tashkent', label: 'Tashkent', count: 2 },
      { value: 'almaty', label: 'Almaty', count: 1 },
    ],
  },
  {
    key: 'when',
    label: 'Date',
    kind: EventsFacetKind.Single,
    placement: EventsFacetPlacement.Popover,
    options: [
      { value: 'upcoming', label: 'Upcoming' },
      { value: 'past', label: 'Past' },
    ],
  },
  { key: 'priority', label: 'High priority', kind: EventsFacetKind.Toggle, placement: EventsFacetPlacement.Popover },
];

describe('reading the selection', () => {
  it('reads the values of a facet as a list, whatever shape the selection holds', () => {
    expect(chosenValues({ kind: ['runway', 'market'] }, 'kind')).toEqual(['runway', 'market']);
    expect(chosenValues({ scope: 'national' }, 'scope')).toEqual(['national']);
    expect(chosenValues({}, 'kind')).toEqual([]);
    expect(chosenValues({ kind: null, scope: '', priority: true }, 'kind')).toEqual([]);
    expect(chosenValues({ scope: '' }, 'scope')).toEqual([]);
    expect(chosenValues({ priority: true }, 'priority')).toEqual([]);
  });

  it('reads the value of a single facet, the first one, or null', () => {
    expect(chosenValue({ scope: 'national' }, 'scope')).toBe('national');
    expect(chosenValue({ kind: ['runway', 'market'] }, 'kind')).toBe('runway');
    expect(chosenValue({}, 'scope')).toBeNull();
  });

  it('reads a toggle as on only when it holds true', () => {
    expect(isSwitchedOn({ priority: true }, 'priority')).toBe(true);
    expect(isSwitchedOn({ priority: false }, 'priority')).toBe(false);
    expect(isSwitchedOn({}, 'priority')).toBe(false);
  });
});

describe('writing the selection', () => {
  it('stores a choice under its key and leaves the other keys', () => {
    expect(withChoice({ kind: ['runway'] }, 'city', ['almaty'])).toEqual({ kind: ['runway'], city: ['almaty'] });
    expect(withChoice({ scope: 'national' }, 'scope', 'central-asia')).toEqual({ scope: 'central-asia' });
    expect(withChoice({}, 'priority', true)).toEqual({ priority: true });
  });

  it('drops the key when nothing is chosen: null, an empty list, an empty text or a toggle turned off', () => {
    expect(withChoice({ scope: 'national', kind: ['runway'] }, 'scope', null)).toEqual({ kind: ['runway'] });
    expect(withChoice({ kind: ['runway'] }, 'kind', [])).toEqual({});
    expect(withChoice({ scope: 'national' }, 'scope', '')).toEqual({});
    expect(withChoice({ priority: true }, 'priority', false)).toEqual({});
  });

  it('does not change the selection it is given', () => {
    const selection = { kind: ['runway'] };

    withChoice(selection, 'kind', []);

    expect(selection).toEqual({ kind: ['runway'] });
  });
});

describe('what is chosen', () => {
  it('knows a facet is chosen by its values, or by a toggle being on', () => {
    expect(isChosen({ kind: ['runway'] }, facets[1]!)).toBe(true);
    expect(isChosen({ kind: [] }, facets[1]!)).toBe(false);
    expect(isChosen({ priority: true }, facets[4]!)).toBe(true);
    expect(isChosen({ priority: false }, facets[4]!)).toBe(false);
  });

  it('knows whether any facet the card shows has a choice, ignoring a key no facet holds', () => {
    expect(hasChoices({}, facets)).toBe(false);
    expect(hasChoices({ city: ['almaty'] }, facets)).toBe(true);
    expect(hasChoices({ elsewhere: ['x'] }, facets)).toBe(false);
  });
});

describe('the choices behind Filters', () => {
  it('takes the facets the kit places behind the button, in order', () => {
    expect(popoverFacets(facets).map((facet) => facet.key)).toEqual(['city', 'when', 'priority']);
  });
});
