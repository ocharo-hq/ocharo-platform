import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { savedFiltersDelay } from '@/application/events/hooks/UseSavedFilters';

import {
  eventId,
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
  server.events = [
    served(1, 'Alpha', '2027-02-10'),
    served(2, 'Beta', '2027-02-11', 'shortlisted', { kind: 'runway' }),
  ];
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

const open = async (path: string) => (app = await openEvents(path));
const address = () => app!.router.currentRoute.value.fullPath;
const titles = () => app!.wrapper.findAll('[data-test="event-media-card"] h3').map((title) => title.text());
const allEvents = async () => {
  await app!.wrapper.get('[data-test="back-to-feed"]').trigger('click');
  await settle(200);
};
const pill = (label: string) => app!.wrapper.get(`[data-test="event-region-pills"] button[aria-label^="${label}"]`);
/** Waits past the pause a change is saved after. */
const saved = () => settle(savedFiltersDelay + 300);

describe('the saved filters on the way back from an event', () => {
  it('survive an event opened by its bare address, the Feed after it and the browser’s Back', async () => {
    await open(`${FeedPath}/${eventId(1)}`);
    await allEvents();
    expect(address()).toBe(`${FeedPath}?kinds=runway`);

    app!.router.back();
    await saved();
    expect(address()).toBe(`${FeedPath}/${eventId(1)}`);
    expect(server.savedWrites()).toEqual([]);

    app!.router.forward();
    await saved();
    expect(address()).toBe(`${FeedPath}?kinds=runway`);
    expect(titles()).toEqual(['Beta']);
    expect(server.savedWrites()).toEqual([]);
  });

  it('survive an event opened before their first read answers', async () => {
    const held = gate();
    server.intercept = async ({ method, url }) => {
      if (method === 'GET' && url.pathname === SavedPath) await held.opened;
    };
    await open(FeedPath);
    await app!.wrapper.get('[data-test="event-media-card"] a').trigger('click');
    await settle();
    held.open();
    await settle();
    expect(address()).toBe(`${FeedPath}/${eventId(1)}`);

    await allEvents();
    await saved();

    expect(address()).toBe(`${FeedPath}?kinds=runway`);
    expect(titles()).toEqual(['Beta']);
    expect(server.savedWrites()).toEqual([]);
  });

  it('join a search the Feed was left with', async () => {
    const held = gate();
    server.intercept = async ({ method, url }) => {
      if (method === 'GET' && url.pathname === SavedPath) await held.opened;
    };
    await open(`${FeedPath}?q=silk`);
    await app!.router.push(`${FeedPath}/${eventId(1)}?q=silk`);
    held.open();
    await settle();

    app!.router.back();
    await saved();

    expect(address()).toBe(`${FeedPath}?q=silk&kinds=runway`);
    expect(server.savedWrites()).toEqual([]);
  });

  it('keep a choice made on the Feed, saved once', async () => {
    await open(FeedPath);
    await pill('National').trigger('click');
    await settle(60);
    await app!.wrapper.get('[data-test="event-media-card"] a').trigger('click');
    await settle();
    await allEvents();
    await saved();

    expect(pill('National').attributes('aria-pressed')).toBe('true');
    expect(server.savedWrites()).toEqual([savedSet({ kinds: ['runway'], regions: ['national'] })]);
  });

  it('are not replaced by an older Feed entry’s filters, which the Feed then shows', async () => {
    await open(`${FeedPath}?kinds=trade-fair`);
    await app!.router.push(`${FeedPath}/${eventId(1)}?kinds=trade-fair`);
    await app!.router.push(`${FeedPath}?kinds=trade-fair`);
    await settle();
    await pill('National').trigger('click');
    await saved();
    const written = server.savedWrites().length;

    app!.router.go(-2);
    await saved();

    expect(address()).toBe(`${FeedPath}?kinds=trade-fair`);
    expect(pill('National').attributes('aria-pressed')).toBe('false');
    expect(server.savedWrites()).toHaveLength(written);
  });
});
