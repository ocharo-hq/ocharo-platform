import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { savedFiltersDelay } from '@/application/events/hooks/UseSavedFilters';

import {
  CalendarPath,
  EventsServer,
  FeedPath,
  gate,
  openEvents,
  SavedPath,
  savedSet,
  served,
  settle,
} from './helpers/EventsServer';

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;
let read: ReturnType<typeof gate>;

const saved = savedSet({ kinds: ['runway'], cities: ['tashkent'] });

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.events = [served(1, 'Alpha', '2027-02-10'), served(2, 'Beta', '2027-02-11', null, { kind: 'runway' })];
  server.saved = saved;
  read = gate();
  server.intercept = async ({ method, url }) => {
    if (method === 'GET' && url.pathname === SavedPath) await read.opened;
  };
  server.install();
});
afterEach(async () => {
  app?.wrapper.unmount();
  app = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
});

const query = () => app!.router.currentRoute.value.query;
const pill = (label: string) => app!.wrapper.get(`[data-test="event-region-pills"] button[aria-label^="${label}"]`);
const pick = async (label: string) => {
  await pill(label).trigger('click');
  await settle();
};
const answer = async () => {
  read.open();
  await settle(60);
};
const pause = () => settle(savedFiltersDelay + 300);

describe.each([
  ['the Feed', FeedPath],
  ['the Calendar', CalendarPath],
])('a pick on %s of a new tab while the first read is out', (_, path) => {
  it('shows at once and is laid over the stored set once that is read', async () => {
    app = await openEvents(path);

    await pick('National');
    await pause();
    expect(pill('National').attributes('aria-pressed')).toBe('true');
    expect(server.savedWrites()).toEqual([]);
    await answer();

    expect(query()).toEqual({ regions: 'national', kinds: ['runway'], cities: ['tashkent'] });
    expect(server.savedWrites()).toEqual([{ ...saved, regions: ['national'] }]);
  });

  it('is laid over the set another device saved meanwhile', async () => {
    app = await openEvents(path);
    await pick('National');

    server.saved = savedSet({ kinds: ['market'], stages: ['shortlisted'] });
    await answer();
    await pause();

    expect(server.saved).toEqual(savedSet({ regions: ['national'], kinds: ['market'], stages: ['shortlisted'] }));
  });

  it('clears all at "Clear all"', async () => {
    app = await openEvents(path);
    await pick('National');

    await app.wrapper.get('[data-filter-summary-clear]').trigger('click');
    await pause();
    expect(server.savedWrites()).toEqual([]);
    await answer();

    expect(server.saved).toEqual(savedSet());
    expect(query()).toEqual({});
  });
});
