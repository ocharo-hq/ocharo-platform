import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { MapPin } from 'lucide-vue-next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoarseHitArea } from '@wod-sdk-beta/fe/foundation/styles';
import { EventsFacetKind, EventsFacetPlacement, eventsFilterLabels } from '@wod-sdk-beta/fe-events/kit';

import { feedbackBus, notifyError } from '@/application/common/hooks/UseFeedback';
import EventFacetPicker from '@/presentation/events/filters/EventFacetPicker.vue';
import EventPillHintContent from '@/presentation/events/filters/EventPillHintContent.vue';
import EventRegionPills from '@/presentation/events/filters/EventRegionPills.vue';
import EventSourcePicker from '@/presentation/events/filters/EventSourcePicker.vue';

/** Marks the one phrase whose passing through the translator a test looks for. */
vi.mock('@/application/common/hooks/UseUiLocale', async (original) => {
  const real = await original<typeof import('@/application/common/hooks/UseUiLocale')>();
  return {
    ...real,
    useUiLocale: () => {
      const locale = real.useUiLocale();
      const t: typeof locale.t = (source, parameters) =>
        source === 'Search cities…' ? 'Translated search' : locale.t(source, parameters);
      return { ...locale, t };
    },
  };
});

let wrapper: VueWrapper | undefined;
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const facet = (key: string, options: object[]) => ({
  key,
  label: key,
  kind: EventsFacetKind.Multi,
  placement: EventsFacetPlacement.Popover,
  options: options as never,
});
/** Opens the facet's panel the way a pointer does. */
async function open() {
  const trigger = wrapper!.get('[data-test="event-filter-picker"]').element as HTMLElement;
  trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  await flushPromises();
}

describe('a pill’s hint card (E11)', () => {
  const hint = (option: object) => {
    wrapper = mount(EventPillHintContent, { props: { option: { label: 'National', ...option } } });
    return wrapper;
  };

  it('counts one event as one event', () => {
    expect(hint({ count: 1 }).get('[data-test="pill-hint-count"]').text()).toBe('1 event');
  });

  it('shows the option’s icon where it has no image', () => {
    const card = hint({ icon: MapPin, hint: { description: 'Events in Uzbekistan.' } });

    expect(card.get('[data-test="pill-hint-icon"]').find('svg').exists()).toBe(true);
  });

  it('shows no empty picture box for an option with neither', () => {
    const card = hint({ hint: { description: 'Events in Uzbekistan.' } });

    expect(card.find('img').exists()).toBe(false);
    expect(card.find('[aria-hidden="true"]').exists()).toBe(false);
  });
});

describe('touch targets (E12)', () => {
  it('gives a pill a finger’s reach that stops short of its neighbour', () => {
    wrapper = mount(EventRegionPills, {
      props: {
        facet: facet('scope', [{ value: 'national', label: 'National', icon: MapPin }]),
        modelValue: [],
      },
      attachTo: document.body,
    });

    const classes = wrapper.get('button').classes();
    expect(classes).toEqual(expect.arrayContaining(['relative', ...CoarseHitArea.After.split(' ')]));
    expect(classes).toContain('[--coarse-hit-gap-x:calc(0.25rem+2px)]');
  });

  it('makes the source rows 44 px high under a finger, so their reaches do not overlap', async () => {
    const source = { value: 'afisha', label: 'Afisha', count: 2 };
    wrapper = mount(EventSourcePicker, {
      props: {
        facet: facet('source', [{ ...source, sourceChannels: [] }]),
        placeholder: 'Any',
        modelValue: [],
      },
      attachTo: document.body,
    });
    await open();

    const row = document.querySelector('[data-test="event-source-option"]')!;
    expect([...row.classList]).toEqual(expect.arrayContaining(['phone:h-11', 'pointer-coarse:h-11']));
  });
});

describe('interface wording (E13)', () => {
  it('translates the city search’s label', async () => {
    wrapper = mount(EventFacetPicker, {
      props: {
        facet: facet('city', [{ value: 'tashkent', label: 'Tashkent' }]),
        labels: eventsFilterLabels('en'),
        modelValue: [],
      },
      attachTo: document.body,
    });
    await open();

    expect(document.querySelector('input[placeholder="Translated search"]')).not.toBeNull();
  });

  it('shows every error it is given, with no sentence filtered out', () => {
    const notify = vi.spyOn(feedbackBus, 'notify');

    notifyError('The request was cancelled. Your edits have been retained.');
    notifyError('');

    expect(notify).toHaveBeenCalledTimes(1);
  });
});
