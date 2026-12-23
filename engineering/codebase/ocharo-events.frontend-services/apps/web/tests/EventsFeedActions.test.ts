import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceClass } from '@wod-sdk-beta/fe/foundation/device';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { focusRefetchInterval } from '@/application/common/hooks/UseFocusRefetch';
import type { EventsAccess, EventsWorkspace } from '@/application/events/hooks/UseEventsAccess';
import { feedFileCutNotice } from '@/application/events/hooks/UseFeedDownload';
import { trackedPageCap } from '@/application/events/ReadTrackedEvents';
import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { type EventsLocation } from '@/domain/common/EventsAddresses';
import { eventsOriginState } from '@/domain/events/models/Events';
import EventsPage from '@/presentation/events/pages/EventsPage.vue';
import { provideDeviceClass } from './helpers/DeviceClassProvider';
import { stubViewport } from './helpers/EventsApp';
import { eventsRouter } from './helpers/EventsRouter';

const ORG = '11111111-1111-4111-8111-111111111111';
const SHOW = '22222222-2222-4222-8222-222222222222';
const FAIR = '33333333-3333-4333-8333-333333333333';
const ENDED = '44444444-4444-4444-8444-444444444444';
const FEED = `/organizations/${ORG}/events`;
const CALENDAR = `/organizations/${ORG}/calendar`;
const CATALOG = `/api/organizations/${ORG}/events-api/api/events/v1/catalogs/ocharo-fashion`;
const SAVED = `/api/organizations/${ORG}/me/events-filters`;
const at = '2026-10-01T00:00:00Z';

interface Item {
  event: Record<string, unknown> & {
    id: string;
    facts: Record<string, unknown> & { place: { city: string; country: string } };
    revision: number;
  };
  tracking: { stage: string; revision: number } | null;
}
const item = (id: string, title: string, city: string, day: string, stage: string | null): Item => ({
  event: {
    id,
    catalog: 'ocharo-fashion',
    facts: {
      title: { en: title },
      kind: 'trade-fair',
      place: { city, country: 'UZ' },
      starts: { value: day, precision: 'day' },
    },
    review: 'published',
    sources: [],
    revision: 1,
    createdAtUtc: at,
    updatedAtUtc: at,
  },
  tracking: stage
    ? Object.assign(
        { id: `tracking-${id}`, eventId: id, stage, priority: 'normal', notes: 'Stand 14.', references: [] },
        { revision: 3, createdAtUtc: at, updatedAtUtc: at },
      )
    : null,
});
const show = (stage: string | null = 'shortlisted') => item(SHOW, 'Fashion Week', 'Tashkent', '2026-10-12', stage);
const fair = () => item(FAIR, 'Silk Fair', 'Samarkand', '2026-11-03', null);
const ended = () => item(ENDED, 'Textile Expo', 'Tashkent', '2026-09-20', 'confirmed');

let listed: Item[] = [];
let pastOpen: Item[] = [];
/** Whether every list page names another after it. */
let endless = false;
let sent: { method: string; url: URL; body: unknown }[] = [];
let wrapper: VueWrapper | undefined;
let router: Awaited<ReturnType<typeof eventsRouter>>;

