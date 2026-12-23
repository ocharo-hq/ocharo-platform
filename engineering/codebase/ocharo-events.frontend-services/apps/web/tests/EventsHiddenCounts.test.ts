import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';

import {
  EventsServer,
  FeedPath,
  gate,
  openEvents,
  savedSet,
  served,
  settle,
  type Call,
  type ServedEvent,
} from './helpers/EventsServer';

/** Longer than the 5 s the kit's undo bar stands. */
const barCloses = 5_200;

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;

/** `count` events of a stage, one a day, numbered from `first`. */
const events = (first: number, count: number, stage: string | null = null): ServedEvent[] =>
  Array.from({ length: count }, (_, index) => {
    const n = first + index;
    const month = String(1 + Math.floor(n / 28)).padStart(2, '0');
    return served(n, `Event ${n}`, `2027-${month}-${String(1 + (n % 28)).padStart(2, '0')}`, stage);
  });

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.install();
});
afterEach(async () => {
  app?.wrapper.unmount();
  app = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
});

const open = async (path = FeedPath) => (app = await openEvents(path));
const count = () => app!.wrapper.get('[data-filter-summary-count] > span > span').text();
const countReads = () => server.calls.filter((call: Call) => call.url.pathname.endsWith('/tracking/facets')).length;
async function filterBy(search: string) {
  await app!.router.push(`${FeedPath}${search}`);
  await settle(60);
}

describe('the count beside the Feed’s filters', () => {
  beforeEach(() => {
    server.events = [...events(1, 3), ...events(4, 7, 'skipped'), ...events(11, 2, 'rejected')];
  });

  it.each([
    ['', '3 out of 3'],
    ['?stages=skipped', '7 out of 10'],
    ['?stages=skipped&stages=rejected', '9 out of 12'],
    ['?stages=shortlisted', '0 out of 3'],
  ])('counts the matches of "%s" among the events it could list: %s', async (search, expected) => {
    await open(`${FeedPath}${search}`);

    expect(count()).toBe(expected);
  });

  it('follows a stage named and unnamed on the open page, with one read of each count', async () => {
    await open();
    const before = countReads();

    await filterBy('?stages=skipped');
    expect(count()).toBe('7 out of 10');
    expect(countReads()).toBe(before + 2);

    await filterBy('');
    expect(count()).toBe('3 out of 3');
  });

  it('follows the saved filters too', async () => {
    server.saved = savedSet({ stages: ['skipped'] });

    await open();

    expect(count()).toBe('7 out of 10');
  });

  it('stands without a total while the total read is of the filter before', async () => {
    await open();
    const total = gate();
    server.intercept = async (call) => {
      if (call.url.pathname.endsWith('/tracking/facets') && !call.url.searchParams.has('stages')) await total.opened;
    };

    await filterBy('?stages=skipped');
    expect(count()).toBe('7');

    total.open();
    await settle(60);
    expect(count()).toBe('7 out of 10');
  });
});

describe('a Feed whose every card was hidden', () => {
  const shown = () => app!.wrapper.get('[data-test="events-feed"]').text();
  const nothing = /No upcoming events\.|No events match these filters\./;
  async function hideAll() {
    for (const box of app!.wrapper.findAll('[data-test="select-event"]')) await box.trigger('click');
    await app!.wrapper.get('[data-test="hide-selected-events"]').trigger('click');
    await settle(90);
  }
  async function undoTimeOver() {
    await new Promise((resolve) => setTimeout(resolve, barCloses));
    await flushPromises();
  }

  it('says that nothing is upcoming once the Hide can no longer be undone', async () => {
    server.events = events(1, 2);
    await open();
    await hideAll();
    expect(shown()).not.toMatch(nothing);

    await undoTimeOver();

    expect(shown()).toContain('No upcoming events.');
  });

  it('says that nothing matches under a filter, and once only after the list is read again', async () => {
    server.events = events(1, 2);
    await open(`${FeedPath}?kinds=trade-fair`);
    await hideAll();
    await undoTimeOver();
    expect(shown()).toContain('No events match these filters.');

    await filterBy('?kinds=market');

    expect(shown().match(new RegExp(nothing, 'g'))).toHaveLength(1);
  });

  it('says nothing after an Undo, nor while a card is left', async () => {
    server.events = events(1, 2);
    await open();
    await hideAll();
    [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === 'Undo')!.click();
    await settle(90);
    expect(shown()).not.toMatch(nothing);

    await app!.wrapper.get('[data-test="select-event"]').trigger('click');
    await app!.wrapper.get('[data-test="hide-selected-events"]').trigger('click');
    await undoTimeOver();

    expect(shown()).not.toMatch(nothing);
  });

  it('says nothing while more of the list is still to come', async () => {
    server.events = events(1, 60);
    const more = gate();
    server.intercept = async (call) => {
      if (call.url.pathname.endsWith('/tracking') && call.url.searchParams.has('cursor')) await more.opened;
    };
    await open();
    await hideAll();

    await undoTimeOver();

    expect(shown()).not.toMatch(nothing);
    more.open();
  });
});
