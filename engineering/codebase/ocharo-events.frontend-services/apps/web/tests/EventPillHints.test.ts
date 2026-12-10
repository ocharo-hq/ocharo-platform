import { describe, expect, it } from 'vitest';
import {
  EventsFacetKind,
  EventsFacetPlacement,
  type EventsChoiceFacet,
  type EventsFacet,
} from '@wow-two-beta/fe-events/kit';

import type { EventPillChoiceFacet } from '@/domain/events/EventPillOption';
import { eventPillHints, pillHintFadeDuration, pillHintOpenDelay, withPillHints } from '@/domain/events/EventPillHints';
import { ocharoKinds, ocharoRegions } from '@/domain/events/Events';

const choice = (
  key: string,
  values: string[],
  kind: EventsChoiceFacet['kind'] = EventsFacetKind.Multi,
): EventsFacet => ({
  key,
  label: key,
  kind,
  placement: EventsFacetPlacement.Inline,
  options: values.map((value) => ({ value, label: value, count: 1 })),
});

describe('the pill hints', () => {
  it('defines tooltips for the four region buttons and all eight kinds', () => {
    expect(Object.keys(eventPillHints)).toEqual(['scope', 'kind']);
    expect(Object.keys(eventPillHints.scope!)).toEqual(['all', 'national', 'central-asia', 'international']);
    expect(Object.keys(eventPillHints.kind!)).toEqual([
      'runway',
      'trade-fair',
      'market',
      'exhibition',
      'competition',
      'festival',
      'conference',
      'other',
    ]);
    expect(eventPillHints.scope!.all).toBe('Events in all regions.');
    expect(eventPillHints.scope!.national).toBe('Events in Uzbekistan.');
    expect(eventPillHints.scope!['central-asia']).toBe(
      'Events in Kazakhstan, Kyrgyzstan, Tajikistan and Turkmenistan.',
    );
    expect(eventPillHints.scope!.international).toBe('Events anywhere else in the world.');
    expect(eventPillHints.kind!.runway).toBe('A fashion show where designers present collections on a catwalk.');
    expect(eventPillHints.kind!['trade-fair']).toBe(
      'A business fair where brands, makers and buyers meet to sell and source goods.',
    );
    expect(eventPillHints.kind!.market).toBe(
      'A public pop-up market where independent brands sell straight to shoppers.',
    );
    expect(eventPillHints.kind!.exhibition).toBe(
      'A curated display of fashion, textile or design work that people visit.',
    );
    expect(eventPillHints.kind!.competition).toBe('A contest or award where designers or brands compete for a prize.');
    expect(eventPillHints.kind!.festival).toBe('A multi-day public celebration of fashion, craft or culture.');
    expect(eventPillHints.kind!.conference).toBe('A talk-led gathering where the industry shares knowledge and meets.');
    expect(eventPillHints.kind!.other).toBe('Any event that fits none of these but could still matter to Ocharo.');
  });

  it('cover every region and every kind Ocharo offers', () => {
    expect(['all', ...ocharoRegions().map((region) => region.key)]).toEqual(Object.keys(eventPillHints.scope!));
    expect(ocharoKinds().map((kind) => kind.key)).toEqual(Object.keys(eventPillHints.kind!));
  });

  it('opens the hint card after 350 ms with a 200 ms fade', () => {
    expect(pillHintOpenDelay).toBe(350);
    expect(pillHintFadeDuration).toBe(200);
  });
});

describe('decorating facets with hints', () => {
  it('gives each scope and kind option a hint with its description when the table holds its value', () => {
    const [scope, kind] = withPillHints([
      choice('scope', ['all', 'national', 'central-asia', 'international'], EventsFacetKind.Single),
      choice('kind', ['runway', 'trade-fair', 'webinar']),
    ]) as EventPillChoiceFacet[];

    expect(scope!.options.map((option) => option.hint?.description)).toEqual([
      'Events in all regions.',
      'Events in Uzbekistan.',
      'Events in Kazakhstan, Kyrgyzstan, Tajikistan and Turkmenistan.',
      'Events anywhere else in the world.',
    ]);
    expect(kind!.options.map((option) => option.hint?.description)).toEqual([
      'A fashion show where designers present collections on a catwalk.',
      'A business fair where brands, makers and buyers meet to sell and source goods.',
      undefined,
    ]);
    expect(scope!.options[1]!.hint).toEqual({ description: 'Events in Uzbekistan.' });
  });

  it('keeps the rest of each option: its value, label and count', () => {
    const [kind] = withPillHints([choice('kind', ['market'])]) as EventPillChoiceFacet[];

    expect(kind!.options[0]).toMatchObject({ value: 'market', label: 'market', count: 1 });
  });

  it('leaves the other facets, the toggles and the options with no hint as they were, the same objects', () => {
    const stage = choice('stage', ['runway', 'national']);
    const city = choice('city', ['other']);
    const toggle: EventsFacet = {
      key: 'priority',
      label: 'High priority',
      kind: EventsFacetKind.Toggle,
      placement: EventsFacetPlacement.Popover,
      count: 2,
    };
    const plain = choice('kind', ['webinar']);

    const decorated = withPillHints([stage, city, toggle, plain]);

    expect(decorated[0]).toBe(stage);
    expect(decorated[1]).toBe(city);
    expect(decorated[2]).toBe(toggle);
    expect((decorated[3] as EventPillChoiceFacet).options[0]).toBe((plain as EventsChoiceFacet).options[0]);
  });

  it('does not change the facets it is given, and keeps their order', () => {
    const scope = choice('scope', ['national']);
    const definitions = [choice('stage', ['candidate']), scope];

    const decorated = withPillHints(definitions);

    expect(decorated.map((definition) => definition.key)).toEqual(['stage', 'scope']);
    expect((scope as EventsChoiceFacet).options[0]).not.toHaveProperty('hint');
  });

  it('reads no hint from a value that is a member of every object, such as constructor', () => {
    const [kind] = withPillHints([choice('kind', ['constructor', 'toString'])]) as EventPillChoiceFacet[];

    expect(kind!.options.every((option) => option.hint === undefined)).toBe(true);
  });
});