const ok = (data: unknown) => Response.json({ data });
function listTracking(url: URL): Response {
  const params = url.searchParams;
  const stages = params.getAll('stages');
  const cities = params.getAll('cities');
  const past = params.has('to') && !params.has('from');
  const items = (past ? pastOpen : listed).filter(
    (entry) =>
      (!stages.length || stages.includes(entry.tracking?.stage ?? 'candidate')) &&
      (!cities.length || cities.includes(entry.event.facts.place.city.toLowerCase())),
  );
  return ok({ items, nextCursor: endless ? 'more' : null });
}
function write(url: URL, body: { stage: string; expectedRevision: number | null }): Response {
  const eventId = url.pathname.split('/').pop()!;
  const tracking = {
    id: `tracking-${eventId}`,
    eventId,
    priority: 'normal',
    ...body,
    revision: (body.expectedRevision ?? 0) + 1,
    createdAtUtc: at,
    updatedAtUtc: at,
  };
  const move = (entry: Item) => (entry.event.id === eventId ? { ...entry, tracking } : entry);
  listed = listed.map(move);
  pastOpen = pastOpen.map(move);
  return ok(tracking);
}
function answer(method: string, url: URL, body: unknown): Response {
  const path = url.pathname;
  if (path === SAVED) return ok(null);
  if (path === `${CATALOG}/tracking/facets`) {
    const none = { countries: [], cities: [], kinds: [], stages: [], priorities: [], sources: [] };
    return ok({ ...none, total: listed.length, openDeadline: { before: '2026-11-07', count: 0 } });
  }
  if (path === `${CATALOG}/tracking/summary`) return ok({ byStage: {}, untracked: 0, upcomingDeadlines: [] });
  if (path === `${CATALOG}/tracking`) return listTracking(url);
  if (path.startsWith(`${CATALOG}/tracking/`) && method === 'PUT') return write(url, body as never);
  if (path === `${CATALOG}/events/${SHOW}`) return ok(show().event);
  return Response.json({ title: 'Not found' }, { status: 404 });
}

