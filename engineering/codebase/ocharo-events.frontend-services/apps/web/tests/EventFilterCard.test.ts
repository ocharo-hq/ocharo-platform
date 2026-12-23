import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, type MaybeRefOrGetter } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { DeviceClass, TailwindBreakpoints, provideDeviceTargets } from '@wod-sdk-beta/fe/foundation/device';
import {
  EventsFacetKind,
  EventsFacetPlacement,
  eventsFilterLabels,
  type EventsFacet,
  type EventsFilterSelection,
} from '@wod-sdk-beta/fe-events/kit';

import EventFilterCard from '@/presentation/events/filters/EventFilterCard.vue';
import { pillHintOpenDelay } from '@/domain/events/constants/EventPillHints';
import { provideDeviceClass } from './helpers/DeviceClassProvider';
import { stubViewport } from './helpers/EventsApp';

// The viewport is a tablet-wide 820px; the card serves the class it is given, desktop unless a test says otherwise.
beforeEach(() => stubViewport(820));
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

let wrapper: VueWrapper | undefined;

/** Region, kind (in the order a service sends them), and the facets behind Filters, each with a count. */
const facets = (): EventsFacet[] => [
  {
    key: 'scope',
    label: 'Region',
    kind: EventsFacetKind.Multi,
    placement: EventsFacetPlacement.Inline,
    options: [
      { value: 'international', label: 'International', count: 0 },
      { value: 'national', label: 'National', count: 4 },
      { value: 'central-asia', label: 'Central Asia', count: 2 },
    ],
  },
  {
    key: 'kind',
    label: 'Kind',
    kind: EventsFacetKind.Multi,
    placement: EventsFacetPlacement.Inline,
    options: [
      { value: 'other', label: 'Other', count: 0 },
      { value: 'runway', label: 'Runway show', count: 3 },
      { value: 'conference', label: 'Conference', count: 0 },
      { value: 'trade-fair', label: 'Trade fair', count: 5 },
    ],
  },
  {
    key: 'stage',
    label: 'Stage',
    kind: EventsFacetKind.Multi,
    placement: EventsFacetPlacement.Popover,
    options: [
      { value: 'candidate', label: 'Candidate', count: 6 },
      { value: 'shortlisted', label: 'Favorites', count: 2 },
    ],
  },
  {
    key: 'city',
    label: 'City',
    kind: EventsFacetKind.Multi,
    placement: EventsFacetPlacement.Popover,
    options: [
      { value: 'tashkent', label: 'Tashkent', count: 3 },
      { value: 'almaty', label: 'Almaty', count: 1 },
    ],
  },
  {
    key: 'priority',
    label: 'High priority',
    kind: EventsFacetKind.Toggle,
    placement: EventsFacetPlacement.Popover,
    count: 2,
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
];

interface Mounted {
  readonly selection: { value: EventsFilterSelection };
  readonly search: { value: string };
  readonly events: { clear: number; accept: number; decline: number };
}

/** Serves the card the classes `AppRoot` declares, desktop and phone, against the stubbed viewport. */
const Declared = 'declared';
type Served = MaybeRefOrGetter<DeviceClass> | typeof Declared;

/** Mounts the card over real `v-model` state and tallies what it reports. */
async function mountCard(
  props: Record<string, unknown> = {},
  initial: EventsFilterSelection = {},
  served: Served = DeviceClass.Desktop,
): Promise<Mounted> {
  const selection = ref<EventsFilterSelection>(initial);
  const search = ref('');
  const events = { clear: 0, accept: 0, decline: 0 };
  wrapper = mount(
    defineComponent({
      setup() {
        if (served === Declared) provideDeviceTargets([DeviceClass.Desktop, DeviceClass.Phone], TailwindBreakpoints);
        return () =>
          h(EventFilterCard, {
            facetDefinitions: facets(),
            labels: eventsFilterLabels('en'),
            getShareHref: () => '/events?sharedFilters=1',
            modelValue: selection.value,
            'onUpdate:modelValue': (next: EventsFilterSelection) => (selection.value = next),
            search: search.value,
            'onUpdate:search': (next: string) => (search.value = next),
            onClear: () => (events.clear += 1),
            onAcceptOffer: () => (events.accept += 1),
            onDeclineOffer: () => (events.decline += 1),
            ...props,
          });
      },
    }),
    { attachTo: document.body, global: { provide: served === Declared ? {} : provideDeviceClass(served) } },
  );
  await flushPromises();
  return { selection, search, events };
}

const card = () => wrapper!.get('[data-test="event-filters"]');
/** The summary's count: a live region holding the wide and the compact text. */
const count = () => card().get('[data-filter-summary-count]');
/** The count's wide words, as a reader of the full strip sees them. */
const matchText = () => count().get(':scope > span > span').text();
const clearButton = () => card().get('[data-filter-summary-clear]');
/** The kind dropdown's field: the SDK `PillSelect`'s combobox button. */
const kindField = () => card().get('[data-test="event-kind-select"]');
/** Opens a panel the way a pointer does, which reports a click count. */
async function open(button: HTMLElement): Promise<void> {
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  await flushPromises();
}
const rows = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const rowOf = (label: string) => rows().find((row) => row.textContent?.includes(label))!;
const regionPills = () => card().findAll('[data-test="event-region-pills"] button');
const regionGroup = () => card().get('[data-test="event-region-pills"]');
const regionPill = (label: string) => regionPills().find((pill) => pill.attributes('aria-label')?.startsWith(label))!;

describe('the filter card layout', () => {
  it('puts the desktop strip in one row, with search first and the actions last, in keyboard order', async () => {
    await mountCard({ matchCount: 3, totalCount: 9 });

    expect(card().classes()).toEqual(expect.arrayContaining(['rounded-2xl', 'p-3', 'sm:p-5']));
    const primary = card().get('[data-test="event-filter-primary"]');
    expect(primary.findAll(':scope > div').map((part) => part.attributes('data-test'))).toEqual([
      'event-filter-search',
      'event-filter-types',
      'event-filter-region-results',
      'event-filter-summary',
      'event-filter-actions',
    ]);
    // The app declares no tablet, so there is no second row for one.
    expect(card().find('[data-test="event-filter-secondary"]').exists()).toBe(false);
    const row = primary.element;
    const parts = [
      '[data-test="event-filter-search"]',
      '[data-test="event-kind-select"]',
      '[data-test="event-region-pills"]',
      '[data-test="event-filter-dates"]',
      '[data-test="event-filters-button"]',
      '[data-filter-summary-count]',
      '[data-filter-summary-clear]',
      '[data-test="share-event-filters"]',
    ].map((selector) => row.querySelector(selector));
    expect(parts.every((part) => part !== null)).toBe(true);
    for (let index = 1; index < parts.length; index += 1)
      expect(parts[index - 1]!.compareDocumentPosition(parts[index]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const summary = card().get('[data-test="event-filter-summary"]');
    expect(summary.attributes('data-filter-summary')).toBeDefined();
    expect(summary.attributes('aria-label')).toBe('Filter results');
    expect(matchText()).toBe('3 out of 9');
    expect(regionGroup().element.nextElementSibling).toBe(card().get('[data-test="event-filter-dates"]').element);
    expect(summary.findAll('button').map((button) => button.attributes('aria-label'))).toEqual([
      'Additional filters',
      'Clear all',
    ]);
  });

  it('makes the strip the summary’s container, so the count shortens by the strip’s width, never the device', async () => {
    await mountCard({ matchCount: 3, totalCount: 9 });

    expect(card().get('[data-test="event-filter-row"]').classes()).toContain('@container');
    expect(count().text()).toContain('3 / 9');
  });

  it('matches the basic and expanded filter controls to the 40 px search input', async () => {
    await mountCard();

    const search = card().get('[data-test="event-filter-search"] input');
    const filters = card().get('[data-test="event-filters-button"]');
    const summary = card().get('[data-test="event-filter-summary"]');
    for (const control of [search, regionGroup(), kindField(), summary]) {
      expect(control.classes().filter((name) => name.startsWith('h-'))).toEqual(['h-10']);
    }

    await open(filters.element as HTMLElement);
    const expansion = card().get('[data-test="event-additional-filters"]');
    const pickers = expansion.findAll('[data-test="event-filter-picker"]');
    expect(pickers).toHaveLength(3);
    for (const picker of pickers) {
      expect(picker.classes().filter((name) => name.startsWith('h-'))).toEqual(['h-10']);
    }
    expect(expansion.find('[data-test="event-filter-toggle"]').exists()).toBe(false);
  });

  it('shows no row of chips and disables Clear while nothing is chosen', async () => {
    await mountCard();

    expect(card().find('[data-test="event-filter-chips"]').exists()).toBe(false);
    expect(clearButton().attributes('disabled')).toBeDefined();
  });

  it('keeps the primary filters and actions in the phone card and opens three extra fields', async () => {
    stubViewport(390);
    await mountCard({ matchCount: 3, totalCount: 9 }, {}, DeviceClass.Phone);

    const row = card().get('[data-test="event-filter-row"]');
    expect(row.find('[data-test="event-filter-search"] input').exists()).toBe(true);
    expect(row.find('[data-test="event-kind-select"]').exists()).toBe(true);
    expect(row.find('[data-test="event-region-pills"]').exists()).toBe(true);
    expect(row.find('[data-test="event-filter-dates"]').exists()).toBe(true);
    expect(matchText()).toBe('3 out of 9');
    expect(row.find('[aria-label="Share filters"]').exists()).toBe(true);
    await open(row.get('[data-test="event-phone-filters"]').element as HTMLElement);
    const sheet = document.querySelector('[data-test="event-filter-sheet"]')!;
    expect([...sheet.querySelectorAll('[data-facet]')].map((field) => field.getAttribute('data-facet'))).toEqual([
      'stage',
      'city',
      'source',
    ]);
  });
});

describe('the served device class', () => {
  it('gives the phone class the sheet and the stacked strip at a wide viewport', async () => {
    stubViewport(1440);
    await mountCard({}, {}, DeviceClass.Phone);

    expect(card().find('[data-test="event-phone-filters"]').exists()).toBe(true);
    expect(card().find('[data-test="event-filters-button"]').exists()).toBe(false);
    expect(card().find('[data-test="event-additional-filters"]').exists()).toBe(false);
    expect(card().classes()).toEqual(expect.arrayContaining(['p-2']));
    expect(card().get('[data-test="event-filter-types"]').classes()).toContain('w-28');
    expect(card().get('[data-test="event-filter-search"]').classes()).toContain('basis-[calc(100%-7.75rem)]');
  });

  it('gives the desktop class the inline popover and the expansion at a narrow viewport', async () => {
    stubViewport(390);
    await mountCard({}, {}, DeviceClass.Desktop);

    expect(card().find('[data-test="event-filters-button"]').exists()).toBe(true);
    expect(card().find('[data-test="event-additional-filters"]').exists()).toBe(true);
    expect(card().find('[data-test="event-phone-filters"]').exists()).toBe(false);
    expect(card().classes()).toEqual(expect.arrayContaining(['p-3', 'sm:p-5']));
    expect(card().get('[data-test="event-filter-types"]').classes()).not.toContain('w-28');
    expect(card().get('[data-test="event-filter-search"]').classes()).not.toContain('basis-[calc(100%-7.75rem)]');
  });

  it('follows a class that changes while the card is open', async () => {
    const served = ref<DeviceClass>(DeviceClass.Desktop);
    await mountCard({}, {}, served);
    expect(card().find('[data-test="event-filters-button"]').exists()).toBe(true);

    served.value = DeviceClass.Phone;
    await flushPromises();
    expect(card().find('[data-test="event-filters-button"]').exists()).toBe(false);
    expect(card().find('[data-test="event-phone-filters"]').exists()).toBe(true);
  });

  it.each([
    [639, 'phone'],
    [767, 'phone'],
    [820, 'phone'],
    [1023, 'phone'],
    [1024, 'desktop'],
    [1440, 'desktop'],
  ])('serves a %ipx viewport the %s strip, with no tablet strip between', async (width, served) => {
    stubViewport(width);
    await mountCard({}, {}, Declared);

    expect(card().find('[data-test="event-phone-filters"]').exists()).toBe(served === 'phone');
    expect(card().find('[data-test="event-filters-button"]').exists()).toBe(served === 'desktop');
    expect(card().find('[data-test="event-filter-secondary"]').exists()).toBe(false);
  });

  it('shortens the search placeholder where its field is too narrow for the kit’s words, on a wide strip too', async () => {
    const observed: { strip: number; field: number } = { strip: 902, field: 160 };
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: (entries: unknown[]) => void) {}
        observe(target: Element): void {
          const width = target.matches('[data-test="event-filter-search"]') ? observed.field : observed.strip;
          this.callback([{ target, contentRect: { width, height: 44 } }]);
        }
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    await mountCard({}, {}, DeviceClass.Desktop);
    expect(card().get('input[aria-label="Search events"]').attributes('placeholder')).toBe('Search…');
    wrapper?.unmount();
    wrapper = undefined;

    Object.assign(observed, { strip: 338, field: 216 });
    await mountCard({}, {}, DeviceClass.Phone);
    expect(card().get('input[aria-label="Search events"]').attributes('placeholder')).toBe(
      eventsFilterLabels('en').searchPlaceholder,
    );
  });

  it('gives the search and the kinds their own row where one row is too short for every control', async () => {
    const width = { strip: 831 };
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: (entries: unknown[]) => void) {}
        observe(target: Element): void {
          this.callback([{ target, contentRect: { width: width.strip, height: 44 } }]);
        }
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 200, height: 44 } as DOMRect);
    const search = () => card().get('[data-test="event-filter-search"]').classes();
    await mountCard({}, {}, DeviceClass.Desktop);
    expect(search()).toContain('basis-[calc(100%-7.75rem)]');
    wrapper?.unmount();
    wrapper = undefined;

    width.strip = 1000;
    await mountCard({}, {}, DeviceClass.Desktop);
    expect(search()).not.toContain('basis-[calc(100%-7.75rem)]');
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore();
  });
});

