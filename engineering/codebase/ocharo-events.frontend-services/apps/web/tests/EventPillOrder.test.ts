import { describe, expect, it } from 'vitest';
import {
  EventsFacetKind,
  EventsFacetPlacement,
  type EventsChoiceFacet,
  type EventsFacet,
} from '@wod-sdk-beta/fe-events/kit';

import { eventPillOrder, withPillOrder } from '@/domain/events/constants/EventPillOrder';
import { ocharoKinds, ocharoRegions } from '@/domain/events/models/Events';

const choice = (
  key: string,
  values: string[],
  kind: EventsChoiceFacet['kind'] = EventsFacetKind.Multi,
): EventsFacet => ({
  key,
  label: key,
  kind,
  placement: EventsFacetPlacement.Inline,
  options: values.map((value, index) => ({ value, label: value, count: index })),
});
const valuesOf = (definition: EventsFacet | undefined) =>
  (definition as EventsChoiceFacet).options.map((option) => option.value);

describe('the fixed pill order', () => {
  it('lists the regions near to far, and the kinds from what a brand sells and shows to the catch-all', () => {
    expect(eventPillOrder.scope).toEqual(['national', 'central-asia', 'international']);
    expect(eventPillOrder.kind).toEqual([
      'trade-fair',
      'runway',
      'exhibition',
      'market',
      'festival',
      'competition',
      'conference',
      'other',
    ]);
  });

  it('names every region and every kind Ocharo offers, and no other', () => {
    expect([...eventPillOrder.scope!].sort()).toEqual(
      ocharoRegions()
        .map((region) => region.key)
        .sort(),
    );
    expect([...eventPillOrder.kind!].sort()).toEqual(
      ocharoKinds()
        .map((kind) => kind.key)
        .sort(),
    );
  });
});

describe('ordering the pills', () => {
  it('puts the regions in the order whatever they came in', () => {
    const [scope] = withPillOrder([choice('scope', ['international', 'national', 'central-asia'])]);

    expect(valuesOf(scope)).toEqual(['national', 'central-asia', 'international']);
  });

  it('puts the kinds in the order whatever they came in, the catch-all last', () => {
    const [kind] = withPillOrder([
      choice('kind', [
        'other',
        'conference',
        'competition',
        'festival',
        'market',
        'exhibition',
        'runway',
        'trade-fair',
      ]),
    ]);

    expect(valuesOf(kind)).toEqual([
      'trade-fair',
      'runway',
      'exhibition',
      'market',
      'festival',
      'competition',
      'conference',
      'other',
    ]);
  });

  it('leaves out of its way an option that is not offered: the others keep their order', () => {
    const [scope, kind] = withPillOrder([
      choice('scope', ['international', 'national']),
      choice('kind', ['market', 'runway', 'other']),
    ]);

    expect(valuesOf(scope)).toEqual(['national', 'international']);
    expect(valuesOf(kind)).toEqual(['runway', 'market', 'other']);
  });

  it('keeps an option the table does not know in its own place, after the known ones and before the catch-all', () => {
    const [kind, scope] = withPillOrder([
      choice('kind', ['other', 'webinar', 'market', 'summit', 'runway']),
      choice('scope', ['antarctica', 'international', 'mars']),
    ]);

    expect(valuesOf(kind)).toEqual(['runway', 'market', 'webinar', 'summit', 'other']);
    expect(valuesOf(scope)).toEqual(['international', 'antarctica', 'mars']);
  });

  it('keeps `other` last even when it is the only known value beside unknown ones', () => {
    const [kind] = withPillOrder([choice('kind', ['other', 'webinar', 'summit'])]);

    expect(valuesOf(kind)).toEqual(['webinar', 'summit', 'other']);
  });

  it('never reorders by count: the same values in the same order whatever the counts are', () => {
    const counted = (counts: number[]) =>
      ({
        ...choice('kind', ['runway', 'trade-fair', 'market']),
        options: ['runway', 'trade-fair', 'market'].map((value, index) => ({
          value,
          label: value,
          count: counts[index]!,
        })),
      }) as EventsFacet;

    for (const counts of [
      [9, 1, 5],
      [0, 0, 0],
      [1, 9, 3],
      [3, 2, 1],
    ])
      expect(valuesOf(withPillOrder([counted(counts)])[0])).toEqual(['trade-fair', 'runway', 'market']);
  });

  it('keeps each option as it is, its count and label with it', () => {
    const [kind] = withPillOrder([choice('kind', ['runway', 'trade-fair'])]) as EventsChoiceFacet[];

    expect(kind!.options).toEqual([
      { value: 'trade-fair', label: 'trade-fair', count: 1 },
      { value: 'runway', label: 'runway', count: 0 },
    ]);
  });

  it('leaves the other facets, the toggles and a facet already in order as they were, the same objects', () => {
    const stage = choice('stage', ['shortlisted', 'candidate']);
    const city = choice('city', ['tashkent', 'almaty']);
    const toggle: EventsFacet = {
      key: 'priority',
      label: 'High priority',
      kind: EventsFacetKind.Toggle,
      placement: EventsFacetPlacement.Popover,
      count: 2,
    };
    const inOrder = choice('kind', ['trade-fair', 'runway', 'other']);

    const ordered = withPillOrder([stage, city, toggle, inOrder]);

    expect(ordered[0]).toBe(stage);
    expect(ordered[1]).toBe(city);
    expect(ordered[2]).toBe(toggle);
    expect(ordered[3]).toBe(inOrder);
  });

  it('does not change the facets it is given, and keeps the facets in their order', () => {
    const kind = choice('kind', ['runway', 'trade-fair']);
    const definitions = [choice('stage', ['candidate']), kind];

    const ordered = withPillOrder(definitions);

    expect(ordered.map((definition) => definition.key)).toEqual(['stage', 'kind']);
    expect(valuesOf(kind)).toEqual(['runway', 'trade-fair']);
  });

  it('reads no order from a facet that is a member of every object, such as constructor', () => {
    const odd = choice('constructor', ['b', 'a']);

    expect(withPillOrder([odd])[0]).toBe(odd);
  });
});