beforeEach(() => {
  stubViewport(820);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 8, 10, 0));
  useUiLocale().setUiLocale('en');
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
  forgetSavedFilters();
  listed = [show(), fair()];
  pastOpen = [];
  endless = false;
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = new URL(request ? request.url : String(input), 'https://localhost');
      const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
      const text = request ? await request.clone().text() : typeof init?.body === 'string' ? init.body : '';
      const body: unknown = text ? JSON.parse(text) : undefined;
      sent.push({ method, url, body });
      return answer(method, url, body);
    }),
  );
});
afterEach(async () => {
  resolveConfirmation(false);
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function mountPage(initialLocation: EventsLocation = { view: 'feed', eventId: null }) {
  const workspace = {
    organization: ref({ id: ORG, name: 'Ocharo' }),
    canRead: ref(true),
    canEdit: computed(() => true),
    canAdmin: computed(() => false),
  };
  wrapper = mount(EventsPage, {
    props: {
      access: { busy: ref(false) } as unknown as EventsAccess,
      workspace: workspace as unknown as EventsWorkspace,
      initialLocation,
    },
    global: { plugins: [router], provide: provideDeviceClass(DeviceClass.Desktop) },
    attachTo: document.body,
  });
  await flushPromises();
}
async function render(search = '') {
  router = await eventsRouter(`${FEED}${search}`);
  await mountPage();
}

const reads = (suffix: string) => sent.filter((call) => call.url.pathname === `${CATALOG}/${suffix}`);
const listReads = () => reads('tracking').filter((call) => !call.url.searchParams.has('stages'));
const writes = () => sent.filter((call) => call.method === 'PUT' && call.url.pathname.startsWith(`${CATALOG}/`));
const written = () => writes().map((call) => call.body as { stage: string; expectedRevision: number | null });
const cards = () => wrapper!.findAll('[data-test="event-media-card"]');
const card = (title: string) => cards().find((entry) => entry.text().includes(title))!;
const select = (title: string) => card(title).get('[role="checkbox"]').trigger('click');
const hide = async () => {
  await wrapper!.get('[data-test="hide-selected-events"]').trigger('click');
  await flushPromises();
};
const undoButton = () => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Undo');
const pastPill = () => wrapper!.find('[data-pill="past"]');
const notice = () => wrapper!.find('[data-test="events-truncated"]');
const download = async () => {
  await wrapper!.get('button[aria-label="Download calendar"]').trigger('click');
  await flushPromises();
};
/** Captures the file a download hands the browser. */
function captureDownload(): () => Promise<string> {
  const create = vi.spyOn(URL, 'createObjectURL');
  // Happy DOM follows a Blob anchor as a navigation.
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  return () => (create.mock.calls.at(-1)![0] as Blob).text();
}

describe('the Feed’s calendar download (E2)', () => {
  it('holds the events the Feed’s filters list, read with those filters, and asks no export route', async () => {
    const file = captureDownload();
    await render('?cities=samarkand');

    await download();

    const calendar = await file();
    expect(calendar).toContain(FAIR);
    expect(calendar).not.toContain(SHOW);
    expect(listReads().at(-1)!.url.searchParams.getAll('cities')).toEqual(['samarkand']);
    expect(reads('events.ics')).toEqual([]);
    expect(notice().exists()).toBe(false);
  });

  it('says so when a cap cut the file short, until the filters change', async () => {
    captureDownload();
    await render();
    endless = true;
    const before = reads('tracking').length;

    await download();

    expect(reads('tracking')).toHaveLength(before + trackedPageCap);
    expect(notice().text()).toBe(feedFileCutNotice);
    await wrapper!.get('input[aria-label="Search events"]').setValue('silk');
    await vi.waitFor(() => expect(notice().exists()).toBe(false), { timeout: 10_000 });
  });
});

describe('past events to close on the Feed (E3)', () => {
  it('shows the pill for an ended event Ocharo was pursuing and closes it as Attended with one write', async () => {
    pastOpen = [ended()];
    await render();
    expect(pastPill().text()).toBe('1 past to close');

    await pastPill().trigger('click');
    await wrapper!.get('[data-test="past-open-attended"]').trigger('click');
    await flushPromises();

    expect(written()).toEqual([expect.objectContaining({ stage: 'attended', expectedRevision: 3 })]);
    expect(pastPill().exists()).toBe(false);
  });
});

describe('the way back from an event (E4, E10)', () => {
  const back = () => wrapper!.get('[data-test="back-to-feed"]');

  it('goes back in history to the Feed it was opened from, adding no entry', async () => {
    await render('?kinds=trade-fair');
    await card('Fashion Week').get('a').trigger('click');
    await flushPromises();
    expect(window.history.state).toMatchObject({ eventsOrigin: 'feed' });
    const entries = window.history.length;
    expect(back().text()).toBe('← All events');

    await back().trigger('click');
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(FEED), { timeout: 10_000 });

    expect(window.history.length).toBe(entries);
    expect(window.history.state.forward).toContain(`/events/${SHOW}`);
    expect(router.currentRoute.value.query).toEqual({ kinds: 'trade-fair' });
  });

  it('goes back to the Calendar an event was opened from', async () => {
    router = await eventsRouter(`${CALENDAR}?view=week&day=2026-11-08`);
    await router.push({
      path: `${FEED}/${SHOW}`,
      query: router.currentRoute.value.query,
      state: eventsOriginState('calendar'),
    });
    await mountPage({ view: 'event', eventId: SHOW });
    expect(back().text()).toBe('← Calendar');

    await back().trigger('click');
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(CALENDAR), { timeout: 10_000 });

    expect(router.currentRoute.value.query).toEqual({ view: 'week', day: '2026-11-08' });
    expect(window.history.state.forward).toContain(`/events/${SHOW}`);
  });

  it('opens the Calendar with the event’s query when the entry before is another page', async () => {
    router = await eventsRouter('/elsewhere');
    await router.push({ path: `${FEED}/${SHOW}`, query: { view: 'day' }, state: eventsOriginState('calendar') });
    await mountPage({ view: 'event', eventId: SHOW });

    await back().trigger('click');
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(CALENDAR), { timeout: 10_000 });

    expect(router.currentRoute.value.query).toEqual({ view: 'day' });
    expect(window.history.state.back).toContain(`/events/${SHOW}`);
  });
});

describe('an event opened by its own address', () => {
  it('reads nothing for the Feed until the Feed is shown', async () => {
    router = await eventsRouter(`${FEED}/${SHOW}`);
    await mountPage({ view: 'event', eventId: SHOW });

    expect(reads('tracking')).toEqual([]);
    expect(reads('tracking/facets')).toEqual([]);
    expect(reads('tracking/summary')).toEqual([]);
    expect(sent.filter((call) => call.url.pathname === SAVED)).toEqual([]);

    await wrapper!.get('[data-test="back-to-feed"]').trigger('click');
    await flushPromises();
    expect(cards()).toHaveLength(2);
    expect(reads('tracking/facets').length).toBeGreaterThan(0);
    expect(sent.filter((call) => call.url.pathname === SAVED)).toHaveLength(1);
  });
});

