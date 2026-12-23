import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { useRoute } from 'vue-router';
import { DeviceClass } from '@wod-sdk-beta/fe/foundation/device';

import { focusRefetchInterval } from '@/application/common/hooks/UseFocusRefetch';
import { calendarCutNotices } from '@/application/events/hooks/UseEventsCalendar';
import { trackedPageCap } from '@/application/events/ReadTrackedEvents';
import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import EventFilterCard from '@/presentation/events/filters/EventFilterCard.vue';
import CalendarPage from '@/presentation/events/pages/CalendarPage.vue';
import { provideDeviceClass } from './helpers/DeviceClassProvider';
import { stubViewport } from './helpers/EventsApp';
import { eventsRouter } from './helpers/EventsRouter';

const ORG = '11111111-1111-4111-8111-111111111111';
const CALENDAR = `/organizations/${ORG}/calendar`;
const TRACKING = `/api/organizations/${ORG}/events-api/api/events/v1/catalogs/ocharo-fashion/tracking`;
const at = '2026-10-01T00:00:00Z';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A trade fair on `day`, first harvested on 1 October. */
const item = (n: number, day = '2026-10-12') => ({
  event: {
    id: id(n),
    catalog: 'ocharo-fashion',
    facts: { title: { en: `Event ${n}` }, kind: 'trade-fair', starts: { value: day, precision: 'day' } },
    sources: [{ kind: 'scfd', id: `s${n}`, name: 'Afisha', harvestedAtUtc: at, firstSeenAtUtc: at }],
    review: 'published',
    revision: 1,
    createdAtUtc: at,
    updatedAtUtc: at,
  },
  tracking: null,
});
const page = (items: unknown[], nextCursor: string | null = null) => Response.json({ data: { items, nextCursor } });

let wrapper: VueWrapper | undefined;
let router: Awaited<ReturnType<typeof eventsRouter>>;
let reads: URL[] = [];
let answer: (read: number) => Response | Promise<Response>;

beforeEach(() => {
  stubViewport(820);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 8, 10, 0));
  useUiLocale().setUiLocale('en');
  window.sessionStorage.clear();
  forgetSavedFilters();
  reads = [];
  answer = () => page([item(1)]);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input), 'https://localhost');
      if (url.pathname !== TRACKING) return Response.json({ data: null });
      reads.push(url);
      return answer(reads.length);
    }),
  );
});
afterEach(async () => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Shows the page only at its own address, as the app's route table does; an event's address shows nothing. */
const Host = defineComponent({
  setup() {
    const route = useRoute();
    return () => (route.path === CALENDAR ? h(CalendarPage, { organizationId: ORG, canRead: true }) : h('div'));
  },
});
async function render(search = '') {
  router = await eventsRouter(`${CALENDAR}${search}`);
  wrapper = mount(Host, {
    global: { plugins: [router], provide: provideDeviceClass(DeviceClass.Desktop) },
    attachTo: document.body,
  });
  await flushPromises();
}
const title = () => wrapper!.get('[data-test="calendar"] h3').text();
const control = (label: string) => wrapper!.findAll('button').find((button) => button.text() === label)!;
const block = (name: string) => wrapper!.findAll('button').find((button) => button.text().replace('• ', '') === name)!;
const card = () => wrapper!.getComponent(EventFilterCard);
const notice = () => wrapper!.find('[data-test="events-truncated"]');
const query = () => router.currentRoute.value.query;
/** A read the test answers when it chooses. */
function held() {
  let release!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => (release = resolve));
  return { response, release };
}

