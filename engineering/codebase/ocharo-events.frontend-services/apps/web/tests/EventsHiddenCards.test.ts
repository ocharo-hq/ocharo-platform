import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';

import { EventsServer, FeedPath, openEvents, served, settle } from './helpers/EventsServer';

/** Longer than the 5 s the kit's undo bar stands. */
const barCloses = 5_200;

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.events = [
    served(1, 'Alpha', '2027-02-01', 'shortlisted'),
    served(2, 'Beta', '2027-02-02'),
    served(3, 'Gamma', '2027-02-03', 'skipped'),
  ];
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
const card = (title: string) =>
  app!.wrapper.findAll('[data-test="event-media-card"]').find((entry) => entry.text().includes(title));
/** Whether the card is on the Feed: listed, and not taken off since. */
const onFeed = (title: string) => !!card(title) && !card(title)!.find('[data-card-left]').exists();
async function hide(title: string) {
  await card(title)!.get('[data-test="select-event"]').trigger('click');
  await app!.wrapper.get('[data-test="hide-selected-events"]').trigger('click');
  await settle(60);
}
async function undoTimeOver() {
  await new Promise((resolve) => setTimeout(resolve, barCloses));
  await flushPromises();
}

describe('hidden events on the Feed', () => {
  it('are left out until the stage filter names them', async () => {
    await open();
    expect(onFeed('Alpha')).toBe(true);
    expect(card('Gamma')).toBeUndefined();

    app!.wrapper.unmount();
    await open(`${FeedPath}?stages=skipped`);

    expect(onFeed('Gamma')).toBe(true);
  });

  it('keep their card and mark while the undo bar stands, then leave without a new read', async () => {
    await open();
    await hide('Beta');
    expect(onFeed('Beta')).toBe(true);
    expect(card('Beta')!.get('[data-test="event-stage"]').text()).toBe('skipped');
    const reads = server.lists().length;

    await undoTimeOver();

    expect(onFeed('Beta')).toBe(false);
    expect(onFeed('Alpha')).toBe(true);
    expect(server.lists()).toHaveLength(reads);
  });

  it('keep their card when the Hide is undone', async () => {
    await open();
    await hide('Beta');
    [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === 'Undo')!.click();
    await settle(60);

    await undoTimeOver();

    expect(onFeed('Beta')).toBe(true);
    expect(server.stageOf(2)).toBe('candidate');
  });

  it('keep their card where the stage filter names them', async () => {
    await open(`${FeedPath}?stages=shortlisted&stages=skipped`);
    await hide('Alpha');

    await undoTimeOver();

    expect(onFeed('Alpha')).toBe(true);
    expect(onFeed('Gamma')).toBe(true);
  });

  it('leave as soon as a later Hide takes the undo bar over', async () => {
    await open();
    await hide('Alpha');

    await hide('Beta');

    expect(onFeed('Alpha')).toBe(false);
    expect(onFeed('Beta')).toBe(true);
  });

  it('keep their card when the person returns to the tab within the undo time', async () => {
    await open();
    await hide('Beta');
    const later = Date.now() + 120_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);

    window.dispatchEvent(new Event('focus'));
    await settle(60);

    expect(onFeed('Beta')).toBe(true);
  });
});
