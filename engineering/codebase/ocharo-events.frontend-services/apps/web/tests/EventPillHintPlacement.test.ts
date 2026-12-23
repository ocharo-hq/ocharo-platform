import { flushPromises, mount } from '@vue/test-utils';
import { MapPin } from 'lucide-vue-next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from '@wod-sdk-beta/fe/presentation/overlays';
import { EventsFacetKind, EventsFacetPlacement } from '@wod-sdk-beta/fe-events/kit';

import EventRegionPills from '@/presentation/events/filters/EventRegionPills.vue';

const facet = {
  key: 'scope',
  label: 'Region',
  kind: EventsFacetKind.Multi,
  placement: EventsFacetPlacement.Popover,
  options: [{ value: 'national', label: 'National', icon: MapPin }],
};

afterEach(() => vi.unstubAllGlobals());

describe('a pill’s hint card', () => {
  // A tapped pill keeps focus and its card with it, so under touch the card must not stand over what is above.
  it.each([
    ['below a touched pill', 'coarse', 'bottom'],
    ['above a pill under a mouse', 'fine', 'top'],
  ])('opens %s', async (_, pointer, placement) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === `(pointer: ${pointer})`,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const wrapper = mount(EventRegionPills, { props: { facet, modelValue: [] } });
    await flushPromises();

    expect(wrapper.getComponent(Tooltip).props('placement')).toBe(placement);
    wrapper.unmount();
  });
});