describe('the region pills', () => {
  it('shows three unselected icon buttons with accessible names and counts', async () => {
    await mountCard();

    expect(regionPills().map((pill) => pill.attributes('aria-label'))).toEqual([
      'National, 4 events',
      'Central Asia, 2 events',
      'International, 0 events',
    ]);
    expect(regionGroup().attributes('aria-label')).toBe('Region');
    expect(regionPills().every((pill) => pill.text() === '' && pill.find('svg').exists())).toBe(true);
    expect(regionPills().map((pill) => pill.attributes('aria-pressed'))).toEqual(['false', 'false', 'false']);
  });

  it('selects and clears regions independently', async () => {
    const { selection } = await mountCard();

    await regionPill('National').trigger('click');
    expect(selection.value).toEqual({ scope: ['national'] });
    expect(regionPill('National').attributes('aria-pressed')).toBe('true');

    await regionPill('Central Asia').trigger('click');
    expect(selection.value).toEqual({ scope: ['national', 'central-asia'] });
    expect(regionPill('National').attributes('aria-pressed')).toBe('true');
    expect(regionPill('Central Asia').attributes('aria-pressed')).toBe('true');

    await regionPill('Central Asia').trigger('click');
    expect(selection.value).toEqual({ scope: ['national'] });
    await regionPill('National').trigger('click');
    expect(selection.value).toEqual({});
  });

  it('give the pill of an unchosen region with no events the muted look and keep it pressable', async () => {
    const { selection } = await mountCard();

    expect(regionPill('International').attributes('data-empty')).toBeDefined();
    expect(regionPill('International').attributes('disabled')).toBeUndefined();
    expect(regionPill('National').attributes('data-empty')).toBeUndefined();

    await regionPill('International').trigger('click');
    expect(selection.value).toEqual({ scope: ['international'] });
    expect(regionPill('International').attributes('data-empty')).toBeUndefined();
  });

  it('shows a region’s icon, description and count on focus and hover', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await mountCard();

    await regionPill('Central Asia').trigger('focus');
    await vi.advanceTimersByTimeAsync(pillHintOpenDelay);
    expect(document.querySelectorAll('[data-test="pill-hint-icon"]')).toHaveLength(1);
    expect(document.querySelector('[data-test="pill-hint-description"]')?.textContent).toContain(
      'Events in Kazakhstan, Kyrgyzstan, Tajikistan and Turkmenistan.',
    );
    await regionPill('Central Asia').trigger('blur');
    await vi.advanceTimersByTimeAsync(201);

    await regionPill('National').trigger('pointerenter');
    await vi.advanceTimersByTimeAsync(pillHintOpenDelay);
    expect(document.querySelector('[data-test="pill-hint-label"]')?.textContent).toBe('National');
    expect(document.querySelector('[data-test="pill-hint-description"]')?.textContent).toContain(
      'Events in Uzbekistan.',
    );
    expect(document.querySelector('[data-test="pill-hint-count"]')?.textContent?.trim()).toBe('4 events');
  });
});

