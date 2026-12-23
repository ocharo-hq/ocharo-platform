import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { savedFiltersDelay } from '@/application/events/hooks/UseSavedFilters';

import { OrganizationId } from './helpers/EventsApp';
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

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.events = [served(1, 'Alpha', '2027-02-10'), served(2, 'Beta', '2027-02-11', null, { kind: 'runway' })];
  server.saved = savedSet({ kinds: ['runway'] });
  server.install();
});
afterEach(async () => {
  app?.wrapper.unmount();
  app = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
});

describe('a page opened again on a slow network', () => {
  it.each([
    ['the Feed', FeedPath],
    ['the Calendar', CalendarPath],
  ])('shows the set the tab holds in %s and its address before the read answers', async (_, path) => {
    app = await openEvents(path);
    await app.router.push(`/organizations/${OrganizationId}/reminders`);
    const read = gate();
    server.intercept = async ({ method, url }) => {
      if (method === 'GET' && url.pathname === SavedPath) await read.opened;
    };

    await app.router.push(path);
    await settle(60);
    expect(app.router.currentRoute.value.fullPath).toBe(`${path}?kinds=runway`);

    await app.wrapper.get('[data-test="event-region-pills"] button[aria-label^="National"]').trigger('click');
    await settle(savedFiltersDelay + 300);
    read.open();
    await settle(60);

    expect(server.saved).toEqual(savedSet({ kinds: ['runway'], regions: ['national'] }));
  });
});
