import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceClass } from '@wow-two-beta/fe/foundation/device';
import { EventCalendarViewer, type EventCalendarViewerEvent } from '@wow-two-beta/fe/presentation/display';
import { Tooltip } from '@wow-two-beta/fe/presentation/overlays';
import type { EventsChoiceFacet, EventsFacet } from '@wow-two-beta/fe-events/kit';

import { calendarEventCap } from '@/application/events/UseEventsCalendar';
import { forgetSavedFiltersWarning, savedFiltersDelay } from '@/application/events/UseSavedFilters';
import { useUiLocale } from '@/application/shared/UseUiLocale';
import { eventPillIcons } from '@/domain/events/EventPillIcons';
import type { EventPillChoiceFacet, EventPillOption } from '@/domain/events/EventPillOption';
import { calendarToneColors } from '@/domain/events/EventsCalendar';
import EventFilterCard from '@/presentation/events/EventFilterCard.vue';
import EventRegionPills from '@/presentation/events/filters/EventRegionPills.vue';
import CalendarPage from '@/presentation/events/pages/CalendarPage.vue';
import { provideDeviceClass } from './helpers/DeviceClassProvider';
import { stubViewport } from './helpers/EventsApp';
import { eventsRouter } from './helpers/EventsRouter';

const ORG = '11111111-1111-4111-8111-111111111111';
const MIRROR = `/api/organizations/${ORG}/events-api/api/events/v1`;
const CATALOG = `${MIRROR}/catalogs/ocharo-fashion`;
/** The route of the person's saved filters, on the app's own backend. */
const SAVED = `/api/organizations/${ORG}/me/events-filters`;
const at = '2026-10-01T00:00:00Z';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** What an event can say beyond its title, day, stage and country: its kind (a trade fair by default), city, organizer and the sources that reported it. */
interface Extra {
  kind?: string;
  city?: string;
  organizer?: string;
  sources?: string[];
}
const item = (
  n: number,
  title: string,
  starts: object,
  stage: string | null = null,
  ends?: object,
  country?: string,
  extra: Extra = {},
) => ({
  event: {
    id: id(n),
    catalog: 'ocharo-fashion',
    facts: {
      title: { en: title },
      kind: extra.kind ?? 'trade-fair',
      starts,
      ...(ends ? { ends } : {}),
      ...(country || extra.city
        ? { place: { ...(country ? { country } : {}), ...(extra.city ? { city: extra.city } : {}) } }
        : {}),
      ...(extra.organizer ? { organizer: { name: extra.organizer } } : {}),
    },
    ...(extra.sources
      ? {
          sources: extra.sources.map((name, index) => ({
            kind: 'scfd',
            id: `s${n}-${index}`,
            name,
            firstSeenAtUtc: at,
            lastSeenAtUtc: at,
          })),
        }
      : {}),
    review: 'published',
    revision: 1,
    createdAtUtc: at,
    updatedAtUtc: at,
  },
  tracking: stage
    ? { id: `t${n}`, eventId: id(n), stage, priority: 'normal', revision: 1, createdAtUtc: at, updatedAtUtc: at }
    : null,
});
const dayOf = (value: string) => ({ value, precision: 'day', certainty: 'confirmed' });

let wrapper: VueWrapper | undefined;
let router: Awaited<ReturnType<typeof eventsRouter>>;
/** The tracking list reads the calendar made, in order. */
let reads: URL[] = [];
/** What each read answers, by its position; the last answer repeats. */
let answers: Array<() => Promise<Response> | Response> = [];
/** The saved set the stubbed route holds: the five keys' choices; none unless a test sets it. */
let savedSet: { filters: Record<string, string[]>; updatedAtUtc: string } | null = null;
/** The calls the page made on the saved filters, in order, each with its body. */
let savedCalls: Array<{ method: string; body: unknown }> = [];

const ok = (data: unknown) => Response.json({ data });
const page = (items: unknown[], nextCursor: string | null = null) => ok({ items, nextCursor });

