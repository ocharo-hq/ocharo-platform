import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Temporal } from 'temporal-polyfill';

import { useUiLocale } from '@/application/shared/UseUiLocale';
import type { EventsAccess, EventsWorkspace } from '@/application/events/UseEventsAccess';
import { forgetSavedFiltersWarning, savedFiltersDelay } from '@/application/events/UseSavedFilters';
import { eventPillIcons } from '@/domain/events/EventPillIcons';
import { ocharoWorkflowSpec, type EventsLocation } from '@/domain/events/Events';
import { DeviceClass } from '@wow-two-beta/fe/foundation/device';
import { CountryPicker, DateRangePicker } from '@wow-two-beta/fe/presentation/forms';
import { Tooltip } from '@wow-two-beta/fe/presentation/overlays';
import {
  EventsFeed,
  type EventsChoiceFacet,
  type EventsFacet,
  type EventsFilterSelection,
} from '@wow-two-beta/fe-events/kit';
import type { EventPillChoiceFacet, EventPillOption } from '@/domain/events/EventPillOption';
import EventFilterCard from '@/presentation/events/EventFilterCard.vue';
import EventRegionPills from '@/presentation/events/filters/EventRegionPills.vue';
import EventsPage from '@/presentation/events/pages/EventsPage.vue';
import { provideDeviceClass } from './helpers/DeviceClassProvider';
import { stubViewport } from './helpers/EventsApp';
import { eventsRouter } from './helpers/EventsRouter';

const ORG = '11111111-1111-4111-8111-111111111111';
const FASHION_WEEK = '22222222-2222-4222-8222-222222222222';
const SILK_FAIR = '33333333-3333-4333-8333-333333333333';
const NEW_EVENT = '55555555-5555-4555-8555-555555555555';
const MIRROR = `/api/organizations/${ORG}/events-api/api/events/v1`;
const CATALOG = `${MIRROR}/catalogs/ocharo-fashion`;
/** The route of the person's saved filters, on the app's own backend. */
const SAVED = `/api/organizations/${ORG}/me/events-filters`;
const at = '2026-10-01T00:00:00Z';

const event = (id: string, title: Record<string, string>, place: Record<string, string>, starts: object) => ({
  id,
  catalog: 'ocharo-fashion',
  facts: {
    title,
    kind: id === FASHION_WEEK ? 'runway' : 'trade-fair',
    status: 'scheduled',
    attendance: 'offline',
    place,
    starts,
    deadlines: id === FASHION_WEEK ? [{ kind: 'application', at: { value: '2026-10-15', precision: 'day' } }] : [],
  },
  review: 'published',
  sources: [],
  revision: 1,
  createdAtUtc: at,
  updatedAtUtc: at,
});
/** The images the runway show carries, as Events sends them: the source `url` and, for SCFD's copy, a Files `fileRef`. */
let fashionWeekImages: object[] = [];
/** A runway show Ocharo shortlisted, titled by its source in Russian and by SCFD's machine English (OE06). */
const fashionWeek = () => {
  const show = event(
    FASHION_WEEK,
    { 'ru-Cyrl': 'Неделя моды в Ташкенте', en: 'Tashkent Fashion Week' },
    { city: 'Tashkent', country: 'UZ' },
    { value: '2026-10-12', precision: 'day' },
  );
  return fashionWeekImages.length ? { ...show, facts: { ...show.facts, images: fashionWeekImages } } : show;
};
const fashionWeekTracking = () => ({
  id: '99999999-9999-4999-8999-999999999999',
  eventId: FASHION_WEEK,
  stage: 'shortlisted',
  priority: 'high',
  notes: 'Bring the lookbook.',
  fields: {
    cost: 'Stand from 300 USD',
    participation: 'Application package',
    sourceUrl: 'https://listings.example.test/tfw',
  },
  references: [],
  revision: 3,
  createdAtUtc: at,
  updatedAtUtc: at,
});
/** A trade fair in Kazakhstan Ocharo has not looked at yet. */
const silkFair = () =>
  event(
    SILK_FAIR,
    { und: 'Silk Road Trade Fair' },
    { city: 'Almaty', country: 'KZ' },
    { value: '2026-11', precision: 'month' },
  );

interface Sent {
  readonly method: string;
  readonly url: URL;
  readonly body: unknown;
}
let sent: Sent[] = [];
let storedWorkflow: Record<string, unknown> = {};
let listed: unknown[] = [];
/** The nearest application deadlines the summary lists; the feed's own read ignores them. */
let deadlines: unknown[] = [];
/** Events that the mock returns to a Past gallery query. */
let pastOpen: unknown[] = [];
/** The saved set the stubbed route holds: the choices of the five keys and when they were saved; none unless a test sets it. */
let savedSet: { filters: Record<string, string[]>; updatedAtUtc: string } | null = null;
/** Whether the stubbed saved-filters route fails every call, as a backend that is down does. */
let savedFails = false;
let conflictedTrackingId: string | null = null;
/** When set, the stubbed saved-filters GET waits for it, so a test can look at the page while the read is on its way. */
let savedGate: Promise<void> | null = null;
/** The calls the page made on the saved filters, in order. */
const savedCalls = () => sent.filter((item) => item.url.pathname === SAVED);
let wrapper: VueWrapper | undefined;
/** The router the page was mounted with: the address its filters are kept in. */
let router: Awaited<ReturnType<typeof eventsRouter>>;

/** What the mirrored facets route answers for a list of `total` events: Tashkent (UZ) and Almaty (KZ), each counted once. */
const facetsOf = (total: number) => ({
  total,
  countries: [
    { value: 'UZ', count: 1 },
    { value: 'KZ', count: 1 },
  ],
  cities: [
    { value: 'tashkent', count: 1 },
    { value: 'almaty', count: 1 },
  ],
  kinds: [
    { value: 'runway', count: 1 },
    { value: 'trade-fair', count: 1 },
  ],
  stages: [
    { value: 'candidate', count: 1 },
    { value: 'shortlisted', count: 1 },
    { value: 'skipped', count: 3 },
    { value: 'rejected', count: 0 },
  ],
  priorities: [{ value: 'high', count: 1 }],
  sources: [],
  openDeadline: { before: '2026-11-07', count: 1 },
});

const ok = (data: unknown, status = 200) => Response.json({ data }, { status });
function answer(method: string, url: URL, body: unknown): Response {
  const path = url.pathname;
  if (path === SAVED) {
    if (savedFails) return Response.json({ title: 'Server error' }, { status: 500 });
    if (method === 'PUT') savedSet = { ...(body as { filters: Record<string, string[]> }), updatedAtUtc: at };
    if (method === 'DELETE') {
      savedSet = null;
      return new Response(null, { status: 204 });
    }
    return ok(savedSet);
  }
  if (path === `${MIRROR}/workflow`)
    return ok(method === 'PUT' ? { ...(body as object), revision: 3 } : storedWorkflow);
  if (path === `${CATALOG}/events.ics`)
    return new Response('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n', {
      headers: { 'Content-Type': 'text/calendar' },
    });
  if (path === `${CATALOG}/tracking/facets`) return ok(facetsOf(listed.length));
  if (path === `${CATALOG}/tracking`)
    return ok({
      items: url.searchParams.has('to') && !url.searchParams.has('from') ? pastOpen : listed,
      nextCursor: null,
    });
  if (path === `${CATALOG}/tracking/summary`)
    return ok({
      byStage: { shortlisted: 1 },
      untracked: 1,
      upcomingDeadlines: deadlines,
    });
  if (path === `${CATALOG}/events/${FASHION_WEEK}` && method === 'GET') return ok(fashionWeek());
  if (path === `${CATALOG}/tracking/${FASHION_WEEK}` && method === 'GET')
    return ok({ event: fashionWeek(), tracking: fashionWeekTracking() });
  if (path.startsWith(`${CATALOG}/tracking/`) && path.endsWith('/history')) return ok([]);
  if (path.startsWith(`${CATALOG}/tracking/`) && method === 'PUT') {
    if (conflictedTrackingId && path.endsWith(`/${conflictedTrackingId}`)) {
      return Response.json({ title: 'Tracking changed' }, { status: 409 });
    }
    const spec = body as { stage: string; expectedRevision: number | null };
    return ok({
      ...fashionWeekTracking(),
      eventId: path.split('/').pop(),
      ...spec,
      revision: (spec.expectedRevision ?? 0) + 1,
    });
  }
  if (path === `${CATALOG}/candidates`)
    return ok({ ...silkFair(), id: NEW_EVENT, facts: (body as { facts: object }).facts }, 201);
  return Response.json({ title: 'Not found' }, { status: 404 });
}