describe('bulk Hide', () => {
  it.each(['applied', 'confirmed'])('asks before it moves an %s event to Skipped', async (stage) => {
    listed = [show(stage), fair()];
    await render();
    await select('Fashion Week');

    await hide();
    expect(confirmation.value?.title).toBe('Hide these events?');
    expect(writes()).toEqual([]);
    resolveConfirmation(false);
    await flushPromises();
    expect(writes()).toEqual([]);

    await hide();
    resolveConfirmation(true);
    await flushPromises();
    expect(written()).toEqual([expect.objectContaining({ stage: 'skipped', expectedRevision: 3 })]);
  });

  it('undoes the Hide by writing each event’s earlier stage back', async () => {
    await render();
    await select('Fashion Week');
    await select('Silk Fair');
    await hide();
    expect(confirmation.value).toBeNull();
    expect(document.body.textContent).toContain('2 events moved to Skipped');

    undoButton()!.click();
    await flushPromises();

    expect(written().slice(2)).toEqual([
      expect.objectContaining({ stage: 'shortlisted', expectedRevision: 4, notes: 'Stand 14.' }),
      expect.objectContaining({ stage: 'candidate', expectedRevision: 1 }),
    ]);
  });

  it('writes the earlier stage back for an event the Feed’s filters have dropped', async () => {
    await render('?stages=shortlisted');
    await select('Fashion Week');
    await hide();
    expect(cards()).toHaveLength(0);

    undoButton()!.click();
    await flushPromises();

    expect(written()[1]).toMatchObject({ stage: 'shortlisted', expectedRevision: 4 });
    expect(cards()).toHaveLength(1);
  });
});

describe('returning to the Feed’s tab', () => {
  const later = () => vi.setSystemTime(Date.now() + focusRefetchInterval);
  const focus = async () => {
    window.dispatchEvent(new Event('focus'));
    await flushPromises();
  };
  const added = () => item(ENDED, 'New Market', 'Tashkent', '2026-10-20', null);

  it('keeps the Feed as it is when nothing changed', async () => {
    await render();
    later();
    const before = { list: listReads().length, summary: reads('tracking/summary').length };

    await focus();

    expect(listReads()).toHaveLength(before.list + 1);
    expect(reads('tracking/summary')).toHaveLength(before.summary);
  });

  it('keeps the Feed after a star, whose write it shows already', async () => {
    await render();
    await card('Silk Fair').get('[data-test="event-favorite"]').trigger('click');
    await flushPromises();
    later();
    const before = reads('tracking/summary').length;

    await focus();

    expect(reads('tracking/summary')).toHaveLength(before);
  });

  it('starts the Feed over once there is something new, at most once a minute', async () => {
    await render();
    listed = [...listed, added()];

    await focus();
    expect(cards()).toHaveLength(2);

    later();
    await focus();
    expect(cards()).toHaveLength(3);
  });

  it('reads the events past to close again', async () => {
    await render();
    pastOpen = [ended()];
    later();

    await focus();

    expect(pastPill().text()).toBe('1 past to close');
  });

  it('does not start the Feed over under a selection', async () => {
    await render();
    await select('Silk Fair');
    listed = [...listed, added()];
    later();

    await focus();

    expect(cards()).toHaveLength(2);
  });

  it('does not start the Feed over under a card the keyboard stands on', async () => {
    await render();
    listed = [...listed, added()];
    const link = card('Silk Fair').get('a').element as HTMLAnchorElement;
    link.focus();
    later();

    await focus();
    expect(cards()).toHaveLength(2);

    link.blur();
    later();
    await focus();
    expect(cards()).toHaveLength(3);
  });

  it('does not start the Feed over once it is scrolled', async () => {
    await render();
    listed = [...listed, added()];
    vi.spyOn(wrapper!.get('[data-test="events-feed"]').element, 'getBoundingClientRect').mockReturnValue({
      top: -400,
    } as DOMRect);
    later();

    await focus();

    expect(cards()).toHaveLength(2);
  });
});