beforeEach(async () => {
  stubViewport(820);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 8, 10, 0));
  useUiLocale().setUiLocale('en');
  reads = [];
  answers = [() => page([])];
  savedSet = null;
  savedCalls = [];
  window.sessionStorage.clear();
  forgetSavedFiltersWarning();
  router = await eventsRouter(`/organizations/${ORG}/calendar`);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = new URL(request ? request.url : String(input), 'https://localhost');
      if (url.pathname === SAVED) {
        const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
        const text = request ? await request.clone().text() : typeof init?.body === 'string' ? init.body : '';
        const body: unknown = text ? JSON.parse(text) : undefined;
        savedCalls.push({ method, body });
        if (method === 'PUT') savedSet = { ...(body as { filters: Record<string, string[]> }), updatedAtUtc: at };
        if (method === 'DELETE') {
          savedSet = null;
          return new Response(null, { status: 204 });
        }
        return ok(savedSet);
      }
      if (url.pathname !== `${CATALOG}/tracking`) return Response.json({ title: 'Not found' }, { status: 404 });
      reads.push(url);
      return (answers[Math.min(reads.length - 1, answers.length - 1)] ?? answers[0]!)();
    }),
  );
});
afterEach(async () => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = '';
  // Closing the page sends a save still waiting; let that reach the stub before it is removed.
  await flushPromises();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function render(canRead = true) {
  wrapper = mount(CalendarPage, {
    props: { organizationId: ORG, canRead },
    // The page below the root's device class: the desktop strip, with the inline filter popover.
    global: { plugins: [router], provide: provideDeviceClass(DeviceClass.Desktop) },
    attachTo: document.body,
  });
  await flushPromises();
}
const blocks = (title: string) =>
  wrapper!.findAll('button').filter((button) => button.text().replace('• ', '') === title);
const control = (label: string) => wrapper!.findAll('button').find((button) => button.text() === label)!;

describe('calendar place', () => {
  it('titles the page "Calendar" and offers the SDK calendar on the current month', async () => {
    await render();

    expect(wrapper!.findAll('h1')).toHaveLength(1);
    expect(wrapper!.get('h1').text()).toBe('Calendar');
    expect(wrapper!.get('[data-test="calendar"] h3').text()).toBe('October 2026');
    // Every view the viewer has is offered, the default switcher's.
    expect(
      wrapper!.get('[data-test="calendar"] [role="group"][aria-label="View"]').findAll('button').length,
    ).toBeGreaterThanOrEqual(4);
    expect(control('month').attributes('aria-pressed')).toBe('true');
  });

  it('reads the visible month through the feed’s calls: no undated events, closed stages left out, paged by 100', async () => {
    await render();

    expect(reads).toHaveLength(1);
    const query = reads[0]!.searchParams;
    // October 2026 with a week before and two after: the month grid draws 42 days from the 1st's week.
    expect(query.get('from')).toBe('2026-09-24');
    expect(query.get('to')).toBe('2026-11-14');
    expect(query.get('includeUndated')).toBe('false');
    expect(query.getAll('excludeStages')).toEqual(['skipped', 'rejected']);
    expect(query.get('limit')).toBe('100');
    expect(query.has('cursor')).toBe(false);
  });

  it('draws an event with a known day on every day it spans, and leaves out one known only to its month', async () => {
    answers = [
      () =>
        page([
          item(1, 'Tashkent Fashion Week', dayOf('2026-10-12'), 'shortlisted', dayOf('2026-10-14')),
          item(2, 'Silk Road Trade Fair', { value: '2026-10', precision: 'month', certainty: 'confirmed' }),
        ]),
    ];
    await render();

    // One bar spans the three days within its week (SDK 0.0.54 draws a multi-day event as a bar); the month-only event has no day and is not drawn.
    const bar = blocks('Tashkent Fashion Week');
    expect(bar).toHaveLength(1);
    expect(bar[0]!.attributes('data-bar-span')).toBe('3');
    expect(blocks('Silk Road Trade Fair')).toHaveLength(0);
  });

  it('colours a block by Ocharo’s stage with theme variables', async () => {
    answers = [
      () =>
        page([
          item(1, 'Pursued', dayOf('2026-10-12'), 'applying'),
          item(2, 'Confirmed', dayOf('2026-10-13'), 'confirmed'),
          item(3, 'Untracked', dayOf('2026-10-14')),
        ]),
    ];
    await render();

    // The colour reaches the viewer as the block's own; a DOM style would drop the `color-mix` of a tone in happy-dom.
    const colours = Object.fromEntries(
      (wrapper!.getComponent(EventCalendarViewer).props('events') as readonly EventCalendarViewerEvent[]).map(
        (block) => [block.title, block.color],
      ),
    );
    expect(colours).toEqual({
      Pursued: calendarToneColors.pursuing,
      Confirmed: calendarToneColors.participating,
      Untracked: calendarToneColors.neutral,
    });
  });

  it('pages through the cursor until the window is complete', async () => {
    answers = [
      () => page([item(1, 'First page', dayOf('2026-10-12'))], 'cursor-1'),
      () => page([item(2, 'Second page', dayOf('2026-10-13'))]),
    ];
    await render();

    expect(reads).toHaveLength(2);
    expect(reads[1]!.searchParams.get('cursor')).toBe('cursor-1');
    expect(reads[1]!.searchParams.get('from')).toBe(reads[0]!.searchParams.get('from'));
    expect(blocks('First page')).toHaveLength(1);
    expect(blocks('Second page')).toHaveLength(1);
  });

  it('stops paging at the cap of 1000 events for a window', async () => {
    let next = 0;
    answers = [
      () => {
        const items = Array.from({ length: 100 }, () => item(++next, `Event ${next}`, dayOf('2026-10-12')));
        return page(items, `cursor-${next}`);
      },
    ];
    await render();

    expect(calendarEventCap).toBe(1000);
    expect(reads).toHaveLength(10);
    expect(next).toBe(1000);
  });

  it('reads again for the next month, and not for a view change inside the days already read', async () => {
    await render();
    expect(reads).toHaveLength(1);

    await control('week').trigger('click');
    await control('day').trigger('click');
    await flushPromises();
    expect(reads).toHaveLength(1);

    await control('month').trigger('click');
    await wrapper!.get('button[aria-label="Next"]').trigger('click');
    await flushPromises();

    expect(wrapper!.get('[data-test="calendar"] h3').text()).toBe('November 2026');
    expect(reads).toHaveLength(2);
    expect(reads[1]!.searchParams.get('from')).toBe('2026-10-25');
    expect(reads[1]!.searchParams.get('to')).toBe('2026-12-14');
  });

  it('keeps the events on screen while the next window loads', async () => {
    let release: (response: Response) => void = () => {};
    answers = [
      () => page([item(1, 'Tashkent Fashion Week', dayOf('2026-10-12'))]),
      () => new Promise<Response>((resolve) => (release = resolve)),
    ];
    await render();
    expect(blocks('Tashkent Fashion Week')).toHaveLength(1);

    await wrapper!.get('button[aria-label="Previous"]').trigger('click');
    await flushPromises();
    expect(wrapper!.get('[data-test="calendar"]').attributes('aria-busy')).toBe('true');

    release(page([]));
    await flushPromises();
    expect(wrapper!.get('[data-test="calendar"]').attributes('aria-busy')).toBeUndefined();
  });

  it('opens an event on click at its address in the feed', async () => {
    answers = [() => page([item(1, 'Tashkent Fashion Week', dayOf('2026-10-12'))])];
    await render();

    await blocks('Tashkent Fashion Week')[0]!.trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/events/${id(1)}`);
  });

  it('shows a loading state until the first read answers', async () => {
    let release: (response: Response) => void = () => {};
    answers = [() => new Promise<Response>((resolve) => (release = resolve))];
    await render();

    expect(wrapper!.get('[data-test="calendar-loading"]').attributes('aria-busy')).toBe('true');
    expect(wrapper!.get('[data-test="calendar-loading"] [role="status"]').text()).toBe('Loading…');
    expect(wrapper!.find('[data-test="calendar"]').exists()).toBe(false);

    release(page([]));
    await flushPromises();
    expect(wrapper!.find('[data-test="calendar-loading"]').exists()).toBe(false);
    expect(wrapper!.find('[data-test="calendar"]').exists()).toBe(true);
  });

  it('says why a read failed and reads again on retry', async () => {
    answers = [
      () => Response.json({ title: 'Down' }, { status: 500 }),
      () => page([item(1, 'Tashkent Fashion Week', dayOf('2026-10-12'))]),
    ];
    await render();

    const alert = wrapper!.get('[role="alert"]');
    expect(alert.text()).not.toBe('');
    expect(blocks('Tashkent Fashion Week')).toHaveLength(0);

    await alert.get('button').trigger('click');
    await flushPromises();

    expect(reads).toHaveLength(2);
    expect(wrapper!.find('[role="alert"]').exists()).toBe(false);
    expect(blocks('Tashkent Fashion Week')).toHaveLength(1);
  });

  it('titles a block in English, whatever other languages the event carries', async () => {
    answers = [
      () =>
        page([
          {
            ...item(1, 'x', dayOf('2026-10-12')),
            event: {
              ...item(1, 'x', dayOf('2026-10-12')).event,
              facts: {
                title: { en: 'Fashion Week', 'ru-Cyrl': 'Неделя моды' },
                kind: 'runway',
                starts: dayOf('2026-10-12'),
              },
            },
          },
        ]),
    ];
    await render();
    expect(blocks('Fashion Week')).toHaveLength(1);
    expect(blocks('Неделя моды')).toHaveLength(0);
  });
});

describe('calendar filter card', () => {
  /**
   * Six events the window draws and one it does not (a month with no day):
   *   1  UZ  runway       Tashkent  shortlisted  Afisha      organizer Ocharo Studio
   *   2  UZ  market       Bukhara   candidate    Afisha and Timepad
   *   3  KZ  runway       Almaty    applying     Timepad
   *   4  RU  trade fair   Moscow    candidate    no source named
   *   5  FR  trade fair   Paris     candidate    no source named
   *   6  no country, trade fair, no city
   */
  const scoped = () =>
    page([
      item(1, 'Tashkent Fashion Week', dayOf('2026-10-12'), 'shortlisted', undefined, 'UZ', {
        kind: 'runway',
        city: 'Tashkent',
        organizer: 'Ocharo Studio',
        sources: ['Afisha'],
      }),
      item(2, 'Bukhara Craft Fair', dayOf('2026-10-13'), null, undefined, 'UZ', {
        kind: 'market',
        city: 'Bukhara',
        sources: ['Afisha', 'Timepad'],
      }),
      item(3, 'Almaty Fashion Days', dayOf('2026-10-14'), 'applying', undefined, 'KZ', {
        kind: 'runway',
        city: 'Almaty',
        sources: ['Timepad'],
      }),
      item(4, 'Moscow Textile Show', dayOf('2026-10-15'), null, undefined, 'RU', { city: 'Moscow' }),
      item(5, 'Paris Showroom', dayOf('2026-10-16'), null, undefined, 'FR', { city: 'Paris' }),
      item(6, 'Pop-up With No Country', dayOf('2026-10-17')),
      item(
        7,
        'Month Only In Uzbekistan',
        { value: '2026-10', precision: 'month', certainty: 'confirmed' },
        null,
        undefined,
        'UZ',
      ),
    ]);
  const card = () => wrapper!.get('[data-test="event-filters"]');
  const group = (label: string) => card().get(`[role="group"][aria-label="${label}"]`);
  const pills = (label: string) => group(label).findAll('button');
  const pill = (label: string, text: string) =>
    pills(label).find((button) => button.attributes('aria-label')?.startsWith(text))!;
  const labelled = (label: string) => pills(label).map((button) => button.attributes('aria-label'));
  const matchPill = () => card().get('[data-filter-summary-count] > span > span').text();
  /** The kind dropdown (the SDK `ChipSelect`): its field, its panel's rows and the kinds chosen, by label. */
  const kindField = () => card().get('[data-test="event-kind-select"]');
  const kindRows = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  const kindRow = (label: string) => kindRows().find((row) => row.querySelector('.truncate')?.textContent === label)!;
  /** Each row of the panel as its label then its count: `Market1`. */
  const kindsLabelled = () => kindRows().map((row) => row.textContent!.trim());
  const chosenKinds = () =>
    kindField()
      .findAll('[data-chip-select-chips] > [data-chip-select-chip]')
      .map((chip) => chip.attributes('aria-label'));
  async function openKinds() {
    if (document.querySelector('[role="listbox"]')) return;
    kindField().element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    await flushPromises();
  }
  /** Picks or unpicks a kind in the panel, which stays open for the next one. */
  async function toggleKind(label: string) {
    await openKinds();
    kindRow(label).click();
    await flushPromises();
  }
  const search = () => card().get('input[aria-label="Search events"]');
  const drawn = () =>
    (wrapper!.getComponent(EventCalendarViewer).props('events') as readonly EventCalendarViewerEvent[])
      .map((block) => block.title)
      .sort();
  const everything = [
    'Almaty Fashion Days',
    'Bukhara Craft Fair',
    'Moscow Textile Show',
    'Paris Showroom',
    'Pop-up With No Country',
    'Tashkent Fashion Week',
  ];
  const query = () => router.currentRoute.value.query;

  it('is one card under the heading and above the viewer, never inside the viewer’s toolbar', async () => {
    answers = [scoped];
    await render();

    expect(wrapper!.findAll('[data-test="event-filters"]')).toHaveLength(1);
    const section = wrapper!.get('section').element;
    expect(section.children[0]!.tagName).toBe('H1');
    expect(section.children[1]).toBe(card().element);
    const calendar = wrapper!.get('[data-test="calendar"]');
    expect(card().element.compareDocumentPosition(calendar.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(calendar.element.contains(card().element)).toBe(false);
    expect(calendar.find('[data-test="calendar-scopes"]').exists()).toBe(false);
    expect(wrapper!.find('[data-test="calendar-scopes"]').exists()).toBe(false);
  });

  it('is a Card with radius 2xl and a padding that is smaller on a phone', async () => {
    answers = [scoped];
    await render();

    const classes = card().classes();
    expect(classes).toContain('rounded-2xl');
    expect(classes).toContain('p-3');
    expect(classes).toContain('sm:p-5');
  });

  it('leaves the viewer its own toolbar: today, previous, next, the title and the view switcher', async () => {
    answers = [scoped];
    await render();

    const calendar = wrapper!.get('[data-test="calendar"]');
    expect(calendar.get('h3').text()).toBe('October 2026');
    expect(calendar.find('button[aria-label="Previous"]').exists()).toBe(true);
    expect(calendar.find('button[aria-label="Next"]').exists()).toBe(true);
    expect(calendar.get('[role="group"][aria-label="View"]').findAll('button').length).toBeGreaterThanOrEqual(4);
    expect(calendar.findAll('button').some((button) => button.text() === 'Today')).toBe(true);
  });

  it('offers Region as pills and Kind as a dropdown with the count of events each would match, and the rest behind Filters', async () => {
    answers = [scoped];
    await render();

    expect(labelled('Region')).toEqual(['National, 2 events', 'Central Asia, 1 event', 'International, 2 events']);
    // The kinds are one dropdown, not pills, in the fixed order whatever their counts (the catalog lists runway first).
    expect(card().find('[role="group"][aria-label="Kind"]').exists()).toBe(false);
    expect(card().find('select').exists()).toBe(false);
    await openKinds();
    expect(kindsLabelled()).toEqual([
      'Trade fair3',
      'Runway show2',
      'Exhibition0',
      'Market1',
      'Festival0',
      'Competition0',
      'Conference0',
      'Other0',
    ]);
    expect(pills('Region').map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'false', 'false']);
    expect(
      card()
        .findAll('button')
        .some((button) => button.attributes('aria-label') === 'Additional filters'),
    ).toBe(true);
    expect(card().find('[role="group"][aria-label="Stage"]').exists()).toBe(false);
  });

  it('reads "n of m" for the loaded window, with the search in the kit’s words', async () => {
    answers = [scoped];
    await render();

    expect(matchPill()).toBe('6 out of 6');
    expect(search().attributes('placeholder')).toBe('Title, organizer or city');
  });

  it('places a harvested event on its capture day and carries the date group in the address', async () => {
    const event = item(1, 'Harvested before its occurrence', dayOf('2026-11-26'));
    const captured = {
      ...event,
      event: {
        ...event.event,
        sources: [
          {
            kind: 'scfd',
            id: 'harvested-event',
            name: 'Afisha',
            harvestedAtUtc: '2026-10-13T12:00:00Z',
            firstSeenAtUtc: '2026-10-13T12:00:00Z',
            lastSeenAtUtc: '2026-10-13T12:00:00Z',
          },
        ],
      },
    };
    answers = [() => page([]), () => page([captured])];
    await render();
    await pill('Sort events', 'Harvested').trigger('click');
    await flushPromises();
    expect(reads.at(-1)?.searchParams.get('sort')).toBe('harvested');
    expect(query().sort).toBe('harvested');
    const blocks = wrapper!.getComponent(EventCalendarViewer).props('events') as readonly EventCalendarViewerEvent[];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.start.toPlainDate().toString()).toBe('2026-10-13');
  });

  it('limits the publication calendar to both selected days of the range', async () => {
    const published = (n: number, day: number) => {
      const tracked = item(n, `Published on day ${day}`, dayOf('2026-11-26'));
      return {
        ...tracked,
        event: { ...tracked.event, publishedAtUtc: new Date(2026, 9, day, 12).toISOString() },
      };
    };
    await router.replace({ query: { from: '2026-10-12', to: '2026-10-13', sort: 'added' } });
    answers = [() => page([published(1, 14), published(2, 13), published(3, 12), published(4, 11)], 'older')];
    await render();

    expect(reads).toHaveLength(1);
    const params = reads[0]!.searchParams;
    expect(params.get('sort')).toBe('added');
    expect(Date.parse(params.get('publishedSince')!)).toBe(new Date(2026, 9, 12).getTime());
    const blocks = wrapper!.getComponent(EventCalendarViewer).props('events') as readonly EventCalendarViewerEvent[];
    expect(blocks.map((block) => block.start.toPlainDate().toString())).toEqual(['2026-10-13', '2026-10-12']);
  });

  it('copies a Calendar link with its current filters', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    try {
      await router.replace({ query: { kinds: ['runway', 'market'], regions: 'national', q: 'silk', sort: 'added' } });
      await render();
      await card().get('[data-test="share-event-filters"]').trigger('click');
      await flushPromises();

      expect(writeText).toHaveBeenCalledOnce();
      const link = new URL(writeText.mock.calls[0]![0]);
      expect(link.pathname).toBe(`/organizations/${ORG}/calendar`);
      expect(link.searchParams.get('sharedFilters')).toBe('1');
      expect(link.searchParams.getAll('kinds')).toEqual(['runway', 'market']);
      expect(link.searchParams.get('regions')).toBe('national');
      expect(link.searchParams.get('q')).toBe('silk');
      expect(link.searchParams.get('sort')).toBe('added');
    } finally {
      writeText.mockRestore();
    }
  });

  it('shows every event, those with no country included, while nothing is chosen', async () => {
    answers = [scoped];
    await render();

    expect(drawn()).toEqual(everything);
    expect(query().kinds).toBeUndefined();
    expect(query().regions).toBeUndefined();
  });

  it('narrows the drawn events to a chosen kind and writes kinds to the address, reading nothing again', async () => {
    answers = [scoped];
    await render();

    await toggleKind('Market');

    expect(drawn()).toEqual(['Bukhara Craft Fair']);
    expect(query().kinds).toEqual(['market']);
    expect(chosenKinds()).toEqual(['Market']);
    expect(matchPill()).toBe('1 out of 6');
    expect(reads).toHaveLength(1);

    await toggleKind('Runway show');

    expect(drawn()).toEqual(['Almaty Fashion Days', 'Bukhara Craft Fair', 'Tashkent Fashion Week']);
    // Several kinds are a repeated key, as the feed writes them.
    expect(query().kinds).toEqual(['market', 'runway']);
    expect(matchPill()).toBe('3 out of 6');
  });

  it('shows only the events of a chosen region, keeps the region counts, and counts the kinds within it', async () => {
    answers = [scoped];
    await render();

    await pill('Region', 'National').trigger('click');
    await flushPromises();

    expect(drawn()).toEqual(['Bukhara Craft Fair', 'Tashkent Fashion Week']);
    expect(pill('Region', 'National').attributes('aria-pressed')).toBe('true');
    expect(query().regions).toBe('national');
    // A facet counts with the others’ choices applied, not its own: the regions stay, the kinds follow the region.
    expect(labelled('Region')).toEqual(['National, 2 events', 'Central Asia, 1 event', 'International, 2 events']);
    await openKinds();
    expect(kindsLabelled().slice(0, 3)).toEqual(['Trade fair0', 'Runway show1', 'Exhibition0']);
    expect(reads).toHaveLength(1);
  });

  it('draws events from the union of independently selected regions', async () => {
    answers = [scoped];
    await render();

    await pill('Region', 'National').trigger('click');
    await pill('Region', 'Central Asia').trigger('click');
    await flushPromises();
    expect(drawn()).toEqual(['Almaty Fashion Days', 'Bukhara Craft Fair', 'Tashkent Fashion Week']);
    expect(pills('Region').map((button) => button.attributes('aria-pressed'))).toEqual(['true', 'true', 'false']);
    expect(query().regions).toEqual(['national', 'central-asia']);

    await pill('Region', 'International').trigger('click');
    await flushPromises();
    expect(drawn()).toEqual(everything);
  });

  it('shows every region when the last selection is cleared', async () => {
    answers = [scoped];
    await render();

    await pill('Region', 'National').trigger('click');
    await flushPromises();
    expect(query().regions).toBe('national');

    await pill('Region', 'National').trigger('click');
    await flushPromises();
    expect(drawn()).toEqual(everything);
    expect(query().regions).toBeUndefined();
  });

  it('shows all events again once the chosen pills are cleared, and leaves the key out of the address', async () => {
    answers = [scoped];
    await render();

    await pill('Region', 'International').trigger('click');
    await flushPromises();
    expect(drawn()).toEqual(['Moscow Textile Show', 'Paris Showroom']);

    await pill('Region', 'International').trigger('click');
    await flushPromises();
    expect(drawn()).toEqual(everything);
    expect(query().regions).toBeUndefined();
  });

  it('keeps the choices in the address under the feed’s keys, and the other query keys, the feed’s own included', async () => {
    answers = [scoped];
    router = await eventsRouter(`/organizations/${ORG}/calendar?tab=x&when=past&sort=added`);
    await render();

    await pill('Region', 'Central Asia').trigger('click');
    await toggleKind('Runway show');
    await search().setValue('fashion');
    await flushPromises();

    expect(query().regions).toBe('central-asia');
    expect(query().kinds).toEqual(['runway']);
    expect(query().q).toBe('fashion');
    expect(query().tab).toBe('x');
    // The calendar preserves the feed's date preset and uses the shared sort.
    expect(query().when).toBe('past');
    expect(query().sort).toBe('added');
    expect(Object.keys(query()).sort()).toEqual(['kinds', 'q', 'regions', 'sort', 'tab', 'when']);
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/calendar`);
  });

  it('opens on the choices the address names, the region as the kit reads it, and ignores a region that is none', async () => {
    answers = [scoped];
    router = await eventsRouter(`/organizations/${ORG}/calendar?regions=international&kinds=trade-fair`);
    await render();

    expect(pills('Region').map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'false', 'true']);
    expect(chosenKinds()).toEqual(['Trade fair']);
    expect(drawn()).toEqual(['Moscow Textile Show', 'Paris Showroom']);
  });

  it('follows the address when it changes, as the back button does', async () => {
    answers = [scoped];
    await render();
    expect(drawn()).toEqual(everything);

    await router.replace({ query: { regions: 'central-asia', q: 'almaty' } });
    await flushPromises();
    expect(pills('Region').map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect((search().element as HTMLInputElement).value).toBe('almaty');
    expect(drawn()).toEqual(['Almaty Fashion Days']);

    await router.replace({ query: {} });
    await flushPromises();
    expect((search().element as HTMLInputElement).value).toBe('');
    expect(drawn()).toEqual(everything);
  });

  it('shows every event for an address whose region is none of Ocharo’s', async () => {
    answers = [scoped];
    router = await eventsRouter(`/organizations/${ORG}/calendar?regions=regional`);
    await render();

    expect(pills('Region').map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'false', 'false']);
    expect(drawn()).toEqual(everything);
  });

  it('searches the titles, the cities and the organizers, whatever the case, and writes the text to the address', async () => {
    answers = [scoped];
    await render();

    await search().setValue('FASHION');
    await flushPromises();
    expect(drawn()).toEqual(['Almaty Fashion Days', 'Tashkent Fashion Week']);
    expect(matchPill()).toBe('2 out of 6');
    expect(query().q).toBe('FASHION');

    await search().setValue('moscow');
    await flushPromises();
    expect(drawn()).toEqual(['Moscow Textile Show']);

    await search().setValue('ocharo studio');
    await flushPromises();
    expect(drawn()).toEqual(['Tashkent Fashion Week']);

    await search().setValue('');
    await flushPromises();
    expect(drawn()).toEqual(everything);
    expect(query().q).toBeUndefined();
  });

  it('counts the pills with the search applied', async () => {
    answers = [scoped];
    await render();

    await search().setValue('fashion');
    await flushPromises();

    expect(labelled('Region')).toEqual(['National, 1 event', 'Central Asia, 1 event', 'International, 0 events']);
  });

  it('shows the choices inside their pickers, and deselecting them widens the calendar', async () => {
    answers = [scoped];
    router = await eventsRouter(`/organizations/${ORG}/calendar?cities=bukhara&cities=paris&sources=afisha`);
    await render();

    expect(drawn()).toEqual(['Bukhara Craft Fair']);
    expect(card().find('[data-test="event-filter-chips"]').exists()).toBe(false);
    const city = card().get('button[aria-label="City"]');
    const source = card().get('button[aria-label="Source"]');
    expect(city.findAll('[data-test="event-selected-pill"]').map((pill) => pill.text())).toEqual(['Bukhara', 'Paris']);
    const sourcePill = source.get('[data-test="event-selected-pill"]');
    expect(sourcePill.find('img[data-test="event-publisher-icon"]').exists()).toBe(true);
    expect(sourcePill.text()).toBe('');
    expect(source.attributes('aria-description')).toBe('Afisha');

    await card().get('[data-test="event-filters-button"]').trigger('click');
    await city.trigger('click', { detail: 1 });
    await flushPromises();
    kindRow('Bukhara').click();
    await flushPromises();
    expect(query().cities).toEqual(['paris']);
    expect(drawn()).toEqual([]);

    await city.trigger('click', { detail: 1 });
    await source.trigger('click', { detail: 1 });
    await flushPromises();
    document.querySelector<HTMLButtonElement>('[data-test="event-source-option"][data-value="afisha"]')!.click();
    await flushPromises();
    expect(query().sources).toBeUndefined();
    expect(drawn()).toEqual(['Paris Showroom']);
  });

  it('narrows by a stage, a city or a source from the address', async () => {
    answers = [scoped];
    router = await eventsRouter(`/organizations/${ORG}/calendar?stages=applying`);
    await render();
    expect(drawn()).toEqual(['Almaty Fashion Days']);

    await router.replace({ query: { cities: 'tashkent' } });
    await flushPromises();
    expect(drawn()).toEqual(['Tashkent Fashion Week']);

    await router.replace({ query: { sources: 'timepad' } });
    await flushPromises();
    expect(drawn()).toEqual(['Almaty Fashion Days', 'Bukhara Craft Fair']);

    await router.replace({ query: { sources: 'curated' } });
    await flushPromises();
    expect(drawn()).toEqual(['Moscow Textile Show', 'Paris Showroom', 'Pop-up With No Country']);
  });

  it('clears the choices and the search together with Clear all', async () => {
    answers = [scoped];
    router = await eventsRouter(`/organizations/${ORG}/calendar?regions=national&kinds=market&q=bukhara`);
    await render();
    expect(drawn()).toEqual(['Bukhara Craft Fair']);

    const clear = card()
      .findAll('button')
      .find((button) => button.attributes('aria-label') === 'Clear all')!;
    await clear.trigger('click');
    await flushPromises();

    expect(drawn()).toEqual(everything);
    expect(query().regions).toBeUndefined();
    expect(query().kinds).toBeUndefined();
    expect(query().q).toBeUndefined();
    expect(matchPill()).toBe('6 out of 6');
  });

  it('counts only what the loaded window holds: an empty window reads 0 of 0, once it has answered', async () => {
    await render();

    expect(labelled('Region')).toEqual(['National, 0 events', 'Central Asia, 0 events', 'International, 0 events']);
    expect(matchPill()).toBe('0 out of 0');
  });

  it('shows the card with no counts and no match pill during the bare loading skeleton, counted once the calendar mounts', async () => {
    let release: (response: Response) => void = () => {};
    answers = [() => new Promise<Response>((resolve) => (release = resolve))];
    await render();

    expect(wrapper!.find('[data-test="calendar"]').exists()).toBe(false);
    expect(labelled('Region')).toEqual(['National', 'Central Asia', 'International']);
    expect(card().get('[data-filter-summary-count]').attributes('aria-busy')).toBe('true');

    release(scoped());
    await flushPromises();
    expect(labelled('Region')).toEqual(['National, 2 events', 'Central Asia, 1 event', 'International, 2 events']);
    expect(matchPill()).toBe('6 out of 6');
  });

  it('reads the address the feed writes and narrows its events: the same keys, with the feed’s date preset and legacy deadline sort ignored', async () => {
    answers = [scoped];
    router = await eventsRouter(
      `/organizations/${ORG}/calendar?regions=national&kinds=runway&kinds=market&stages=shortlisted&cities=tashkent&sources=afisha&q=fashion&when=past&sort=deadline`,
    );
    await render();

    // The feed’s `kinds=runway&kinds=market` and the rest are one set of choices here: only Tashkent Fashion Week is left.
    expect(drawn()).toEqual(['Tashkent Fashion Week']);
    expect(pill('Region', 'National').attributes('aria-pressed')).toBe('true');
    // Runway and Market, in the dropdown's fixed order (Trade fair, Runway, Exhibition, Market, …).
    expect(chosenKinds()).toEqual(['Runway show', 'Market']);
    await openKinds();
    expect(kindRows().map((row) => row.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
      'true',
      'false',
      'false',
      'false',
      'false',
    ]);
    expect((search().element as HTMLInputElement).value).toBe('fashion');
    for (const [field, chosen] of [
      ['Stage', 'Favorites'],
      ['City', 'Tashkent'],
    ]) {
      expect(card().get(`[aria-label="${field}"] [data-test="event-selected-pill"]`).text()).toBe(chosen);
    }
    expect(card().get('button[aria-label="Source"]').attributes('aria-description')).toBe('Afisha');
    expect(matchPill()).toBe('1 out of 6');
    // It reads the window it shows, whatever the address says of dates or order.
    expect(reads).toHaveLength(1);
    expect(reads[0]!.searchParams.has('sort')).toBe(false);
  });

  it('counts the window it has read, client-side, and never asks the server for facet counts', async () => {
    answers = [scoped];
    await render();

    expect(labelled('Region')).toEqual(['National, 2 events', 'Central Asia, 1 event', 'International, 2 events']);
    expect(reads.every((read) => read.pathname === `${CATALOG}/tracking`)).toBe(true);
  });

  /** A facet as the kit's card receives it, before the card orders and decorates it. */
  const barFacet = (key: string) =>
    (wrapper!.getComponent(EventFilterCard).props('facetDefinitions') as readonly EventsFacet[]).find(
      (facet) => facet.key === key,
    ) as EventsChoiceFacet;
  /** The region pills' options as they are shown (fixed order, icons, hints), and the kind dropdown's. */
  const regionOptions = () =>
    (wrapper!.getComponent(EventRegionPills).props('facet') as EventPillChoiceFacet)
      .options as readonly EventPillOption[];
  const kindOptions = () =>
    wrapper!.getComponent({ name: 'ChipSelect' }).props('options') as readonly EventPillOption[];

  it('puts the region and kind icons in the fixed order', async () => {
    answers = [scoped];
    await render();

    expect(regionOptions().map((option) => option.value)).toEqual(['national', 'central-asia', 'international']);
    expect(kindOptions().map((option) => option.value)).toEqual([
      'trade-fair',
      'runway',
      'exhibition',
      'market',
      'festival',
      'competition',
      'conference',
      'other',
    ]);
    expect(regionOptions().map((option) => option.icon)).toEqual([
      eventPillIcons.scope!.national,
      eventPillIcons.scope!['central-asia'],
      eventPillIcons.scope!.international,
    ]);
    expect(kindOptions().every((option) => option.icon !== undefined)).toBe(true);
    for (const key of ['stage', 'city', 'source'])
      expect(barFacet(key).options.some((option) => 'icon' in option)).toBe(false);
    expect(pill('Region', 'National').find('svg').exists()).toBe(true);
    await openKinds();
    expect(kindRows().every((row) => row.querySelector('svg') !== null)).toBe(true);
  });

  it('gives the region pills and the kinds their one-line hints, and the feed’s calmer timing, and no other facet', async () => {
    answers = [scoped];
    await render();

    for (const tooltip of wrapper!.getComponent(EventRegionPills).findAllComponents(Tooltip)) {
      expect(tooltip.props('openDelay')).toBe(350);
      expect(tooltip.props('fadeDuration')).toBe(200);
    }
    const select = wrapper!.getComponent({ name: 'ChipSelect' });
    expect(select.props('hintOpenDelay')).toBe(350);
    expect(select.props('hintFadeDuration')).toBe(200);
    expect(regionOptions().map((option) => option.hint?.description)).toEqual([
      'Events in Uzbekistan.',
      'Events in Kazakhstan, Kyrgyzstan, Tajikistan and Turkmenistan.',
      'Events anywhere else in the world.',
    ]);
    expect(kindOptions().every((option) => option.hint !== undefined)).toBe(true);
    for (const key of ['stage', 'city', 'source'])
      expect(barFacet(key).options.some((option) => 'hint' in option)).toBe(false);
  });

  it('greys a pill or a kind that matches nothing and is not chosen, and keeps it selectable', async () => {
    answers = [scoped];
    await render();

    await openKinds();
    expect(kindRow('Exhibition').hasAttribute('data-empty')).toBe(true);
    expect(kindRow('Market').hasAttribute('data-empty')).toBe(false);
    await toggleKind('Exhibition');
    expect(chosenKinds()).toEqual(['Exhibition']);
    // A chosen kind with nothing to match keeps its chosen look.
    expect(kindRow('Exhibition').hasAttribute('data-empty')).toBe(false);
  });

  it('puts the shared actions in the card and uses SDK pickers', async () => {
    answers = [scoped];
    await render();

    const actions = card().get('[data-test="event-filter-actions"]');
    expect(actions.find('[data-test="share-event-filters"]').exists()).toBe(true);
    expect(actions.find('[data-test="download-calendar"]').exists()).toBe(true);
    expect(card().find('select').exists()).toBe(false);
    expect(card().find('datalist').exists()).toBe(false);
  });
});