beforeEach(() => {
  stubViewport(820);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 8, 10, 0));
  useUiLocale().setUiLocale('en');
  window.history.replaceState(null, '', '/');
  sent = [];
  savedSet = null;
  savedFails = false;
  conflictedTrackingId = null;
  savedGate = null;
  window.sessionStorage.clear();
  forgetSavedFiltersWarning();
  pastOpen = [];
  fashionWeekImages = [];
  deadlines = [
    {
      eventId: FASHION_WEEK,
      title: fashionWeek().facts.title,
      deadline: { kind: 'application', at: { value: '2026-10-15', precision: 'day' } },
      stage: 'shortlisted',
      tracked: true,
    },
  ];
  storedWorkflow = { ...ocharoWorkflowSpec(), revision: 2 };
  listed = [
    { event: fashionWeek(), tracking: fashionWeekTracking() },
    { event: silkFair(), tracking: null },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = new URL(request ? request.url : String(input), 'https://localhost');
      const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
      const text = request ? await request.clone().text() : typeof init?.body === 'string' ? init.body : '';
      const body: unknown = text ? JSON.parse(text) : undefined;
      sent.push({ method, url, body });
      if (url.pathname === SAVED && method === 'GET' && savedGate) await savedGate;
      return answer(method, url, body);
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

async function render(
  role: 'owner' | 'editor' | 'viewer',
  initialLocation: EventsLocation = { view: 'feed', eventId: null },
  /** The address's query when the page opens, `kinds=runway&q=silk`: the filters it carries. */
  search = '',
  canRead = true,
  /** Whether the page offers "Propose an event": off by default, as the page is (developer, 2026-11-22). */
  offerProposal = false,
) {
  const access = {
    busy: ref(false),
  };
  const workspace = {
    organization: ref({ id: ORG, name: 'Ocharo' }),
    canRead: ref(canRead),
    canEdit: computed(() => role !== 'viewer'),
    canAdmin: computed(() => role === 'owner'),
  };
  router = await eventsRouter(
    `${
      initialLocation.view === 'event'
        ? `/organizations/${ORG}/events/${initialLocation.eventId}`
        : `/organizations/${ORG}/events`
    }${search ? `?${search}` : ''}`,
  );
  wrapper = mount(EventsPage, {
    props: {
      access: access as unknown as EventsAccess,
      workspace: workspace as unknown as EventsWorkspace,
      initialLocation,
      offerProposal,
    },
    // The page below the root's device class: the desktop strip, with the inline filter popover.
    global: { plugins: [router], provide: provideDeviceClass(DeviceClass.Desktop) },
    attachTo: document.body,
  });
  await flushPromises();
  return { access };
}

const lists = () =>
  sent.filter(
    (item) =>
      item.method === 'GET' && item.url.pathname === `${CATALOG}/tracking` && !item.url.searchParams.has('stages'),
  );
const lastList = () => lists().at(-1)!.url.searchParams;
const card = (title: string) =>
  wrapper!.findAll('[data-test="event-media-card"]').find((item) => item.text().includes(title))!;
/** The card's Favorites control and source link. */
const favoriteControl = (title: string) => card(title).find('[data-test="event-favorite"]');
const sourceLink = (title: string) => card(title).find('[data-test="event-source-link"]');
/** Clicks a card's Favorites star and waits for the write to settle. */
const pressFavorite = async (title: string) => {
  (favoriteControl(title).element as HTMLElement).click();
  await flushPromises();
};
/** The tracking writes the page sent, in order. */
const trackingWrites = () =>
  sent.filter((item) => item.method === 'PUT' && item.url.pathname.startsWith(`${CATALOG}/tracking/`));
const sortGroup = () => wrapper!.get('[data-test="feed-sort"]');
const sortOptions = () => sortGroup().findAll('button');
const pickSort = async (label: string) => {
  await sortOptions()
    .find((option) => option.attributes('aria-label') === label)!
    .trigger('click');
  await flushPromises();
};
const sortValue = () => sortGroup().get('button[aria-pressed="true"]').attributes('value');
const button = (scope: VueWrapper | ReturnType<VueWrapper['get']>, label: string) =>
  scope.findAll('button').find((item) => item.text().trim() === label)!;
/** A region pill: its label, then the server count it carries. */
const regionPill = (label: string) =>
  wrapper!
    .findAll('[data-test="event-region-pills"] button')
    .find((item) => item.attributes('aria-label')?.startsWith(label))!;
const facetReads = () =>
  sent.filter((item) => item.method === 'GET' && item.url.pathname === `${CATALOG}/tracking/facets`);
/** The one filter card above the feed, which holds the filters and the feed's own controls. */
const filterCard = () => wrapper!.get('[data-test="event-filters"]');
const cardComponent = () => wrapper!.getComponent(EventFilterCard);
/** The address's query the page keeps its filters in. */
const query = () => router.currentRoute.value.query;
/** A facet as the kit hands it to the card, before the card orders and decorates it. */
const facetOf = (key: string) =>
  (cardComponent().props('facetDefinitions') as readonly EventsFacet[]).find((definition) => definition.key === key) as
    EventsChoiceFacet | undefined;
/** The region pills' options as they are shown: in the fixed order, with their icons and hints. */
const regionOptions = () =>
  (wrapper!.getComponent(EventRegionPills).props('facet') as EventPillChoiceFacet)
    .options as readonly EventPillOption[];
/** The kind dropdown: the SDK `ChipSelect`'s field, and its options as they are shown (fixed order, icons, hints). */
const kindField = () => filterCard().get('[data-test="event-kind-select"]');
const kindOptions = () =>
  wrapper!.getComponent({ name: 'ChipSelect' }).props('options') as readonly (EventPillOption & { value: string })[];
const kindRows = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
/** Opens the kind dropdown the way a pointer does, which reports a click count. */
async function openKinds() {
  if (document.querySelector('[role="listbox"]')) return;
  kindField().element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  await flushPromises();
}
/** Picks or unpicks a kind in the dropdown's panel, which stays open for the next one. */
async function toggleKind(label: string) {
  await openKinds();
  kindRows()
    .find((row) => row.querySelector('.truncate')?.textContent === label)!
    .click();
  await flushPromises();
}
/** The kinds chosen, by label, as the dropdown's field shows them (one icon-only chip each, named by its label). */
const chosenKinds = () =>
  kindField()
    .findAll('[data-chip-select-chips] > [data-chip-select-chip]')
    .map((item) => item.attributes('aria-label'));
/** Reports a choice the way the card does, so the feed takes the whole selection. */
async function choose(selection: EventsFilterSelection) {
  cardComponent().vm.$emit('update:modelValue', selection);
  await flushPromises();
}

describe('feed header', () => {
  it('is the title alone: no eyebrow, no description, no Telegram delivery link', async () => {
    await render('owner');

    const header = wrapper!.get('header');
    expect(header.findAll('h1')).toHaveLength(1);
    expect(header.get('h1').text()).toBe('Feed');
    expect(header.element.children).toHaveLength(1);
    expect(wrapper!.find('.eyebrow').exists()).toBe(false);
    expect(wrapper!.text()).not.toContain('Showcase events');
    expect(wrapper!.text()).not.toContain('Events records decisions');
    expect(wrapper!.find('[data-test="telegram-delivery-link"]').exists()).toBe(false);
    expect(wrapper!.findAll('[data-test="event-media-card"]')).toHaveLength(2);
  });

  it("shows no second heading: the kit's own feed title is for screen readers only", async () => {
    await render('editor');

    expect(wrapper!.findAll('h1')).toHaveLength(1);
    expect(wrapper!.get('#events-feed-title').classes()).toContain('sr-only');
  });
});

describe('events feed through the fe-events kit', () => {
  it('is the v2 feed: a filter card with Ocharo’s scopes, kinds and server counts, a sort and no v1 props', async () => {
    await render('editor');

    const feed = wrapper!.getComponent(EventsFeed);
    expect(Object.keys(feed.props())).not.toContain('variant');
    expect(Object.keys(feed.props())).not.toContain('shownFields');
    // The filters are the card's: the kit's own toolbar is left out, its state handed to the feed instead.
    expect(wrapper!.find('[data-test="events-toolbar"]').exists()).toBe(false);
    expect(feed.props('filters')).toBeDefined();
    expect(wrapper!.get('[data-filter-summary-count] > span > span').text()).toBe('2 out of 2');
    expect(facetReads().length).toBeGreaterThan(0);
    const scopes = facetOf('scope')!.options;
    expect(scopes.map((option) => option.label)).toEqual(['National', 'Central Asia', 'International']);
    expect(scopes.map((option) => option.count)).toEqual([1, 1, 0]);
    // The kit lists the kinds as the facets route does (runway first); the dropdown stands them in Ocharo's order.
    expect(facetOf('kind')!.options.map((option) => [option.label, option.count])).toEqual([
      ['Runway show', 1],
      ['Trade fair', 1],
    ]);
    expect(kindOptions().map((option) => [option.label, option.count])).toEqual([
      ['Trade fair', 1],
      ['Runway show', 1],
      ['Exhibition', 0],
      ['Market', 0],
      ['Festival', 0],
      ['Competition', 0],
      ['Conference', 0],
      ['Other', 0],
    ]);
    expect(facetOf('stage')!.options.map((option) => option.label)).toEqual([
      'Candidate',
      'Favorites',
      'Skipped',
      'Rejected',
    ]);
    expect(wrapper!.element.querySelectorAll('select')).toHaveLength(0);
    expect(sortOptions().map((option) => option.attributes('aria-label'))).toEqual([
      'Occurring',
      'Posted',
      'Harvested',
    ]);
    expect(sortOptions()[0]!.get('svg').classes()).toContain('lucide-calendar-icon');
    expect(sortOptions()[2]!.get('svg').classes()).toContain('lucide-folder-down-icon');
    expect(sortValue()).toBe('starts');
    await pickSort('Occurring');
    expect(sortValue()).toBe('starts');
  });

  it('sends the sort with the tracking read and starts over from no cursor', async () => {
    await render('editor');
    const before = lists().length;

    await pickSort('Posted');

    expect(lists()).toHaveLength(before + 1);
    expect(lastList().get('sort')).toBe('added');
    expect(lastList().has('cursor')).toBe(false);
  });

  it('groups by the event, publication or first harvest month according to the sort', async () => {
    listed = [
      {
        event: {
          ...fashionWeek(),
          publishedAtUtc: '2026-09-12T12:00:00Z',
          sources: [
            {
              kind: 'scfd',
              id: 'fashion-week-source',
              firstSeenAtUtc: '2026-09-11T12:00:00Z',
              lastSeenAtUtc: '2026-09-11T12:00:00Z',
              harvestedAtUtc: '2026-07-20T12:00:00Z',
            },
          ],
        },
        tracking: fashionWeekTracking(),
      },
      { event: { ...silkFair(), publishedAtUtc: '2026-08-20T12:00:00Z' }, tracking: null },
    ];
    await render('editor');
    const months = () => wrapper!.findAll('[data-test="event-group"] > h3').map((heading) => heading.text());
    expect(months()).toEqual(['October 2026', 'November 2026']);

    await pickSort('Posted');

    expect(months()).toEqual(['September 2026', 'August 2026']);
    expect(wrapper!.findAll('[data-test="event-media-card"]')).toHaveLength(2);

    await pickSort('Harvested');

    expect(lastList().get('sort')).toBe('harvested');
    expect(lastList().has('cursor')).toBe(false);
    expect(query().sort).toBe('harvested');
    expect(months()).toEqual(['July 2026', 'Harvest date unknown']);
    expect(wrapper!.findAll('[data-test="event-media-card"]')).toHaveLength(2);
  });

  it('lists the tracking feed with one mirrored request: skipped and rejected left out, filters and paging server-side', async () => {
    await render('editor');

    expect(lists()).toHaveLength(1);
    const query = lastList();
    expect(query.has('excludeStages')).toBe(false);
    expect(query.get('from')).toBe('2026-10-08');
    expect(query.get('limit')).toBe('50');
    expect(query.has('offset')).toBe(false);
    expect(wrapper!.findAll('[data-test="event-media-card"]')).toHaveLength(2);

    const saved = card('Tashkent Fashion Week');
    expect(saved.find('[data-test="event-stage"]').exists()).toBe(false);
    expect(favoriteControl('Tashkent Fashion Week').attributes('aria-pressed')).toBe('true');
    const untracked = card('Silk Road Trade Fair');
    expect(untracked.find('[data-test="event-stage"]').exists()).toBe(false);
    expect(favoriteControl('Silk Road Trade Fair').attributes('aria-pressed')).toBe('false');
  });

  it('shows a title in English, whatever other languages the event carries (the cards carry no language badge)', async () => {
    await render('editor');

    expect(card('Tashkent Fashion Week').get('[data-test="event-title"]').text()).toBe('Tashkent Fashion Week');
    expect(wrapper!.text()).not.toContain('Неделя моды в Ташкенте');
  });

  it('keeps closed stages in the gallery and filters by scope pills on the server', async () => {
    await render('editor');

    expect(lastList().has('excludeStages')).toBe(false);

    await regionPill('Central Asia').trigger('click');
    await flushPromises();
    expect(lastList().getAll('countries')).toEqual(['KZ', 'KG', 'TJ', 'TM']);

    await regionPill('International').trigger('click');
    await flushPromises();
    expect(lastList().getAll('excludeCountries')).toEqual(['UZ']);
    expect(lastList().has('countries')).toBe(false);
  });

  it('reads the facets again with each filter, so the counts follow it, and leaves out the sort and the cursor', async () => {
    await render('editor');
    const before = facetReads().length;

    await choose({ city: ['tashkent'] });

    expect(facetReads()).toHaveLength(before + 1);
    const query = facetReads().at(-1)!.url.searchParams;
    expect(query.getAll('cities')).toEqual(['tashkent']);
    expect(query.has('sort')).toBe(false);
    expect(query.has('limit')).toBe(false);
    expect(filterCard().get('[aria-label="City"] [data-test="event-selected-pill"]').text()).toBe('Tashkent');
  });

  it('adds and removes a favorite in place under a matching city filter', async () => {
    await render('editor', undefined, 'cities=almaty');
    const before = lists().length;
    const originalCard = card('Silk Road Trade Fair').element;
    expect(favoriteControl('Silk Road Trade Fair').attributes('aria-label')).toBe('Add to favorites');

    await pressFavorite('Silk Road Trade Fair');

    expect(favoriteControl('Silk Road Trade Fair').attributes('aria-pressed')).toBe('true');
    expect(card('Silk Road Trade Fair').find('[data-test="event-stage"]').exists()).toBe(false);
    expect(card('Silk Road Trade Fair').element).toBe(originalCard);

    await pressFavorite('Silk Road Trade Fair');

    const writes = trackingWrites();
    expect(writes.map(({ url }) => url.pathname)).toEqual(Array(2).fill(`${CATALOG}/tracking/${SILK_FAIR}`));
    expect(writes[0]!.body).toEqual({ stage: 'shortlisted', expectedRevision: null });
    expect(writes[1]!.body).toMatchObject({ stage: ocharoWorkflowSpec().defaultStage, expectedRevision: 1 });
    expect(favoriteControl('Silk Road Trade Fair').attributes('aria-pressed')).toBe('false');
    expect(card('Silk Road Trade Fair').element).toBe(originalCard);
    expect(lists().length).toBe(before);
  });

  it('offers no Propose an event on the feed, which has it disabled for now (developer, 2026-11-22), whoever visits', async () => {
    for (const role of ['owner', 'editor', 'viewer'] as const) {
      await render(role);
      expect(
        wrapper!.findAll('button').some((item) => item.text().trim() === 'Propose an event'),
        role,
      ).toBe(false);
      expect(wrapper!.find('[data-test="events-actions"]').exists(), role).toBe(true);
      wrapper!.unmount();
      wrapper = undefined;
    }
  });

  it('adds an event that Events publishes at once, shortlisted with where it was found, and lists it, once the page offers Propose again', async () => {
    await render('editor', undefined, '', true, true);
    const before = lists().length;

    await button(wrapper!, 'Propose an event').trigger('click');
    await wrapper!.get('input[name="title"]').setValue('Margilan Ikat Days');
    wrapper!.getComponent(CountryPicker).vm.$emit('update:modelValue', 'UZ');
    await flushPromises();
    expect(wrapper!.get('[data-test="facts-scope"]').text()).toContain('National');
    await wrapper!.get('input[name="foundAt"]').setValue('https://listings.example.test/ikat');
    await wrapper!.get('form').trigger('submit');
    await flushPromises();

    const proposal = sent.find((item) => item.url.pathname === `${CATALOG}/candidates`)!;
    expect(proposal.method).toBe('POST');
    expect((proposal.body as { facts: { title: Record<string, string> } }).facts.title).toEqual({
      und: 'Margilan Ikat Days',
    });
    const tracking = sent.find(
      (item) => item.method === 'PUT' && item.url.pathname === `${CATALOG}/tracking/${NEW_EVENT}`,
    )!;
    expect(tracking.body).toMatchObject({
      stage: 'shortlisted',
      priority: 'normal',
      fields: { sourceUrl: 'https://listings.example.test/ikat' },
      expectedRevision: null,
    });
    expect(wrapper!.get('[data-test="proposal-sent"]').text()).toContain('Margilan Ikat Days');
    expect(lists().length).toBe(before + 1);
  });

  it('offers a viewer neither Favorites nor a proposal, even when the page offers Propose', async () => {
    await render('viewer', undefined, '', true, true);

    expect(wrapper!.find('[data-test="event-favorite"]').exists()).toBe(false);
    expect(wrapper!.findAll('button').some((item) => item.text().trim() === 'Propose an event')).toBe(false);
  });
});

describe('the card Favorites star and source links', () => {
  /** A source of an event, as Events lists it. */
  const source = (id: string, url: string | null, name: string | null = 'Afisha') => ({
    kind: 'scfd',
    id,
    url,
    name,
    firstSeenAtUtc: at,
    lastSeenAtUtc: at,
  });
  /** Lists the fashion week at this stage and the trade fair with these sources. */
  const list = (stage: string, sources: object[] = []) => {
    listed = [
      { event: fashionWeek(), tracking: { ...fashionWeekTracking(), stage } },
      { event: { ...silkFair(), sources }, tracking: null },
    ];
  };

  it('has no quick-stage menu on any card', async () => {
    await render('editor');

    expect(wrapper!.find('[data-test="event-stage-menu"]').exists()).toBe(false);
    expect(document.querySelector('[data-test="event-quick-stage"]')).toBeNull();
  });

  it('puts ongoing ahead of the kind and uses separate calendar and location rows', async () => {
    const event = fashionWeek();
    const estimated = silkFair();
    listed = [
      {
        event: {
          ...event,
          facts: {
            ...event.facts,
            starts: { value: '2026-10-07', precision: 'day' },
            ends: { value: '2026-10-09', precision: 'day' },
          },
        },
        tracking: fashionWeekTracking(),
      },
      {
        event: {
          ...estimated,
          facts: { ...estimated.facts, starts: { value: '2026-11', precision: 'month', certainty: 'estimated' } },
        },
        tracking: null,
      },
    ];
    await render('editor');

    const ongoing = card('Tashkent Fashion Week');
    expect(ongoing.get('[data-test="event-pills"] > :first-child').attributes('data-test')).toBe('event-ongoing-badge');
    expect(ongoing.get('[data-test="event-kind"] svg').classes()).toContain('lucide-runway-show');
    expect(ongoing.find('[data-test="event-ongoing"]').exists()).toBe(false);
    const dates = ongoing.get('[data-test="event-dates"]');
    expect(dates.findAll('svg')).toHaveLength(1);
    expect(dates.get('svg').classes()).toContain('lucide-calendar-icon');
    expect(dates.text()).toContain('7–9 Oct');
    expect(dates.text()).not.toContain('2026');
    expect(ongoing.get('[data-test="event-city"]').text()).toBe('Tashkent');
    expect(dates.find('[data-test="event-city"]').exists()).toBe(false);
    expect(card('Silk Road Trade Fair').find('[data-test="event-ongoing-badge"]').exists()).toBe(false);
    expect(card('Silk Road Trade Fair').get('[data-test="event-kind"] svg').classes()).toContain('lucide-trade-fair');
    expect(card('Silk Road Trade Fair').get('[data-test="event-dates"]').text()).toContain('≈ Nov 2026 (expected)');
  });

  it('shows an outline star and writes `shortlisted` for an event tracked at the default stage, keeping what the tracking holds', async () => {
    list('candidate');
    await render('editor');
    const control = favoriteControl('Tashkent Fashion Week');
    expect(control.attributes('aria-pressed')).toBe('false');
    expect(control.attributes('aria-label')).toBe('Add to favorites');
    expect(control.get('svg').classes()).toContain('lucide-star-icon');
    expect(control.get('svg').classes()).not.toContain('fill-current');

    await pressFavorite('Tashkent Fashion Week');

    expect(trackingWrites()).toHaveLength(1);
    expect(trackingWrites()[0]!.url.pathname).toBe(`${CATALOG}/tracking/${FASHION_WEEK}`);
    expect(trackingWrites()[0]!.body).toMatchObject({
      stage: 'shortlisted',
      priority: 'high',
      notes: 'Bring the lookbook.',
      expectedRevision: 3,
    });
  });

  it('shows a Favorites event with a filled star, and a click writes the default stage back', async () => {
    await render('editor');
    const before = lists().length;
    const control = favoriteControl('Tashkent Fashion Week');
    expect(control.attributes('aria-pressed')).toBe('true');
    expect(control.attributes('aria-label')).toBe('Remove from favorites');
    expect(control.attributes('aria-disabled')).toBeUndefined();
    expect(control.get('svg').classes()).toContain('fill-current');
    expect(control.get('svg').classes()).toContain('text-white');

    await pressFavorite('Tashkent Fashion Week');

    expect(trackingWrites()).toHaveLength(1);
    expect(trackingWrites()[0]!.url.pathname).toBe(`${CATALOG}/tracking/${FASHION_WEEK}`);
    expect(trackingWrites()[0]!.body).toMatchObject({
      stage: ocharoWorkflowSpec().defaultStage,
      priority: 'high',
      expectedRevision: 3,
    });
    expect(ocharoWorkflowSpec().defaultStage).toBe('candidate');
    expect(favoriteControl('Tashkent Fashion Week').attributes('aria-pressed')).toBe('false');
    expect(lists().length).toBe(before);
  });

  it('shows an outline star for a stored candidate without a Candidate badge or filter', async () => {
    list('candidate');
    await render('editor', undefined, 'stages=candidate');
    expect(card('Tashkent Fashion Week').find('[data-test="event-stage"]').exists()).toBe(false);
    expect(favoriteControl('Tashkent Fashion Week').attributes('aria-pressed')).toBe('false');
    expect(lastList().has('stages')).toBe(false);
    await filterCard().get('[data-test="event-filters-button"]').trigger('click');
    await filterCard().get('[data-facet="stage"] [data-test="event-filter-picker"]').trigger('click');
    await flushPromises();
    const options = Array.from(document.querySelectorAll('[role="option"]')).map((row) => row.textContent);
    expect(options.some((label) => label?.includes('Favorites'))).toBe(true);
    expect(options.some((label) => label?.includes('Candidate'))).toBe(false);
  });

  it('keeps the star filled and locked at later tracking stages', async () => {
    for (const stage of ['applying', 'applied', 'confirmed', 'attended', 'skipped', 'rejected']) {
      list(stage);
      await render('editor');
      const control = favoriteControl('Tashkent Fashion Week');
      expect(control.attributes('aria-pressed'), stage).toBe('true');
      expect(control.attributes('aria-disabled'), stage).toBe('true');
      expect(control.get('svg').classes(), stage).toContain('fill-current');
      expect(card('Tashkent Fashion Week').get('[data-test="event-stage"]').text()).toBe(stage);

      await pressFavorite('Tashkent Fashion Week');

      expect(trackingWrites(), stage).toHaveLength(0);
      wrapper!.unmount();
      wrapper = undefined;
    }
  });

  it('shows viewers the source link and priority mark', async () => {
    list('shortlisted', [source('a', 'https://afisha.example.test/silk')]);
    await render('viewer');

    expect(wrapper!.find('[data-test="event-favorite"]').exists()).toBe(false);
    expect(sourceLink('Silk Road Trade Fair').exists()).toBe(true);
    expect(card('Tashkent Fashion Week').find('[data-test="event-priority"]').exists()).toBe(true);
  });

  it('links to each distinct website or social post from the bottom of the card', async () => {
    list('shortlisted', [
      source('a', null),
      source('b', 'javascript:alert(1)'),
      source('c', 'https://www.afisha.uz/silk', null),
      source('d', 'https://www.instagram.com/p/teplo', 'Teplo Store'),
      source('e', 'https://www.instagram.com/p/teplo', 'Teplo Store'),
      source('f', 'https://t.me/afisha/12'),
    ]);
    await render('editor');

    const footer = card('Silk Road Trade Fair').get('[data-test="event-source-links"]');
    const links = footer.findAll('[data-test="event-source-link"]');
    expect(footer.element.closest('[data-media-card-text]')).not.toBeNull();
    expect(links.map((link) => link.attributes('href'))).toEqual([
      'https://www.afisha.uz/silk',
      'https://www.instagram.com/p/teplo',
      'https://t.me/afisha/12',
    ]);
    expect(links.map((link) => link.attributes('aria-label'))).toEqual([
      'afisha.uz · Website',
      'Teplo Store · Instagram',
      'Afisha · Telegram',
    ]);
    expect(links[0]!.find('img[data-test="event-publisher-icon"] + svg.lucide-globe-icon').exists()).toBe(true);
    expect(links[1]!.find('[data-test="event-publisher-initial"] + svg.lucide-instagram-icon').exists()).toBe(true);
    expect(links[2]!.find('img[data-test="event-publisher-icon"] + svg.lucide-send-icon').exists()).toBe(true);
    for (const link of links) {
      expect(link.element.tagName).toBe('A');
      expect(link.attributes('target')).toBe('_blank');
      expect(link.attributes('rel')).toBe('noopener noreferrer');
      expect(link.find('[data-test="event-source-open-overlay"] svg.lucide-external-link-icon').exists()).toBe(true);
    }

    links[1]!.element.dispatchEvent(new PointerEvent('pointerenter'));
    await vi.waitFor(() => {
      const hint = document.querySelector('[data-test="event-source-tooltip"]');
      expect([...hint!.children].map((child) => child.textContent)).toEqual(['Teplo Store', 'Instagram']);
    });
  });

  it('hides the source link of an event with no source, or none with an http or https address', async () => {
    list('shortlisted', [source('a', null), source('b', 'ftp://files.example.test/silk'), source('c', 'not a link')]);
    await render('editor');

    expect(sourceLink('Tashkent Fashion Week').exists()).toBe(false);
    expect(sourceLink('Silk Road Trade Fair').exists()).toBe(false);
  });

  it('keeps priority, Share and the Favorites star together above the card', async () => {
    listed = [
      {
        event: { ...fashionWeek(), sources: [source('a', 'https://afisha.example.test/tfw')] },
        tracking: fashionWeekTracking(),
      },
    ];
    await render('editor');

    const zone = favoriteControl('Tashkent Fashion Week').element.parentElement!;
    expect([...zone.children].map((child) => child.getAttribute('data-test'))).toEqual([
      'event-priority',
      'event-share',
      'event-favorite',
    ]);
    expect(zone.querySelector('[data-test="event-priority"]')!.getAttribute('aria-label')).toBe('High priority');
    const share = card('Tashkent Fashion Week').get('a[data-test="event-share"]');
    expect(share.attributes('aria-label')).toBe('Forward to Telegram');
    expect(share.get('[data-glyph="share-arrow"]').attributes('fill')).toBe('currentColor');
    const draft = new URL(share.attributes('href')!);
    expect(draft.origin + draft.pathname).toBe('https://t.me/share/url');
    expect(draft.searchParams.get('url')).toBe('https://afisha.example.test/tfw');
    expect(draft.searchParams.get('text')).toContain('Tashkent Fashion Week');
    const footer = sourceLink('Tashkent Fashion Week').element.closest(
      '[data-test="event-source-links"]',
    )!.parentElement!;
    expect(footer.querySelector('[data-test="event-deadline"]')).not.toBeNull();
  });

  it('opens no event on a click on the Favorites star or on the source link', async () => {
    list('shortlisted', [source('a', 'https://afisha.example.test/silk')]);
    await render('editor');
    const address = router.currentRoute.value.fullPath;
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    // The link opens a new tab in a browser; here the click must only not reach the card's own link.
    sourceLink('Silk Road Trade Fair').element.addEventListener('click', (click) => click.preventDefault());

    await pressFavorite('Silk Road Trade Fair');
    await sourceLink('Silk Road Trade Fair').trigger('click');
    await flushPromises();

    expect(wrapper!.getComponent(EventsFeed).emitted('open')).toBeUndefined();
    expect(router.currentRoute.value.fullPath).toBe(address);
    expect(wrapper!.find('[data-test="back-to-feed"]').exists()).toBe(false);
    expect(opened).not.toHaveBeenCalled();
    // The card's own link still opens the event.
    await card('Silk Road Trade Fair').get('[data-test="event-title"] a').trigger('click');
    await flushPromises();
    expect(wrapper!.getComponent(EventsFeed).emitted('open')).toEqual([[SILK_FAIR]]);
  });

  it('sits in the card’s top-end zone, above the stretched link that opens the event', async () => {
    await render('editor');

    const zone = favoriteControl('Silk Road Trade Fair').element.parentElement!;
    expect(zone.classList.contains('z-20')).toBe(true);
    expect(zone.classList.contains('absolute')).toBe(true);
  });

  it('disables the Favorites control while a stage write is running', async () => {
    await render('editor');
    const feed = wrapper!.getComponent(EventsFeed);
    const cards = feed.findAllComponents({ name: 'EventCardActions' });
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((item) => item.props('pending') === false)).toBe(true);
    expect(favoriteControl('Silk Road Trade Fair').attributes('disabled')).toBeUndefined();
  });
});