describe('the kind dropdown', () => {
  it('is one combobox named Kind, an SDK PillSelect, and not a row of pills or a native select', async () => {
    await mountCard();

    expect(kindField().element.tagName).toBe('BUTTON');
    expect(kindField().attributes('role')).toBe('combobox');
    // Its accessible name is the facet's label and a summary of the choice.
    expect(kindField().attributes('aria-label')).toBe('Kind: Any');
    expect(kindField().attributes('aria-haspopup')).toBe('listbox');
    expect(card().find('select').exists()).toBe(false);
    expect(card().find('[role="group"][aria-label="Kind"]').exists()).toBe(false);
  });

  it('lists the kinds in the fixed order with an icon, a label and a count on each row, whatever order the service sends', async () => {
    await mountCard({ matchCount: 8, totalCount: 8 });
    await open(kindField().element as HTMLElement);

    expect(
      rows().map((row) => [row.querySelector('.truncate')!.textContent, row.textContent!.replace(/\D+/g, '')]),
    ).toEqual([
      ['Trade fair', '5'],
      ['Runway show', '3'],
      ['Exhibition', '0'],
      ['Market', '0'],
      ['Festival', '0'],
      ['Competition', '0'],
      ['Conference', '0'],
      ['Other', '0'],
    ]);
    expect(rowOf('Trade fair').querySelector('svg.lucide-trade-fair path')?.getAttribute('stroke-width')).toBe('1.65');
    expect(rowOf('Runway show').querySelector('svg.lucide-runway-show')).not.toBeNull();
    expect(rowOf('Conference').querySelector('svg.lucide-conference-lectern')).not.toBeNull();
    expect(rowOf('Other').querySelector('svg.lucide-other-event')).not.toBeNull();
  });

  it('greys a kind with no events that is not chosen, and keeps it selectable', async () => {
    await mountCard();
    await open(kindField().element as HTMLElement);

    expect(rowOf('Conference').hasAttribute('data-empty')).toBe(true);
    expect(rowOf('Other').hasAttribute('data-empty')).toBe(true);
    expect(rowOf('Trade fair').hasAttribute('data-empty')).toBe(false);
    expect(rowOf('Conference').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('takes several kinds, writes them in the fixed order of the panel, and keeps the panel open', async () => {
    const { selection } = await mountCard();
    await open(kindField().element as HTMLElement);

    rowOf('Runway show').click();
    await flushPromises();
    rowOf('Trade fair').click();
    await flushPromises();

    expect(selection.value).toEqual({ kind: ['runway', 'trade-fair'] });
    expect(rowOf('Runway show').getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();
  });

  it('shows the chosen kinds as icon-only chips named by their labels', async () => {
    await mountCard({}, { kind: ['runway', 'trade-fair'] });

    const chips = kindField().findAll('[data-pill-select-pills] > [data-pill-select-pill]');
    expect(chips.map((chip) => chip.attributes('aria-label'))).toEqual(['Trade fair', 'Runway show']);
    expect(kindField().classes()).toEqual(expect.arrayContaining(['ps-1', 'pe-2.5']));
    expect(chips.every((chip) => chip.find('svg').exists() && chip.text() === '')).toBe(true);
    expect(chips[0]!.find('svg.lucide-trade-fair').exists()).toBe(true);
    expect(chips[1]!.find('svg.lucide-runway-show').exists()).toBe(true);
    expect(kindField().attributes('aria-label')).toBe('Kind: Trade fair and Runway show');
  });

  it('shows the selected kind’s hint after a short hover and fades it over 200 ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await mountCard({}, { kind: ['runway'] });

    const chip = kindField().get('[data-pill-select-pills] > [data-pill-select-pill]').element;
    chip.dispatchEvent(new PointerEvent('pointerenter'));
    await vi.advanceTimersByTimeAsync(pillHintOpenDelay - 1);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    await vi.advanceTimersByTimeAsync(1);

    const tooltip = document.querySelector<HTMLElement>('[role="tooltip"]');
    expect(tooltip?.querySelectorAll('[data-test="pill-hint-icon"]')).toHaveLength(1);
    expect(tooltip?.querySelector('[data-test="pill-hint-label"]')?.textContent).toBe('Runway show');
    expect(tooltip?.querySelector('[data-test="pill-hint-description"]')?.textContent).toContain(
      'A fashion show where designers present collections on a catwalk.',
    );
    expect(tooltip?.querySelector('[data-test="pill-hint-count"]')?.textContent?.trim()).toBe('3 events');
    expect(tooltip?.style.transition).toBe('opacity 200ms ease-out');

    await open(kindField().element as HTMLElement);
    await vi.advanceTimersByTimeAsync(200);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('keeps the dropdown rows free of tooltips while hovering or navigating by keyboard', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await mountCard({}, { kind: ['runway'] });
    const field = kindField().element;
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();

    const listbox = document.querySelector('[role="listbox"]')!;
    expect(listbox.hasAttribute('aria-activedescendant')).toBe(true);
    await vi.advanceTimersByTimeAsync(pillHintOpenDelay);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    rowOf('Trade fair').dispatchEvent(new PointerEvent('pointerenter'));
    await vi.advanceTimersByTimeAsync(pillHintOpenDelay);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('opens with a chosen kind shown as chosen in the panel', async () => {
    await mountCard({}, { kind: ['runway'] });
    await open(kindField().element as HTMLElement);

    expect(rowOf('Runway show').getAttribute('aria-selected')).toBe('true');
    expect(rowOf('Trade fair').getAttribute('aria-selected')).toBe('false');
  });
});

describe('the desktop kind pills', () => {
  it('lets each icon toggle independently and carries its choices into the phone dropdown', async () => {
    type Listener = (event: { matches: boolean }) => void;
    let hover: Listener | undefined;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(hover: hover)',
      addEventListener: (_type: string, listener: Listener) => {
        if (query === '(hover: hover)') hover = listener;
      },
      removeEventListener: () => undefined,
    }));
    // A strip wide enough for the eight pills beside the other controls.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: (entries: unknown[]) => void) {}
        observe(target: Element): void {
          this.callback([{ target, contentRect: { width: 1200, height: 44 } }]);
        }
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    const served = ref<DeviceClass>(DeviceClass.Desktop);
    const { selection } = await mountCard({}, {}, served);
    const group = card().get('[data-test="event-kind-pills"]');
    const [tradeFair, runway] = group.findAll('button');
    const conference = group.get('button[aria-label^="Conference"]');
    expect(group.attributes('aria-label')).toBe('Kind');
    expect(group.findAll('button')).toHaveLength(8);
    expect(group.findAll('button').every((button) => button.text() === '')).toBe(true);

    await tradeFair!.trigger('click');
    await runway!.trigger('click');
    await conference.trigger('click');
    expect(selection.value.kind).toEqual(['trade-fair', 'runway', 'conference']);
    await tradeFair!.trigger('click');
    expect(selection.value.kind).toEqual(['runway', 'conference']);

    served.value = DeviceClass.Phone;
    await flushPromises();
    expect(card().find('[data-test="event-kind-pills"]').exists()).toBe(false);
    expect(kindField().attributes('aria-label')).toBe('Kind: Runway show and Conference');

    // The strip's width picks the layout, not the input: a desktop that cannot hover keeps the pills.
    served.value = DeviceClass.Desktop;
    hover?.({ matches: false });
    await flushPromises();
    expect(card().find('[data-test="event-kind-pills"]').exists()).toBe(true);
    expect(card().find('[data-test="event-kind-select"]').exists()).toBe(false);
  });
});

describe('the additional filter expansion', () => {
  const button = () => card().get('[data-test="event-filters-button"]');
  const expansion = () => card().element.querySelector<HTMLElement>('[data-test="event-additional-filters"]');

  it('expands and collapses independently owned dropdowns below the basic filters', async () => {
    await mountCard();

    expect(button().attributes('aria-label')).toBe('Additional filters');
    expect(button().attributes('aria-expanded')).toBe('false');
    expect(expansion()?.hasAttribute('inert')).toBe(true);
    await open(button().element as HTMLElement);
    expect(button().attributes('aria-expanded')).toBe('true');
    expect(expansion()?.id).toBe(button().attributes('aria-controls'));
    await open(button().element as HTMLElement);
    expect(button().attributes('aria-expanded')).toBe('false');
    expect(expansion()?.hasAttribute('inert')).toBe(true);
    expect(expansion()?.getAttribute('data-state')).toBe('closed');
  });

  it('lists the dropdown facets while omitting switches', async () => {
    await mountCard();
    await open(button().element as HTMLElement);

    const entries = [...expansion()!.querySelectorAll<HTMLElement>('[data-facet]')];
    expect(entries.map((entry) => entry.dataset.facet)).toEqual(['stage', 'city', 'source']);
    expect(entries[0]!.textContent).toContain('Stage');
    expect(expansion()!.querySelector('[role="switch"]')).toBeNull();
    expect(expansion()!.querySelectorAll('[data-test="event-filter-picker"]')).toHaveLength(3);
    expect(card().find('select').exists()).toBe(false);
  });

  it('keeps additional filter selections inside their own dropdown triggers as non-interactive pills', async () => {
    await mountCard({}, { city: ['almaty', 'tashkent'], stage: ['shortlisted'], kind: ['runway'] });
    expect(card().find('[data-test="event-filter-chips"]').exists()).toBe(false);
    await open(button().element as HTMLElement);

    const pills = [...expansion()!.querySelectorAll('[data-test="event-selected-pill"]')];
    expect(pills.map((pill) => [pill.closest('button')?.getAttribute('aria-label'), pill.textContent?.trim()])).toEqual(
      [
        ['Stage', 'Favorites'],
        ['City', 'Almaty'],
        ['City', 'Tashkent'],
      ],
    );
    expect(pills.every((pill) => !pill.querySelector('button, [role="button"]'))).toBe(true);
  });

  it('chooses and deselects cities in the picker, with a count on each option', async () => {
    const { selection } = await mountCard();
    await open(button().element as HTMLElement);
    const picker = (label: string) =>
      expansion()!.querySelector<HTMLElement>(`[data-test="event-filter-picker"][aria-label="${label}"]`)!;

    expect(picker('City').textContent).toContain('Any');
    await open(picker('City'));
    expect(rows().map((row) => row.textContent!.trim())).toEqual(['Tashkent3', 'Almaty1']);
    rowOf('Almaty').click();
    await flushPromises();
    rowOf('Tashkent').click();
    await flushPromises();

    expect(selection.value).toEqual({ city: ['almaty', 'tashkent'] });
    expect(
      [...picker('City').querySelectorAll('[data-test="event-selected-pill"]')].map((chip) => chip.textContent?.trim()),
    ).toEqual(['Almaty', 'Tashkent']);
    rowOf('Almaty').click();
    await flushPromises();
    expect(selection.value).toEqual({ city: ['tashkent'] });
  });

  it('searches the city options without changing selections outside the results', async () => {
    const { selection } = await mountCard({}, { city: ['tashkent'] });
    await open(button().element as HTMLElement);
    await open(expansion()!.querySelector<HTMLElement>('[aria-label="City"]')!);
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Search cities…"]')!;
    input.value = 'alma';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushPromises();

    expect(rows().map((row) => row.textContent!.trim())).toEqual(['Almaty1']);
    rowOf('Almaty').click();
    await flushPromises();
    expect(selection.value.city).toEqual(['tashkent', 'almaty']);
  });

  it('lists named source options and shows the selected sources as icon-only pills', async () => {
    const { selection } = await mountCard({
      facetDefinitions: [
        ...facets(),
        {
          key: 'source',
          label: 'Source',
          kind: EventsFacetKind.Multi,
          placement: EventsFacetPlacement.Popover,
          options: [
            { value: 'curated', label: 'Curated', count: 60 },
            {
              value: 'afisha',
              label: 'Afisha',
              count: 3,
              sourceChannels: [
                { value: '@website:afisha', platform: 'website', count: 2 },
                { value: '@instagram:afisha', platform: 'instagram', count: 1 },
              ],
            },
          ],
        },
      ],
    });
    await open(button().element as HTMLElement);
    const picker = card().get('[data-test="event-filter-picker"][aria-label="Source"]');
    expect(picker.text()).toBe('Any');
    await open(picker.element as HTMLElement);
    const group = document.querySelector<HTMLButtonElement>('[data-test="event-source-group"]')!;
    expect(group.getAttribute('aria-expanded')).toBe('false');
    expect(group.querySelector('img[data-test="event-publisher-icon"]')).not.toBeNull();
    await open(group);
    expect(group.getAttribute('aria-expanded')).toBe('true');
    const instagram = document.querySelector<HTMLButtonElement>('[data-value="@instagram:afisha"]')!;
    expect(instagram.textContent).toContain('Instagram');
    await open(instagram);

    expect(selection.value.source).toEqual(['@instagram:afisha']);
    expect(picker.attributes('aria-description')).toBe('Afisha · Instagram');
    const pill = picker.get('[data-test="event-selected-pill"]');
    expect(pill.text()).toBe('');
    expect(pill.find('img[data-test="event-publisher-icon"] + svg.lucide-instagram-icon').exists()).toBe(true);

    const curated = document.querySelector<HTMLButtonElement>('[data-value="curated"]')!;
    expect(curated.textContent).toContain('Curated');
    await open(curated);

    expect(selection.value.source).toEqual(['@instagram:afisha', 'curated']);
    expect(picker.attributes('aria-description')).toBe('Afisha · Instagram, Curated');
    expect(picker.findAll('[data-test="event-selected-pill"]').map((item) => item.text())).toEqual(['', '']);
    expect(picker.find('[data-test="event-selected-pill"] svg.lucide-badge-check-icon').exists()).toBe(true);
  });

  it('keeps all shared fields in the expansion when no options are available', async () => {
    await mountCard({ facetDefinitions: facets().filter((facet) => facet.placement === EventsFacetPlacement.Inline) });
    await open(button().element as HTMLElement);

    const pickers = [...expansion()!.querySelectorAll<HTMLButtonElement>('[data-test="event-filter-picker"]')];
    expect(pickers.map((picker) => picker.getAttribute('aria-label'))).toEqual(['Stage', 'City', 'Source']);
    expect(pickers.every((picker) => picker.disabled)).toBe(true);
  });
});

describe('the result count', () => {
  it('reads "n out of m" with both counts, the number alone without a total, and stays busy without a count', async () => {
    await mountCard({ matchCount: 3, totalCount: 12 });
    expect(matchText()).toBe('3 out of 12');
    expect(count().attributes('aria-busy')).toBeUndefined();
    wrapper!.unmount();

    await mountCard({ matchCount: 3 });
    expect(matchText()).toBe('3');
    wrapper!.unmount();

    await mountCard();
    expect(count().attributes('aria-busy')).toBe('true');
    expect(count().find('[data-filter-summary-placeholder]').exists()).toBe(true);
  });

  it('is a polite live region that stays mounted without a count, so a change is announced', async () => {
    await mountCard();

    expect(count().attributes('role')).toBe('status');
    expect(count().attributes('aria-live')).toBe('polite');
    expect(count().attributes('aria-atomic')).toBe('true');
  });

  it('formats a long count in the reader’s locale', async () => {
    await mountCard({ matchCount: 1234, totalCount: 5678 });

    expect(matchText()).toBe('1,234 out of 5,678');
  });
});

describe('the filters button', () => {
  it('counts the advanced filters in effect, leaving the inline region and kind pills out', async () => {
    await mountCard({}, { kind: ['runway'], city: ['almaty', 'tashkent'], stage: ['shortlisted'] });

    const button = card().get('[data-test="event-filters-button"]');
    expect(button.attributes('aria-label')).toBe('Additional filters (3)');
    expect(button.get('[data-filter-summary-badge]').text()).toBe('3');
  });

  it('counts a date range as one advanced filter and shows no badge with none in effect', async () => {
    await mountCard({ hasDateRange: true });
    expect(card().get('[data-test="event-filters-button"]').attributes('aria-label')).toBe('Additional filters (1)');
    wrapper!.unmount();

    await mountCard();
    expect(card().find('[data-filter-summary-badge]').exists()).toBe(false);
  });
});

describe('the search', () => {
  it('is a search input named and hinted by the kit’s words, and reports the text typed', async () => {
    const { search } = await mountCard();

    const input = card().get('input[aria-label="Search events"]');
    expect(input.attributes('placeholder')).toBe(eventsFilterLabels('en').searchPlaceholder);
    await input.setValue('silk');
    expect(search.value).toBe('silk');
  });
});

describe('Clear all', () => {
  it('shows with a choice or a search, empties the choices and the search, and reports it once', async () => {
    const { selection, search, events } = await mountCard(
      {},
      { kind: ['runway'], scope: 'national', city: ['almaty'] },
    );
    await card().get('input[aria-label="Search events"]').setValue('silk');
    await flushPromises();

    expect(clearButton().attributes('aria-label')).toBe('Clear all');
    await clearButton().trigger('click');
    await flushPromises();

    expect(selection.value).toEqual({});
    expect(search.value).toBe('');
    expect(events.clear).toBe(1);
    expect(clearButton().attributes('disabled')).toBeDefined();
  });

  it('is enabled for a search alone', async () => {
    await mountCard();
    await card().get('input[aria-label="Search events"]').setValue('silk');
    await flushPromises();

    expect(clearButton().attributes('disabled')).toBeUndefined();
  });
});

describe('the notice for a link’s filters', () => {
  it('is shown first in the card, in English, only when asked for, with Save and Not now reporting the answer', async () => {
    const { events } = await mountCard({ offer: true });

    const notice = card().get('[data-test="saved-filters-offer"]');
    expect(card().element.firstElementChild).toBe(notice.element);
    expect(notice.text()).toContain('These filters came from a link. Save them as your filters?');
    expect(card().get('[data-test="saved-filters-offer-save"]').text()).toBe('Save');
    expect(card().get('[data-test="saved-filters-offer-decline"]').text()).toBe('Not now');

    await card().get('[data-test="saved-filters-offer-save"]').trigger('click');
    await card().get('[data-test="saved-filters-offer-decline"]').trigger('click');
    expect(events.accept).toBe(1);
    expect(events.decline).toBe(1);
  });

  it('is not shown without the offer', async () => {
    await mountCard();

    expect(card().find('[data-test="saved-filters-offer"]').exists()).toBe(false);
  });
});