describe('saved filters on the calendar', () => {
  /** Waits in real time: the page's timers are the real ones, only the date is faked. */
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const card = () => wrapper!.get('[data-test="event-filters"]');
  const pill = (label: string, text: string) =>
    card()
      .get(`[role="group"][aria-label="${label}"]`)
      .findAll('button')
      .find((button) => button.attributes('aria-label')?.startsWith(text))!;
  /** The kind dropdown (the SDK `ChipSelect`): the kinds chosen by label, and a pick in its panel. */
  const kindField = () => card().get('[data-test="event-kind-select"]');
  const chosenKinds = () =>
    kindField()
      .findAll('[data-chip-select-chips] > [data-chip-select-chip]')
      .map((chip) => chip.attributes('aria-label'));
  async function toggleKind(label: string) {
    if (!document.querySelector('[role="listbox"]')) {
      kindField().element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      await flushPromises();
    }
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((row) => row.querySelector('.truncate')?.textContent === label)!
      .click();
    await flushPromises();
  }
  const filtersOf = (filters: Partial<Record<string, string[]>> = {}) => ({
    regions: [],
    kinds: [],
    stages: [],
    cities: [],
    sources: [],
    ...filters,
  });
  const writes = () => savedCalls.filter((call) => call.method === 'PUT');
  const drawn = () =>
    (wrapper!.getComponent(EventCalendarViewer).props('events') as readonly EventCalendarViewerEvent[]).map(
      (block) => block.title,
    );
  const marketOnly = () =>
    page([
      item(2, 'Bukhara Craft Fair', dayOf('2026-10-13'), null, undefined, 'UZ', { kind: 'market' }),
      item(3, 'Almaty Fashion Days', dayOf('2026-10-14'), null, undefined, 'KZ', { kind: 'runway' }),
    ]);

  it('writes kinds to the address and saves the five keys once, after the pause, when a kind is chosen', async () => {
    answers = [marketOnly];
    await render();

    await toggleKind('Market');
    expect(router.currentRoute.value.query.kinds).toEqual(['market']);
    expect(writes()).toEqual([]);
    await pause(savedFiltersDelay + 150);

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf({ kinds: ['market'] }) });
    expect(savedCalls.map((call) => call.method)).toEqual(['GET', 'PUT']);
  });

  it('opens on the saved set when the address has no filter, narrows the events to it and writes nothing back', async () => {
    savedSet = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    answers = [marketOnly];
    await render();

    expect(router.currentRoute.value.query.kinds).toEqual(['market']);
    expect(chosenKinds()).toEqual(['Market']);
    expect(drawn()).toEqual(['Bukhara Craft Fair']);
    await pause(savedFiltersDelay + 150);

    expect(savedCalls.map((call) => call.method)).toEqual(['GET']);
  });

  it('lets an address that holds filters win: the saved set is read but not applied, and nothing is written until the person changes one', async () => {
    savedSet = { filters: filtersOf({ kinds: ['runway'] }), updatedAtUtc: at };
    router = await eventsRouter(`/organizations/${ORG}/calendar?kinds=market`);
    answers = [marketOnly];
    await render();
    await pause(savedFiltersDelay + 150);

    expect(drawn()).toEqual(['Bukhara Craft Fair']);
    expect(savedCalls.map((call) => call.method)).toEqual(['GET']);

    await pill('Region', 'National').trigger('click');
    await pause(savedFiltersDelay + 150);

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf({ regions: ['national'], kinds: ['market'] }) });
  });

  it('reads nothing before the session may read events', async () => {
    savedSet = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    answers = [marketOnly];
    await render(false);
    await toggleKind('Runway show');
    await pause(savedFiltersDelay + 150);

    expect(savedCalls).toEqual([]);
    expect(router.currentRoute.value.query.kinds).toEqual(['runway']);
  });

  it('writes the defaults at "Clear all" with a PUT of the empty set and never a DELETE', async () => {
    savedSet = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    answers = [marketOnly];
    await render();
    expect(router.currentRoute.value.query.kinds).toEqual(['market']);

    await card()
      .findAll('button')
      .find((button) => button.attributes('aria-label') === 'Clear all')!
      .trigger('click');
    await flushPromises();
    await pause(savedFiltersDelay + 150);

    expect(router.currentRoute.value.query).toEqual({});
    expect(savedCalls.map((call) => call.method)).toEqual(['GET', 'PUT']);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf() });
    expect(savedSet?.filters).toEqual(filtersOf());
  });

  describe('the offer to save the filters of a link', () => {
    const offer = () => wrapper!.find('[data-test="saved-filters-offer"]');

    it('asks at the top of the card for a link whose filters differ from the saved set, and not when they are equal', async () => {
      savedSet = { filters: filtersOf({ kinds: ['runway'] }), updatedAtUtc: at };
      router = await eventsRouter(`/organizations/${ORG}/calendar?kinds=market`);
      answers = [marketOnly];
      await render();

      expect(offer().exists()).toBe(true);
      expect(offer().text()).toContain('These filters came from a link. Save them as your filters?');
      expect(card().element.firstElementChild).toBe(offer().element);
      expect(drawn()).toEqual(['Bukhara Craft Fair']);
      expect(writes()).toEqual([]);
      wrapper!.unmount();
      wrapper = undefined;

      savedSet = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
      await render();
      expect(offer().exists()).toBe(false);
    });

    it('Save writes the address’s filters once, now', async () => {
      router = await eventsRouter(`/organizations/${ORG}/calendar?kinds=market&q=bukhara`);
      answers = [marketOnly];
      await render();

      await wrapper!.get('[data-test="saved-filters-offer-save"]').trigger('click');
      await flushPromises();
      await pause(savedFiltersDelay + 150);

      expect(offer().exists()).toBe(false);
      expect(writes()).toHaveLength(1);
      expect(writes()[0]!.body).toEqual({ filters: filtersOf({ kinds: ['market'] }) });
    });

    it('Not now writes nothing, the next change writes once, and a refresh on the same address does not ask again', async () => {
      router = await eventsRouter(`/organizations/${ORG}/calendar?kinds=market`);
      answers = [marketOnly];
      await render();

      await wrapper!.get('[data-test="saved-filters-offer-decline"]').trigger('click');
      await flushPromises();
      await pause(savedFiltersDelay + 150);
      expect(offer().exists()).toBe(false);
      expect(writes()).toEqual([]);

      await pill('Region', 'National').trigger('click');
      await pause(savedFiltersDelay + 150);
      expect(writes()).toHaveLength(1);
      expect(writes()[0]!.body).toEqual({ filters: filtersOf({ regions: ['national'], kinds: ['market'] }) });
      wrapper!.unmount();
      wrapper = undefined;

      savedSet = null;
      savedCalls = [];
      router = await eventsRouter(`/organizations/${ORG}/calendar?kinds=market`);
      await render();
      expect(offer().exists()).toBe(false);
      expect(drawn()).toEqual(['Bukhara Craft Fair']);
    });
  });
});