describe('the filter card above the feed', () => {
  it('puts one shared filter card before the feed controls and event cards', async () => {
    await render('editor');

    expect(wrapper!.findAll('[data-test="event-filters"]')).toHaveLength(1);
    expect(wrapper!.findAll('[data-filter-summary-count]')).toHaveLength(1);
    expect(wrapper!.findAll('[data-test="events-toolbar"]')).toHaveLength(0);
    // Built from the SDK's primitives: the search, the region pills, the kind dropdown and the Filters button.
    expect(filterCard().find('input[aria-label="Search events"]').exists()).toBe(true);
    expect(filterCard().find('[data-test="event-region-pills"]').exists()).toBe(true);
    expect(filterCard().find('[data-test="event-kind-select"]').exists()).toBe(true);
    expect(filterCard().find('[data-test="event-filters-button"]').exists()).toBe(true);
    const classes = filterCard().classes();
    expect(classes).toContain('rounded-2xl');
    expect(classes).toContain('p-3');
    expect(classes).toContain('sm:p-5');
    // The card is the first thing in the feed's block, ahead of the feed's own content.
    const block = wrapper!.get('[data-test="events-feed"]').element;
    expect(block.children[0]).toBe(filterCard().element);
    expect(
      filterCard().element.compareDocumentPosition(wrapper!.get('[data-test="event-cards"]').element) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps the date group, count, Share and Download in the shared card', async () => {
    await render('editor');

    const mount = filterCard().get('#feed-actions');
    const row = wrapper!.get('[data-test="events-actions"]');
    expect(mount.element.contains(row.element)).toBe(true);
    expect(filterCard().element.contains(row.element)).toBe(true);
    expect(wrapper!.findAll('[data-test="events-actions"]')).toHaveLength(1);
    expect(filterCard().get('[data-filter-summary-count] > span > span').text()).toBe('2 out of 2');
    const share = filterCard().get('[data-test="share-event-filters"]');
    expect(share.attributes('aria-label')).toBe('Share filters');
    expect(share.get('svg').classes()).toContain('lucide-share-filters');
    expect(filterCard().element.contains(sortGroup().element)).toBe(true);
    expect(
      filterCard().get('[data-test="event-additional-filters"]').find('[data-test="event-date-range"]').exists(),
    ).toBe(true);
    expect(filterCard().get('[data-test="event-filter-dates"]').findAll('button')).toHaveLength(3);
    expect(wrapper!.find('[data-test="feed-view-controls"]').exists()).toBe(false);
    expect(sortOptions().every((option) => option.text() === '' && option.find('svg').exists())).toBe(true);
    const download = row.get('button[aria-label="Download calendar"]');
    expect(download.text()).toBe('');
    expect(download.find('svg').exists()).toBe(true);
    expect(row.find('[data-test="feed-overflow"]').exists()).toBe(false);
  });

  it('requests the iCalendar export directly from the download button', async () => {
    await render('editor');
    // Happy DOM follows a Blob anchor as a navigation. Capture the download instead.
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      await filterCard().get('button[aria-label="Download calendar"]').trigger('click');
      await flushPromises();
      expect(click.mock.contexts).toEqual([expect.objectContaining({ download: 'ocharo-fashion-events.ics' })]);
    } finally {
      click.mockRestore();
    }

    const exported = sent.filter((request) => request.url.pathname === `${CATALOG}/events.ics`);
    expect(exported).toHaveLength(1);
    expect(exported[0]!.method).toBe('GET');
    expect(exported[0]!.url.searchParams.get('from')).toBe('2026-10-08');
  });

  it('offers Propose in the filter card when enabled for an editor', async () => {
    await render('editor', undefined, '', true, true);
    const row = () => filterCard().get('[data-test="events-actions"]');
    expect(
      row()
        .findAll('button')
        .some((item) => item.text().trim() === 'Propose an event'),
    ).toBe(true);
    wrapper!.unmount();

    await render('viewer', undefined, '', true, true);
    expect(sortOptions()).toHaveLength(3);
    expect(
      row()
        .findAll('button')
        .some((item) => item.text().trim() === 'Propose an event'),
    ).toBe(false);
  });

  it('offers a viewer sort and calendar download in the filter card', async () => {
    await render('viewer');

    const row = filterCard().get('[data-test="events-actions"]');
    expect(sortOptions()).toHaveLength(3);
    expect(row.find('button[aria-label="Download calendar"]').exists()).toBe(true);
  });

  it('gives the region pills and the kind dropdown their short hover delay and fade', async () => {
    await render('editor');

    const tooltips = wrapper!.getComponent(EventRegionPills).findAllComponents(Tooltip);
    expect(tooltips).toHaveLength(3);
    for (const tooltip of tooltips) {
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
    expect(
      kindOptions()
        .slice(0, 2)
        .map((option) => option.hint?.description),
    ).toEqual([
      'A business fair where brands, makers and buyers meet to sell and source goods.',
      'A fashion show where designers present collections on a catwalk.',
    ]);
    // Only the region and kind facets carry hints: the facets behind Filters stay as the kit sent them.
    expect(facetOf('stage')!.options.some((option) => 'hint' in option)).toBe(false);
    expect(facetOf('city')!.options.some((option) => 'hint' in option)).toBe(false);
  });

  it('greys a region pill with a count of 0 that is not chosen, and keeps it pressable', async () => {
    await render('editor');

    expect(regionPill('International').attributes('data-empty')).toBeDefined();
    expect(regionPill('International').attributes('disabled')).toBeUndefined();
    expect(regionPill('Central Asia').attributes('data-empty')).toBeUndefined();
  });

  it('keeps all kinds in the fixed order even when the server omits zero-count kinds', async () => {
    await render('editor');

    expect(regionOptions().map((option) => option.value)).toEqual(['national', 'central-asia', 'international']);
    // The facets route lists runway before trade-fair: the dropdown stands trade-fair first, as Ocharo's brands sell first.
    expect(facetOf('kind')!.options.map((option) => option.value)).toEqual(['runway', 'trade-fair']);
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
    await openKinds();
    expect(kindRows().map((row) => row.querySelector('.truncate')!.textContent)).toEqual(
      kindOptions().map((option) => option.label),
    );
    expect(facetOf('stage')!.options.map((option) => option.value)).toEqual([
      'candidate',
      'shortlisted',
      'skipped',
      'rejected',
    ]);
  });

  it('selects multiple regions and kinds independently', async () => {
    await render('editor');

    const pills = wrapper!
      .findAll('[data-test="event-region-pills"] button')
      .map((item) => item.attributes('aria-label'));
    expect(pills).toEqual(['National, 1 event', 'Central Asia, 1 event', 'International, 0 events']);
    expect(kindField().attributes('role')).toBe('combobox');
    expect(document.querySelector('[role="listbox"]')).toBeNull();

    await regionPill('National').trigger('click');
    await regionPill('Central Asia').trigger('click');
    await flushPromises();
    expect(regionPill('National').attributes('aria-pressed')).toBe('true');
    expect(regionPill('Central Asia').attributes('aria-pressed')).toBe('true');
    expect(query().regions).toEqual(['national', 'central-asia']);
    expect(lastList().getAll('countries')).toEqual(['UZ', 'KZ', 'KG', 'TJ', 'TM']);

    await toggleKind('Runway show');
    await toggleKind('Trade fair');
    expect(chosenKinds()).toEqual(['Trade fair', 'Runway show']);
    expect(query().kinds).toEqual(['runway', 'trade-fair']);
  });

  it('gives all regions and kinds their icons', async () => {
    await render('editor');

    expect(regionOptions().map((option) => option.icon)).toEqual([
      eventPillIcons.scope!.national,
      eventPillIcons.scope!['central-asia'],
      eventPillIcons.scope!.international,
    ]);
    expect(kindOptions().map((option) => option.icon)).toEqual(
      kindOptions().map((option) => eventPillIcons.kind![option.value]),
    );
    expect(facetOf('stage')!.options.some((option) => 'icon' in option)).toBe(false);
    expect(regionPill('National').find('svg').exists()).toBe(true);
    await openKinds();
    expect(kindRows().every((row) => row.querySelector('svg') !== null)).toBe(true);
  });

  it('shows the selected stage in its dropdown and clears the filter when the stage is deselected', async () => {
    await render('editor', undefined, 'stages=shortlisted');

    expect(filterCard().get('[aria-label="Stage"] [data-test="event-selected-pill"]').text()).toBe('Favorites');
    await filterCard().get('[data-test="event-filters-button"]').trigger('click');
    await flushPromises();
    const expanded = filterCard().get('[data-test="event-additional-filters"]');
    // The "Show skipped and rejected" toggle is left out while a stage is chosen, as the kit has it.
    expect(expanded.findAll('[data-facet]').map((entry) => entry.attributes('data-facet'))).toEqual([
      'stage',
      'city',
      'source',
    ]);

    await expanded.get('button[aria-label="Stage"]').trigger('click', { detail: 1 });
    await flushPromises();
    kindRows()
      .find((row) => row.textContent?.includes('Favorites'))!
      .click();
    await flushPromises();
    expect(query().stages).toBeUndefined();
    expect(lastList().has('stages')).toBe(false);
    expect(filterCard().find('[data-test="event-filter-chips"]').exists()).toBe(false);
  });

  it('writes a chosen kind to the address as kinds and lists the feed with that kind', async () => {
    await render('editor');
    const before = lists().length;
    expect(query().kinds).toBeUndefined();

    await toggleKind('Runway show');
    await flushPromises();

    expect(query().kinds).toEqual(['runway']);
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/events`);
    expect(lists()).toHaveLength(before + 1);
    expect(lastList().getAll('kinds')).toEqual(['runway']);
    expect(facetReads().at(-1)!.url.searchParams.getAll('kinds')).toEqual(['runway']);
    expect(chosenKinds()).toContain('Runway show');
  });

  it('writes the region, the search, the sort and the picks behind Filters under the kit’s keys, and leaves the other keys', async () => {
    await render('editor', undefined, 'tab=x');

    await regionPill('Central Asia').trigger('click');
    await choose({ scope: 'central-asia', kind: ['market', 'runway'], city: ['almaty'], stage: ['shortlisted'] });
    await wrapper!.get('input[aria-label="Search events"]').setValue('silk');
    await pickSort('Posted');

    expect(query()).toEqual({
      tab: 'x',
      regions: 'central-asia',
      kinds: ['market', 'runway'],
      cities: ['almaty'],
      stages: ['shortlisted'],
      q: 'silk',
      sort: 'added',
    });
  });

  it('leaves out of the address what is no choice: no kinds, no search, the default sort and an empty region selection', async () => {
    await render('editor');
    await toggleKind('Runway show');
    await pickSort('Posted');
    expect(query().kinds).toEqual(['runway']);
    expect(query().sort).toBe('added');

    await toggleKind('Runway show');
    await pickSort('Occurring');

    expect(query()).toEqual({});
  });

  it('opens on the filters the address holds and lists the feed with them', async () => {
    await render('editor', undefined, 'regions=central-asia&kinds=trade-fair&cities=almaty&q=silk&sort=harvested');

    expect(regionPill('Central Asia').attributes('aria-pressed')).toBe('true');
    expect(chosenKinds()).toContain('Trade fair');
    expect((wrapper!.get('input[aria-label="Search events"]').element as HTMLInputElement).value).toBe('silk');
    expect(sortValue()).toBe('harvested');
    expect(filterCard().get('[aria-label="City"] [data-test="event-selected-pill"]').text()).toBe('Almaty');
    const read = lastList();
    expect(read.getAll('countries')).toEqual(['KZ', 'KG', 'TJ', 'TM']);
    expect(read.getAll('kinds')).toEqual(['trade-fair']);
    expect(read.getAll('cities')).toEqual(['almaty']);
    expect(read.get('text')).toBe('silk');
    expect(read.get('sort')).toBe('harvested');
  });

  it('uses Occurring for a legacy deadline sort link', async () => {
    await render('editor', undefined, 'sort=deadline');
    expect(sortValue()).toBe('starts');
    expect(lastList().has('sort')).toBe(false);
  });

  it('chooses and clears a date preset under Filters independently of the date sort', async () => {
    await render('editor');
    await filterCard().get('[data-test="event-filters-button"]').trigger('click', { detail: 1 });
    await flushPromises();
    const picker = () => document.querySelector<HTMLButtonElement>('button[aria-label="Date"]')!;
    async function choose(label: string): Promise<void> {
      picker().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      await flushPromises();
      kindRows()
        .find((row) => row.textContent?.trim() === label)!
        .click();
      await flushPromises();
    }

    await choose('Past');
    expect(query().when).toBe('past');
    expect(picker().textContent?.trim()).toBe('Past');
    await pickSort('Harvested');
    expect(query().sort).toBe('harvested');
    expect(query().when).toBe('past');

    await choose('Any');
    expect(query().when).toBeUndefined();
    expect(picker().textContent?.trim()).toBe('Upcoming');
  });

  it('keeps the custom date range as the shared filters open and close', async () => {
    await render('editor', undefined, 'when=custom');
    const toggle = filterCard().get('[data-test="event-filters-button"]');
    const range = () => wrapper!.getComponent(DateRangePicker);
    await toggle.trigger('click', { detail: 1 });
    await flushPromises();
    range().vm.$emit('update:modelValue', {
      start: Temporal.PlainDate.from('2026-11-01'),
      end: Temporal.PlainDate.from('2026-11-30'),
    });
    await flushPromises();
    expect(lastList().get('from')).toBe('2026-11-01');
    expect(lastList().get('to')).toBe('2026-11-30');

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    await toggle.trigger('click');
    expect(range().props('modelValue')?.start.toString()).toBe('2026-11-01');
  });

  it('copies an explicit feed link with the selection, sort, and complete custom date range', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    try {
      await render(
        'editor',
        undefined,
        'kinds=runway&kinds=market&when=custom&from=2026-11-01&to=2026-11-30&sort=added',
      );
      await filterCard().get('[data-test="share-event-filters"]').trigger('click');
      await flushPromises();

      expect(writeText).toHaveBeenCalledOnce();
      const link = new URL(writeText.mock.calls[0]![0]);
      expect(link.pathname).toBe(`/organizations/${ORG}/events`);
      expect(link.searchParams.get('sharedFilters')).toBe('1');
      expect(link.searchParams.getAll('kinds')).toEqual(['runway', 'market']);
      expect(link.searchParams.get('sort')).toBe('added');
      expect(link.searchParams.get('when')).toBe('custom');
      expect(link.searchParams.get('from')).toBe('2026-11-01');
      expect(link.searchParams.get('to')).toBe('2026-11-30');
      expect(lastList().get('from')).toBe('2026-11-01');
    } finally {
      writeText.mockRestore();
    }
  });

  it('keeps an explicit unfiltered share link even if the recipient has saved filters', async () => {
    savedSet = { filters: { kinds: ['runway'] }, updatedAtUtc: at };
    await render('editor', undefined, 'sharedFilters=1&sort=added');
    expect(lastList().getAll('kinds')).toEqual([]);
    expect(sortValue()).toBe('added');
  });

  it('follows the address on back and forward, and reads a region that is none as no region', async () => {
    await render('editor');

    await router.replace({ query: { kinds: 'runway', regions: 'central-asia' } });
    await flushPromises();
    expect(chosenKinds()).toContain('Runway show');
    expect(regionPill('Central Asia').attributes('aria-pressed')).toBe('true');
    expect(lastList().getAll('kinds')).toEqual(['runway']);

    await router.replace({ query: { regions: 'nowhere' } });
    await flushPromises();
    expect(chosenKinds()).not.toContain('Runway show');
    expect(regionPill('Central Asia').attributes('aria-pressed')).toBe('false');
    expect(lastList().has('kinds')).toBe(false);
    expect(lastList().has('countries')).toBe(false);
  });

  it('keeps a search typed with a trailing space as typed while the address holds it trimmed', async () => {
    await render('editor');

    await wrapper!.get('input[aria-label="Search events"]').setValue('silk ');
    await flushPromises();

    expect(query().q).toBe('silk');
    expect((wrapper!.get('input[aria-label="Search events"]').element as HTMLInputElement).value).toBe('silk ');
  });

  it('keeps the filters in the address while an event is open and when it is closed again', async () => {
    await render('editor', undefined, 'kinds=runway');
    await pill('deadlines').trigger('click');
    await flushPromises();

    await wrapper!.get('[data-test="deadline"] a').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/events/${FASHION_WEEK}`);
    expect(query().kinds).toBe('runway');
    // The feed stays mounted behind the event, so the card and its choice are still there when it is closed.
    await wrapper!.get('[data-test="back-to-feed"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/events`);
    expect(query().kinds).toBe('runway');
    expect(chosenKinds()).toContain('Runway show');
  });
});

describe('selected events', () => {
  const panel = () => wrapper!.get('[data-test="event-bulk-actions"]');
  const select = (title: string) => card(title).get('[role="checkbox"]');

  it('selects cards from the top left and forwards their titles in one Telegram draft', async () => {
    await render('editor');
    expect(wrapper!.find('[data-test="event-bulk-actions"]').exists()).toBe(false);
    const first = select('Tashkent Fashion Week');
    expect(first.element.closest('[data-media-card-top="start"]')).not.toBeNull();
    expect(first.attributes('aria-checked')).toBe('false');
    await first.trigger('click');
    await select('Silk Road Trade Fair').trigger('click');
    expect(first.attributes('aria-checked')).toBe('true');
    expect(filterCard().element.nextElementSibling).toBe(panel().element);
    expect(panel().get('[role="status"]').text()).toBe('2 selected');
    const draft = new URL(panel().get('[data-test="forward-selected-events"]').attributes('href')!);
    expect(draft.hostname).toBe('t.me');
    expect(draft.searchParams.get('text')).toContain('Tashkent Fashion Week');
    expect(draft.searchParams.get('text')).toContain('Silk Road Trade Fair');
    expect(draft.searchParams.get('text')).not.toContain('Bring the lookbook');
    expect(wrapper!.getComponent(EventsFeed).emitted('open')).toBeUndefined();
    await panel().get('[data-test="clear-event-selection"]').trigger('click');
    expect(wrapper!.find('[data-test="event-bulk-actions"]').exists()).toBe(false);
  });

  it('hides a tracked and an untracked event, preserving the tracked revision and fields', async () => {
    await render('editor');
    await select('Tashkent Fashion Week').trigger('click');
    await select('Silk Road Trade Fair').trigger('click');
    await panel().get('[data-test="hide-selected-events"]').trigger('click');
    await flushPromises();
    expect(trackingWrites().map(({ body }) => body)).toEqual([
      expect.objectContaining({ stage: 'skipped', expectedRevision: 3, notes: 'Bring the lookbook.' }),
      expect.objectContaining({ stage: 'skipped', expectedRevision: null }),
    ]);
    expect(wrapper!.find('[data-test="event-bulk-actions"]').exists()).toBe(false);
  });

  it('adds the untracked event to Favorites and leaves the selected favorite at its current stage', async () => {
    await render('editor');
    await select('Tashkent Fashion Week').trigger('click');
    await select('Silk Road Trade Fair').trigger('click');
    await panel().get('[data-test="favorite-selected-events"]').trigger('click');
    await flushPromises();
    expect(trackingWrites()).toHaveLength(1);
    expect(trackingWrites()[0]?.url.pathname).toBe(`${CATALOG}/tracking/${SILK_FAIR}`);
    expect(trackingWrites()[0]?.body).toMatchObject({ stage: 'shortlisted' });
  });

  it('retains the conflicted event for retry after a partial batch success', async () => {
    conflictedTrackingId = FASHION_WEEK;
    await render('editor');
    await select('Tashkent Fashion Week').trigger('click');
    await select('Silk Road Trade Fair').trigger('click');
    await panel().get('[data-test="hide-selected-events"]').trigger('click');
    await flushPromises();
    expect(trackingWrites()).toHaveLength(2);
    expect(panel().get('[role="status"]').text()).toBe('1 selected');
    expect(select('Tashkent Fashion Week').attributes('aria-checked')).toBe('true');
    expect(select('Silk Road Trade Fair').attributes('aria-checked')).toBe('false');
  });

  it('lets viewers forward selected events and reserves tracking writes for editors', async () => {
    await render('viewer');
    await select('Silk Road Trade Fair').trigger('click');
    expect(panel().find('[data-test="forward-selected-events"]').exists()).toBe(true);
    expect(panel().find('[data-test="hide-selected-events"]').exists()).toBe(false);
    expect(panel().find('[data-test="favorite-selected-events"]').exists()).toBe(false);
  });
});

/** Waits in real time: the page's timers are the real ones, only the date is faked. */
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const savedWrites = () => savedCalls().filter((item) => item.method === 'PUT');
/** The five keys of a saved set, each empty unless given. */
const filtersOf = (filters: Partial<Record<string, string[]>> = {}) => ({
  regions: [],
  kinds: [],
  stages: [],
  cities: [],
  sources: [],
  ...filters,
});
/** A saved set as the route answers it. */
const savedOf = (filters: Partial<Record<string, string[]>>) => ({ filters: filtersOf(filters), updatedAtUtc: at });

describe('saved filters on the feed', () => {
  it('writes kinds to the address and saves the five keys once, after the pause, when a kind is chosen', async () => {
    await render('editor');
    await toggleKind('Runway show');
    await flushPromises();

    expect(query().kinds).toEqual(['runway']);
    expect(savedWrites()).toEqual([]);
    await pause(savedFiltersDelay + 150);

    expect(savedWrites()).toHaveLength(1);
    expect(savedWrites()[0]!.body).toEqual({ filters: filtersOf({ kinds: ['runway'] }) });
    expect(savedCalls().map((item) => item.method)).toEqual(['GET', 'PUT']);
  });

  it('opens on the saved set when the address has no filter, shows it in the address and the pills, and writes nothing back', async () => {
    savedSet = savedOf({ regions: ['central-asia'], kinds: ['trade-fair'] });
    await render('editor');

    expect(query()).toEqual({ regions: 'central-asia', kinds: ['trade-fair'] });
    expect(regionPill('Central Asia').attributes('aria-pressed')).toBe('true');
    expect(chosenKinds()).toContain('Trade fair');
    expect(lastList().getAll('kinds')).toEqual(['trade-fair']);
    await pause(savedFiltersDelay + 150);

    expect(savedCalls().map((item) => item.method)).toEqual(['GET']);
  });

  it('keeps the search, the date and the sort the address holds when the saved set is applied, and saves none of them', async () => {
    savedSet = savedOf({ kinds: ['runway'] });
    await render('editor', undefined, 'q=silk&sort=added');

    expect(query()).toMatchObject({ q: 'silk', sort: 'added', kinds: ['runway'] });
    await toggleKind('Trade fair');
    await pause(savedFiltersDelay + 150);

    expect(savedWrites()).toHaveLength(1);
    expect(Object.keys((savedWrites()[0]!.body as { filters: object }).filters).sort()).toEqual([
      'cities',
      'kinds',
      'regions',
      'sources',
      'stages',
    ]);
  });

  it('lets an address that holds filters win: the saved set is read but not applied, and nothing is written until the person changes one', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    await render('editor', undefined, 'kinds=runway');
    await pause(savedFiltersDelay + 150);

    expect(chosenKinds()).toContain('Runway show');
    expect(chosenKinds()).not.toContain('Trade fair');
    expect(savedCalls().map((item) => item.method)).toEqual(['GET']);

    await regionPill('Central Asia').trigger('click');
    await pause(savedFiltersDelay + 150);

    expect(savedWrites()).toHaveLength(1);
    expect(savedWrites()[0]!.body).toEqual({ filters: filtersOf({ regions: ['central-asia'], kinds: ['runway'] }) });
  });

  it('shows the same filters after a refresh of the tab, whose address holds them, and asks nothing once they are saved', async () => {
    await render('editor');
    await toggleKind('Runway show');
    await pause(savedFiltersDelay + 150);
    expect(savedSet?.filters.kinds).toEqual(['runway']);
    const refreshed = new URL(router.currentRoute.value.fullPath, 'https://localhost').search.slice(1);
    wrapper!.unmount();
    wrapper = undefined;
    sent = [];

    await render('editor', undefined, refreshed);

    expect(refreshed).toBe('kinds=runway');
    expect(chosenKinds()).toContain('Runway show');
    expect(lastList().getAll('kinds')).toEqual(['runway']);
    expect(wrapper!.find('[data-test="saved-filters-offer"]').exists()).toBe(false);
    await pause(savedFiltersDelay + 150);
    expect(savedWrites()).toEqual([]);
  });

  it('reads nothing before the session may read events', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    await render('editor', undefined, '', false);
    await toggleKind('Runway show');
    await pause(savedFiltersDelay + 150);

    expect(savedCalls()).toEqual([]);
    expect(query().kinds).toEqual(['runway']);
  });

  it('writes the defaults at "Clear all" with a PUT of the empty set and never a DELETE, and clears the address', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    await render('editor');
    expect(query().kinds).toEqual(['trade-fair']);

    await wrapper!.get('[data-filter-summary-clear]').trigger('click');
    await flushPromises();
    await pause(savedFiltersDelay + 150);

    expect(query()).toEqual({});
    expect(savedCalls().map((item) => item.method)).toEqual(['GET', 'PUT']);
    expect(savedWrites()[0]!.body).toEqual({ filters: filtersOf() });
    expect(savedSet?.filters).toEqual(filtersOf());
  });

  it('works on this device and logs one warning for the session when the saved filters fail', async () => {
    savedFails = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await render('editor');

    await toggleKind('Runway show');
    await flushPromises();
    await pause(savedFiltersDelay + 150);
    await toggleKind('Trade fair');
    await pause(savedFiltersDelay + 150);

    expect(query().kinds).toEqual(['runway', 'trade-fair']);
    expect(lastList().getAll('kinds')).toEqual(['runway', 'trade-fair']);
    expect(savedCalls().map((item) => item.method)).toEqual(['GET', 'PUT', 'PUT']);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('the offer to save the filters of a link on the feed', () => {
  const offer = () => wrapper!.find('[data-test="saved-filters-offer"]');
  const saveButton = () => wrapper!.get('[data-test="saved-filters-offer-save"]');
  const declineButton = () => wrapper!.get('[data-test="saved-filters-offer-decline"]');

  it('asks at the top of the filter card, in English, with Save and Not now, for a link whose filters differ from the saved set', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    await render('editor', undefined, 'kinds=runway');

    expect(offer().exists()).toBe(true);
    expect(offer().text()).toContain('These filters came from a link. Save them as your filters?');
    expect(saveButton().text()).toBe('Save');
    expect(declineButton().text()).toBe('Not now');
    // At the top of the card, above the filters.
    expect(filterCard().element.firstElementChild).toBe(offer().element);
    const search = wrapper!.get('input[aria-label="Search events"]').element;
    expect(offer().element.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Asking changes nothing: the link's filters stay and nothing is written.
    expect(chosenKinds()).toContain('Runway show');
    expect(savedWrites()).toEqual([]);
  });

  it('asks when nothing is saved and the address holds filters', async () => {
    await render('editor', undefined, 'regions=central-asia');

    expect(offer().exists()).toBe(true);
  });

  it('does not ask when the link’s filters equal the saved set', async () => {
    savedSet = savedOf({ kinds: ['runway', 'trade-fair'] });
    await render('editor', undefined, 'kinds=trade-fair&kinds=runway');

    expect(offer().exists()).toBe(false);
  });

  it('does not ask for an address with no filters, even with a saved set, nor with only a search or a sort', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    await render('editor');
    expect(offer().exists()).toBe(false);
    wrapper!.unmount();
    wrapper = undefined;

    savedSet = null;
    await render('editor', undefined, 'q=silk&sort=added');
    expect(offer().exists()).toBe(false);
  });

  it('does not ask before the saved read has answered, and asks once it has', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    let release!: () => void;
    savedGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await render('editor', undefined, 'kinds=runway');
    await pause(50);

    expect(offer().exists()).toBe(false);
    expect(chosenKinds()).toContain('Runway show');

    release();
    await flushPromises();
    expect(offer().exists()).toBe(true);
  });

  it('does not ask before the session may read events', async () => {
    await render('editor', undefined, 'kinds=runway', false);

    expect(offer().exists()).toBe(false);
    expect(savedCalls()).toEqual([]);
  });

  it('Save writes the address’s filters once, now, and the notice goes', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    await render('editor', undefined, 'kinds=runway&q=silk');

    await saveButton().trigger('click');
    await flushPromises();

    expect(offer().exists()).toBe(false);
    expect(savedWrites()).toHaveLength(1);
    expect(savedWrites()[0]!.body).toEqual({ filters: filtersOf({ kinds: ['runway'] }) });
    await pause(savedFiltersDelay + 150);
    expect(savedWrites()).toHaveLength(1);
  });

  it('Not now writes nothing, and the next change of any filter writes the whole current set once', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    await render('editor', undefined, 'kinds=runway');

    await declineButton().trigger('click');
    await flushPromises();
    await pause(savedFiltersDelay + 150);

    expect(offer().exists()).toBe(false);
    expect(savedWrites()).toEqual([]);
    expect(savedSet?.filters.kinds).toEqual(['trade-fair']);

    await regionPill('Central Asia').trigger('click');
    await pause(savedFiltersDelay + 150);

    expect(savedWrites()).toHaveLength(1);
    expect(savedWrites()[0]!.body).toEqual({ filters: filtersOf({ regions: ['central-asia'], kinds: ['runway'] }) });
  });

  it('remembers Not now for the tab: a refresh on the same address does not ask again, another set in the address does', async () => {
    savedSet = savedOf({ kinds: ['trade-fair'] });
    await render('editor', undefined, 'kinds=runway');
    await declineButton().trigger('click');
    await flushPromises();
    wrapper!.unmount();
    wrapper = undefined;

    await render('editor', undefined, 'kinds=runway');
    expect(chosenKinds()).toContain('Runway show');
    expect(offer().exists()).toBe(false);
    wrapper!.unmount();
    wrapper = undefined;

    await render('editor', undefined, 'kinds=runway&regions=central-asia');
    expect(offer().exists()).toBe(true);
    expect(savedWrites()).toEqual([]);
  });

  it('is withdrawn when the person changes a filter, which then saves as usual', async () => {
    await render('editor', undefined, 'kinds=runway');
    expect(offer().exists()).toBe(true);

    await regionPill('Central Asia').trigger('click');
    await flushPromises();
    expect(offer().exists()).toBe(false);
    await pause(savedFiltersDelay + 150);

    expect(savedWrites()).toHaveLength(1);
  });
});