describe('the calendar place in the address (E4)', () => {
  it('comes back to the same period and view after an event is opened and left', { timeout: 20_000 }, async () => {
    answer = () => page([item(1, '2026-11-09')]);
    await render();

    await wrapper!.get('button[aria-label="Next"]').trigger('click');
    await flushPromises();
    await control('week').trigger('click');
    await flushPromises();
    expect(query()).toEqual({ view: 'week', day: '2026-11-08' });
    const shown = title();

    await block('Event 1').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/events/${id(1)}`);
    expect(query()).toEqual({ view: 'week', day: '2026-11-08' });
    expect(window.history.state).toMatchObject({ eventsOrigin: 'calendar' });

    expect(wrapper!.find('[data-test="calendar"]').exists()).toBe(false);
    router.back();
    await vi.waitFor(() => expect(wrapper!.find('[data-test="calendar"]').exists()).toBe(true), { timeout: 10_000 });

    expect(title()).toBe(shown);
    expect(control('week').attributes('aria-pressed')).toBe('true');
  });

  it('opens on the view and day its address names', async () => {
    await render('?view=day&day=2027-03-15');

    expect(control('day').attributes('aria-pressed')).toBe('true');
    expect(reads[0]!.searchParams.get('from')).toBe('2027-02-22');
    expect(reads[0]!.searchParams.get('to')).toBe('2027-04-14');
  });

  it('prefers the address’s day to the first day of a picked range', async () => {
    await render('?from=2026-10-01&to=2026-12-31&day=2026-12-05');

    expect(title()).toBe('December 2026');
  });

  it('leaves today and the month view out of the address', async () => {
    await render();

    await wrapper!.get('button[aria-label="Next"]').trigger('click');
    await flushPromises();
    await control('Today').trigger('click');
    await flushPromises();

    expect(query()).toEqual({});
  });
});

describe('a read overtaken before the first answer (E8)', () => {
  it('keeps the skeleton until the newer read answers', async () => {
    const first = held();
    const second = held();
    answer = (read) => (read === 1 ? first.response : second.response);
    await render();

    card().vm.$emit('update:dateSort', 'harvested');
    await flushPromises();

    expect(reads).toHaveLength(2);
    expect(wrapper!.find('[data-test="calendar-loading"]').exists()).toBe(true);
    expect(wrapper!.find('[data-test="calendar"]').exists()).toBe(false);

    second.release(page([item(1)]));
    await flushPromises();
    expect(wrapper!.find('[data-test="calendar"]').exists()).toBe(true);
  });
});

describe('a window that holds more than one read takes (E9)', () => {
  it('says so once the cap cuts the read short', async () => {
    let next = 0;
    answer = (read) => {
      const items = Array.from({ length: read > 10 ? 1 : 100 }, () => item(++next));
      return page(items, read > 10 ? null : `cursor-${read}`);
    };
    await render();

    expect(notice().text()).toBe(calendarCutNotices.starts);
  });

  it('says nothing for a window read to its end', async () => {
    await render();

    expect(notice().exists()).toBe(false);
  });

  it('shows no counts of the old window while another loads', async () => {
    const next = held();
    answer = (read) => (read === 1 ? page([item(1)]) : next.response);
    await render();
    expect(card().props('matchCount')).toBe(1);

    await wrapper!.get('button[aria-label="Next"]').trigger('click');
    await flushPromises();

    expect(card().props('matchCount')).toBeUndefined();
    next.release(page([]));
    await flushPromises();
    expect(card().props('matchCount')).toBe(0);
  });

  it('stops paging an old report window after a fixed number of pages', async () => {
    answer = (read) => page([item(read)], read < 50 ? `cursor-${read}` : null);
    await render('?sort=harvested&day=2026-05-10');

    expect(reads).toHaveLength(trackedPageCap);
    expect(notice().exists()).toBe(true);
  });
});

describe('returning to the tab', () => {
  const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
  const focus = async () => {
    window.dispatchEvent(new Event('focus'));
    await flushPromises();
  };

  it('reads again at most once a minute, keeping the events and counts on screen', async () => {
    const next = held();
    answer = (read) => (read === 1 ? page([item(1)]) : next.response);
    await render();

    later(focusRefetchInterval - 1);
    await focus();
    expect(reads).toHaveLength(1);

    later(1);
    await focus();
    await focus();
    expect(reads).toHaveLength(2);
    expect(block('Event 1')).toBeDefined();
    expect(card().props('matchCount')).toBe(1);

    next.release(page([item(1), item(2)]));
    await flushPromises();
    expect(card().props('matchCount')).toBe(2);
  });

  it('reads nothing while the tab stays hidden', async () => {
    await render();
    later(focusRefetchInterval);
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();

    expect(reads).toHaveLength(1);
    state.mockRestore();
  });
});
