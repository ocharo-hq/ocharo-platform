import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';

import {
  CalendarPath,
  EventsServer,
  FeedPath,
  gate,
  openEvents,
  refusal,
  served,
  settle,
} from './helpers/EventsServer';

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.events = [served(1, 'Alpha', '2027-02-10', 'shortlisted'), served(2, 'Beta', '2027-03-20')];
  server.install();
});
afterEach(async () => {
  app?.wrapper.unmount();
  app = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = async (path: string) => {
  app = await openEvents(path);
  await settle(200);
};
const calendar = () => app!.wrapper.get('[data-test="calendar"]');
const notice = () => app!.wrapper.find('[data-test="events-truncated"]');
const download = () => app!.wrapper.get('[data-test="download-calendar"]');
const outage = (path: string) => () => {
  server.intercept = ({ url }) => (url.pathname.endsWith(path) ? refusal(502) : undefined);
};

describe('a month that did not load', () => {
  it('downloads nothing in its place until a read answers', async () => {
    const file = vi.spyOn(URL, 'createObjectURL');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await open(`${CalendarPath}?day=2027-02-10`);
    outage('/tracking')();
    await app!.wrapper.get('button[aria-label="Next"]').trigger('click');
    await settle(60);

    expect(download().attributes('disabled')).toBeDefined();
    await download().trigger('click');
    expect(file).not.toHaveBeenCalled();

    server.intercept = () => {};
    await app!.wrapper
      .findAll('main button')
      .find((button) => button.text() === 'Reload')!
      .trigger('click');
    await settle(60);
    await download().trigger('click');
    const text = await (file.mock.calls.at(-1)![0] as Blob).text();
    expect(text).toContain('SUMMARY:Beta');
    expect(text).not.toContain('SUMMARY:Alpha');
  });
});

describe('a period that holds more events than one read takes', () => {
  const crowd = (count: number, publishedAtUtc = '2026-12-20T08:00:00Z') =>
    Array.from({ length: count }, (_, index) =>
      served(1000 + index, `N${index}`, '2027-02-10', null, { publishedAtUtc }),
    );

  it('names a shorter date range by event date, and that range reaches the rest', { timeout: 60_000 }, async () => {
    server.events = [...crowd(1050), served(5, 'Late Runway', '2027-02-27', null, { kind: 'runway' })];
    await open(`${CalendarPath}?day=2027-02-10&view=agenda`);
    expect(notice().text()).toBe(
      'This period holds more events than the calendar loads. Choose a shorter date range to see the rest.',
    );

    await app!.router.push(`${CalendarPath}?day=2027-02-25&view=agenda&from=2027-02-25&to=2027-02-28`);
    await settle(300);

    expect(notice().exists()).toBe(false);
    expect(calendar().text()).toContain('Late Runway');
  });

  it('promises no way to the rest by posting date, where the newest are read first', { timeout: 60_000 }, async () => {
    server.events = [
      ...crowd(2100),
      served(5, 'Old Post', '2027-05-06', null, { publishedAtUtc: '2026-06-10T08:00:00Z' }),
    ];
    await open(`${CalendarPath}?sort=added&day=2026-06-10`);
    await settle(600);

    expect(notice().text()).toBe(
      'Some events of this period are missing: the calendar reads the newest first and stops before it reaches them all.',
    );
  });
});

describe('coming back to the calendar', () => {
  it('stands as tall as it was left while it loads, so the scroll position has somewhere to land', async () => {
    await open(`${CalendarPath}?view=agenda&day=2027-02-10`);
    vi.spyOn(calendar().element as HTMLElement, 'offsetHeight', 'get').mockReturnValue(4000);
    const block = [...calendar().element.querySelectorAll('button')].find((entry) =>
      entry.textContent?.includes('Alpha'),
    )!;
    block.click();
    // The event page's code loads on its first opening, which a busy machine takes long over.
    await vi.waitFor(() => app!.wrapper.get('[data-test="back-to-feed"]'), { timeout: 30_000 });
    await settle(60);
    const held = gate();
    server.intercept = async ({ url }) => {
      if (url.pathname.endsWith('/tracking')) await held.opened;
    };

    await app!.wrapper.get('[data-test="back-to-feed"]').trigger('click');
    await settle(60);

    const loading = app!.wrapper.get('[data-test="calendar-loading"]');
    expect((loading.element as HTMLElement).style.minHeight).toBe('4000px');
  });
});

describe('an outage of the Events service', () => {
  it.each([
    ['the Feed', FeedPath],
    ['an event', `${FeedPath}/00000000-0000-4000-8000-000000000001`],
    ['the Calendar', CalendarPath],
  ])('reads as one on %s, with no request to sign in again', async (_place, path) => {
    server.intercept = ({ url }) => (url.pathname.includes('/events-api/') ? refusal(502) : undefined);
    await open(path);

    expect(app!.wrapper.get('main').text()).toContain('The Events service is not answering. Try again shortly.');
    expect(document.body.textContent).not.toContain('Sign in');
  });

  it.each([
    ['the Feed', FeedPath],
    ['the Calendar', CalendarPath],
  ])('leaves no count waiting on %s, and counts again once the service answers', async (_place, path) => {
    server.intercept = ({ url }) => (url.pathname.includes('/events-api/') ? refusal(502) : undefined);
    await open(path);
    const count = () => app!.wrapper.get('[data-filter-summary-count]');
    expect(count().attributes('aria-busy')).toBeUndefined();
    expect(count().text()).toContain('—');

    server.intercept = () => {};
    await app!.wrapper
      .findAll('main button')
      .find((button) => button.text() === 'Reload')!
      .trigger('click');
    await settle(60);

    expect(count().text()).toMatch(/\d out of \d/);
  });
});
