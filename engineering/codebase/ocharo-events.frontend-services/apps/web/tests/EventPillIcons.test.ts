import { describe, expect, it } from 'vitest';
import {
  EventsFacetKind,
  EventsFacetPlacement,
  type EventsChoiceFacet,
  type EventsFacet,
} from '@wod-sdk-beta/fe-events/kit';

import { eventKindIcons } from '@/presentation/events/icons/EventKindIcons';
import { eventRegionIcons } from '@/presentation/events/icons/EventRegionIcons';
import { eventPillIcons, withPillIcons } from '@/presentation/events/icons/EventPillIcons';
import type { EventPillChoiceFacet, EventPillFacet } from '@/domain/events/models/EventPillOption';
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
  options: values.map((value) => ({ value, label: value, count: 1 })),
});
const optionsOf = (definition: EventPillFacet | undefined) => (definition as EventPillChoiceFacet).options;

describe('the pill icons', () => {
  it('use the custom icon set for event kinds and the custom region icons', () => {
    expect(eventPillIcons).toEqual({
      scope: eventRegionIcons,
      kind: eventKindIcons,
    });
  });

  it('covers every region and kind Ocharo offers', () => {
    expect(Object.keys(eventPillIcons.scope!)).toEqual(ocharoRegions().map((region) => region.key));
    expect(Object.keys(eventPillIcons.kind!).sort()).toEqual(
      ocharoKinds()
        .map((kind) => kind.key)
        .sort(),
    );
  });
});

describe('decorating facets with icons', () => {
  it('gives each known scope and kind option the icon of its value', () => {
    const [scope, kind] = withPillIcons([
      choice('scope', ['national', 'central-asia', 'international']),
      choice('kind', ['runway', 'trade-fair', 'webinar', 'other']),
    ]);

    expect(optionsOf(scope).map((option) => option.icon)).toEqual(Object.values(eventRegionIcons));
    expect(optionsOf(kind).map((option) => option.icon)).toEqual([
      eventKindIcons.runway,
      eventKindIcons['trade-fair'],
      undefined,
      eventKindIcons.other,
    ]);
  });

  it('keeps the rest of each option: its value, label and count', () => {
    const [kind] = withPillIcons([choice('kind', ['market'])]);

    expect(optionsOf(kind)[0]).toMatchObject({
      value: 'market',
      label: 'market',
      count: 1,
      icon: eventKindIcons.market,
    });
  });

  it('leaves the other facets, the toggles and the options with no icon as they were, the same objects', () => {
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

    const decorated = withPillIcons([stage, city, toggle, plain]);

    expect(decorated[0]).toBe(stage);
    expect(decorated[1]).toBe(city);
    expect(decorated[2]).toBe(toggle);
    expect(optionsOf(decorated[3])[0]).toBe(optionsOf(plain)[0]);
  });

  it('does not change the facets it is given, and keeps their order', () => {
    const scope = choice('scope', ['national']);
    const definitions = [choice('stage', ['candidate']), scope];

    const decorated = withPillIcons(definitions);

    expect(decorated.map((definition) => definition.key)).toEqual(['stage', 'scope']);
    expect(optionsOf(scope)[0]).not.toHaveProperty('icon');
  });

  it('reads no icon from a value that is a member of every object, such as constructor', () => {
    const [kind] = withPillIcons([choice('kind', ['constructor', 'toString'])]);

    expect(optionsOf(kind).every((option) => option.icon === undefined)).toBe(true);
  });
});