/** A confirmed event that ended on 20 September: past, and still to close (OE12). */
const endedItem = () => ({
  event: event(
    FASHION_WEEK,
    { en: 'Tashkent Fashion Week' },
    { city: 'Tashkent', country: 'UZ' },
    { value: '2026-09-20', precision: 'day' },
  ),
  tracking: { ...fashionWeekTracking(), stage: 'confirmed' },
});
const deadlineSummaries = () =>
  sent.filter(
    (item) => item.url.pathname === `${CATALOG}/tracking/summary` && item.url.searchParams.has('deadlineKinds'),
  );
const pill = (name: 'deadlines' | 'past') => wrapper!.find(`[data-pill="${name}"]`);

describe('attention pills between the filter card and the cards', () => {
  it('shows the kit’s deadline pill above the gallery', async () => {
    pastOpen = [endedItem()];
    await render('editor');

    expect(pill('deadlines').text()).toBe('1 deadline in 14 days');
    expect(pill('deadlines').attributes('aria-expanded')).toBe('false');
    expect(pill('past').exists()).toBe(false);
    expect(wrapper!.find('[data-test="attention-panel"]').exists()).toBe(false);
    expect(wrapper!.find('[data-test="deadline"]').exists()).toBe(false);
    expect(wrapper!.find('[data-test="past-open"]').exists()).toBe(false);
    // The pills sit under the filter card and ahead of the cards.
    const toolbar = filterCard().element;
    const pills = wrapper!.get('[data-test="attention-pills"]').element;
    const cards = wrapper!.get('[data-test="event-cards"]').element;
    expect(toolbar.compareDocumentPosition(pills) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pills.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('counts the nearest application deadlines from the summary the feed reads, today as the day', async () => {
    await render('editor');

    expect(deadlineSummaries().length).toBeGreaterThan(0);
    expect(deadlineSummaries()[0]!.url.searchParams.getAll('deadlineKinds')).toEqual(['application']);
    expect(deadlineSummaries()[0]!.url.searchParams.get('today')).toBe('2026-10-08');
  });

  it('unfolds the nearest deadlines on click, each linked to its event page, and folds them again', async () => {
    await render('editor');

    await pill('deadlines').trigger('click');
    await flushPromises();
    expect(pill('deadlines').attributes('aria-expanded')).toBe('true');
    const deadline = wrapper!.get('[data-test="deadline"]');
    expect(deadline.text()).toContain('Tashkent Fashion Week');
    expect(deadline.get('a').attributes('href')).toBe(`/organizations/${ORG}/events/${FASHION_WEEK}`);

    await pill('deadlines').trigger('click');
    expect(pill('deadlines').attributes('aria-expanded')).toBe('false');
    expect(wrapper!.find('[data-test="deadline"]').exists()).toBe(false);
  });

  it('opens an event from a deadline inside the page', async () => {
    await render('editor');
    await pill('deadlines').trigger('click');
    await flushPromises();

    await wrapper!.get('[data-test="deadline"] a').trigger('click');
    await flushPromises();

    expect(wrapper!.find('[data-test="back-to-feed"]').exists()).toBe(true);
    expect(wrapper!.find('article[aria-labelledby="event-detail-title"]').exists()).toBe(true);
  });

  it('shows past events across stages in the gallery', async () => {
    pastOpen = [
      endedItem(),
      {
        event: event(
          SILK_FAIR,
          { en: 'Closed past event' },
          { city: 'Almaty', country: 'KZ' },
          { value: '2026-09-21', precision: 'day' },
        ),
        tracking: { ...fashionWeekTracking(), eventId: SILK_FAIR, stage: 'skipped' },
      },
    ];
    await render('editor', undefined, 'when=past');

    expect(lastList().get('to')).toBe('2026-10-07');
    expect(lastList().has('stages')).toBe(false);
    expect(lastList().has('excludeStages')).toBe(false);
    expect(card('Tashkent Fashion Week').exists()).toBe(true);
    expect(card('Closed past event').exists()).toBe(true);
    expect(pill('past').exists()).toBe(false);
  });

  it('shows no pill when there is no approaching deadline', async () => {
    deadlines = [];
    await render('editor');

    expect(wrapper!.find('[data-test="attention-pills"]').exists()).toBe(false);
    expect(pill('deadlines').exists()).toBe(false);
    expect(pill('past').exists()).toBe(false);
    expect(wrapper!.findAll('[data-test="event-media-card"]')).toHaveLength(2);
  });
});

describe('one event through the fe-events kit', () => {
  it('shows the event’s facts and sources and no tracking section: no stage, priority, notes, fields or history', async () => {
    await render('editor', { view: 'event', eventId: FASHION_WEEK });

    const detail = wrapper!.get('article[aria-labelledby="event-detail-title"]');
    expect(detail.get('#event-detail-title').text()).toBe('Tashkent Fashion Week');
    expect(wrapper!.find('section[aria-labelledby="tracking-form-title"]').exists()).toBe(false);
    for (const selector of [
      '[name="stage"]',
      '[name="priority"]',
      'textarea[name="notes"]',
      '[name="field-cost"]',
      '[data-test="tracking-read-only"]',
      '[data-test="event-field-cost"]',
      '[data-test="event-field-participation"]',
    ])
      expect(wrapper!.find(selector).exists(), selector).toBe(false);
    expect(wrapper!.text()).not.toContain('Bring the lookbook.');
    expect(wrapper!.text()).not.toContain('Stand from 300 USD');
    // The page reads the catalog's event alone: no tracking read, no history, nothing written.
    expect(sent.some((item) => item.url.pathname === `${CATALOG}/events/${FASHION_WEEK}`)).toBe(true);
    expect(sent.some((item) => item.url.pathname.startsWith(`${CATALOG}/tracking/${FASHION_WEEK}`))).toBe(false);
    expect(sent.filter((item) => item.method !== 'GET')).toEqual([]);
  });
});

const workflowWrites = () => sent.filter((item) => item.method === 'PUT' && item.url.pathname === `${MIRROR}/workflow`);

describe('event images through the fe-events kit', () => {
  const SOURCE = 'https://source.example.test/runway.jpg';
  const POSTER = 'https://source.example.test/poster.jpg';
  const COPY = '0197a8a0-1111-7aaa-8bbb-000000000001';
  /** The backend route of one image's stored copy, as the page resolves it against its own origin. */
  const route = (index: number) =>
    new URL(`${CATALOG}/events/${FASHION_WEEK}/images/${index}`, window.location.origin).href;
  /** Sets the runway show's images and lists it again, as a read after Events changed them would. */
  const showImages = (images: object[]) => {
    fashionWeekImages = images;
    listed = [
      { event: fashionWeek(), tracking: fashionWeekTracking() },
      { event: silkFair(), tracking: null },
    ];
  };

  it("shows SCFD's stored copy through the backend route on a card whose image has a fileRef", async () => {
    showImages([{ url: SOURCE, fileRef: COPY }]);
    await render('editor');

    const image = card('Tashkent Fashion Week').get('[data-test="event-image"]');
    expect(image.attributes('src')).toBe(route(0));
    expect(image.attributes('src')).not.toContain(SOURCE);
    expect(image.attributes('src')).not.toContain(COPY);
    expect(image.attributes('referrerpolicy')).toBe('no-referrer');
    expect(image.attributes('loading')).toBe('lazy');
    expect(image.attributes('alt')).toBe('Tashkent Fashion Week');
    expect(card('Tashkent Fashion Week').find('[data-test="event-date-tile"]').exists()).toBe(false);
  });

  it('keeps the date tile on a card whose event has no image', async () => {
    showImages([{ url: SOURCE, fileRef: COPY }]);
    await render('editor');

    const untracked = card('Silk Road Trade Fair');
    expect(untracked.find('[data-test="event-image"]').exists()).toBe(false);
    expect(untracked.find('[data-test="event-date-tile"]').exists()).toBe(true);
  });

  it("keeps the kit's own image, the source link, on a card whose image has no stored copy", async () => {
    showImages([{ url: SOURCE }]);
    await render('editor');

    expect(card('Tashkent Fashion Week').get('[data-test="event-image"]').attributes('src')).toBe(SOURCE);
  });

  it('falls back to the source link, then the date tile, when the stored copy fails to load', async () => {
    showImages([{ url: SOURCE, fileRef: COPY }]);
    await render('editor');

    await card('Tashkent Fashion Week').get('[data-test="event-image"]').trigger('error');
    await flushPromises();

    expect(card('Tashkent Fashion Week').get('[data-test="event-image"]').attributes('src')).toBe(SOURCE);
    await card('Tashkent Fashion Week').get('[data-test="event-image"]').trigger('error');
    await flushPromises();

    expect(card('Tashkent Fashion Week').find('[data-test="event-image"]').exists()).toBe(false);
    expect(card('Tashkent Fashion Week').find('[data-test="event-date-tile"]').exists()).toBe(true);
  });

  it("falls back to the kit's date tile when a source image fails to load, as before", async () => {
    showImages([{ url: SOURCE }]);
    await render('editor');

    await card('Tashkent Fashion Week').get('[data-test="event-image"]').trigger('error');
    await flushPromises();

    expect(card('Tashkent Fashion Week').find('[data-test="event-date-tile"]').exists()).toBe(true);
  });

  it("shows each stored copy in the event's detail through the route of its own place, and a source image as it is", async () => {
    fashionWeekImages = [{ url: POSTER }, { url: SOURCE, fileRef: COPY }];
    await render('editor', { view: 'event', eventId: FASHION_WEEK });

    const sources = wrapper!.findAll('[data-test="event-images"] img').map((image) => image.attributes('src'));
    expect(sources).toEqual([POSTER, route(1)]);
  });
});

describe("Ocharo's workflow in Events", () => {
  it('writes nothing on a visit, whatever the stored workflow holds and whoever visits', async () => {
    const stored = [
      { ...ocharoWorkflowSpec(), revision: 2 },
      {
        stages: ocharoWorkflowSpec().stages.map((stage) => ({
          key: stage.key,
          class: stage.key === 'rejected' ? 'lost' : 'open',
        })),
        defaultStage: 'candidate',
        revision: 2,
      },
      { stages: [{ key: 'candidate' }], defaultStage: 'candidate', revision: 1 },
      { stages: [{ key: 'interested' }], defaultStage: 'interested', revision: 0 },
    ];
    for (const role of ['owner', 'editor', 'viewer'] as const) {
      for (const workflow of stored) {
        storedWorkflow = workflow;
        await render(role);
        wrapper!.unmount();
        await render(role, { view: 'event', eventId: FASHION_WEEK });
        wrapper!.unmount();
        wrapper = undefined;
      }
    }

    expect(workflowWrites()).toEqual([]);
    expect(sent.filter((item) => item.method !== 'GET' && item.method !== 'HEAD')).toEqual([]);
  });

  it("shows Ocharo's stage labels from the spec while Events holds only its default workflow", async () => {
    storedWorkflow = {
      stages: [{ key: 'interested', label: { en: 'Interested' }, class: 'open' }],
      defaultStage: 'interested',
      revision: 0,
    };
    await render('owner');

    const label = (key: string) => ocharoWorkflowSpec().stages.find((stage) => stage.key === key)!.label!.en!;
    expect(facetOf('stage')!.options.map((option) => option.label)).toEqual(
      ['candidate', 'shortlisted', 'skipped', 'rejected'].map(label),
    );
    expect(card('Tashkent Fashion Week').find('[data-test="event-stage"]').exists()).toBe(false);
    expect(workflowWrites()).toEqual([]);
  });
});
