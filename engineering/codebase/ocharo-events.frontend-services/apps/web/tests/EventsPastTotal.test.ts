import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';

import { EventsServer, FeedPath, openEvents, served } from './helpers/EventsServer';

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 8, 10));
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  // Ten upcoming events, two of them within three months, and nine that are over.
  server.events = [
    ...Array.from({ length: 2 }, (_, n) => served(n + 1, `Soon ${n}`, `2027-01-0${n + 1}`)),
    ...Array.from({ length: 8 }, (_, n) => served(n + 3, `Later ${n}`, `2027-03-0${n + 1}`)),
    ...Array.from({ length: 9 }, (_, n) => served(n + 11, `Past ${n}`, `2026-0${n + 1}-11`)),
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

const count = () => app!.wrapper.get('[data-filter-summary-count] > span > span').text();

describe('the count over a date range', () => {
  it.each([
    ['', '10 out of 10'],
    ['?when=today', '0 out of 10'],
    ['?when=next3Months', '2 out of 10'],
    ['?when=custom&from=2027-01-01&to=2027-01-31', '2 out of 10'],
  ])('counts "%s" among the upcoming events: %s', async (search, expected) => {
    app = await openEvents(`${FeedPath}${search}`);

    expect(count()).toBe(expected);
  });

  it.each([
    ['?when=past', '9'],
    ['?when=thisMonth', '0'],
    ['?when=thisYear', '9'],
    ['?when=custom&from=2026-01-01&to=2027-12-31', '19'],
  ])('has no total for "%s", which reaches into the past: %s', async (search, expected) => {
    app = await openEvents(`${FeedPath}${search}`);

    expect(count()).toBe(expected);
  });
});
