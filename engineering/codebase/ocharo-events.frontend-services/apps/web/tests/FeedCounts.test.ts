import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { focusRefetchInterval } from '@/application/common/hooks/UseFocusRefetch';
import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';

import { EventsServer, FeedPath, openEvents, refusal, served, settle, type Call } from './helpers/EventsServer';

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.events = [
    served(1, 'Alpha', '2027-02-01', null, { kind: 'runway' }),
    served(2, 'Beta', '2027-02-02'),
    served(3, 'Gamma', '2027-02-03'),
  ];
  server.install();
});
afterEach(async () => {
  app?.wrapper.unmount();
  app = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const counting = (call: Call) => call.url.pathname.endsWith('/tracking/facets');
const refuseCounts = () => (server.intercept = (call) => (counting(call) ? refusal(502) : undefined));
const summary = () => app!.wrapper.get('[data-test="event-filter-summary"]').text();
/** The reads of the Feed's deadline summary: one on opening, and one each time the Feed starts over. */
const feedStarts = () => server.calls.filter((call) => call.url.pathname.endsWith('/tracking/summary')).length;
const returnToTab = async () => {
  vi.setSystemTime(Date.now() + focusRefetchInterval);
  window.dispatchEvent(new Event('focus'));
  await settle(60);
};

/** Opens the Feed with its list read and its counts refused, then lets the counts answer again. */
async function openWithoutCounts() {
  refuseCounts();
  app = await openEvents(FeedPath);
  expect(summary()).toContain('—');
  server.intercept = () => {};
}

describe('counts that failed to load', () => {
  it('are read again on the return to the tab, without starting the Feed over', async () => {
    await openWithoutCounts();
    const starts = feedStarts();

    await returnToTab();

    expect(summary()).not.toContain('—');
    expect(feedStarts()).toBe(starts);
  });

  it('are read again under a selection, which stays', async () => {
    await openWithoutCounts();
    await app!.wrapper.get('[data-test="select-event"]').trigger('click');

    await returnToTab();

    expect(summary()).not.toContain('—');
    expect(app!.wrapper.get('[data-test="event-bulk-actions"]').text()).toContain('1 selected');
  });

  it('replace the ones kept from an earlier filter, without starting the Feed over', async () => {
    app = await openEvents(FeedPath);
    refuseCounts();
    await app.router.push(`${FeedPath}?kinds=runway`);
    await settle(60);
    // The kit keeps the numbers of the unfiltered Feed when a later read fails.
    expect(summary()).toContain('3 out of 3');
    // The counts of the unfiltered Feed answer last.
    server.intercept = async (call) => {
      if (counting(call) && !call.url.searchParams.has('kinds')) await new Promise((done) => setTimeout(done, 15));
    };
    const starts = feedStarts();

    await returnToTab();

    expect(summary()).toContain('1 out of 3');
    expect(feedStarts()).toBe(starts);
  });

  it('are read again after Reload, when the list failed too', async () => {
    server.intercept = (call) => (/\/(facets|tracking)$/.test(call.url.pathname) ? refusal(502) : undefined);
    app = await openEvents(FeedPath);
    expect(summary()).toContain('—');
    server.intercept = () => {};

    [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === 'Reload')!.click();
    await settle(60);

    expect(summary()).not.toContain('—');
  });
});
