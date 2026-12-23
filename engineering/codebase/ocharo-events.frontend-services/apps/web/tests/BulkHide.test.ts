import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';

import {
  CalendarPath,
  eventId,
  EventsServer,
  FeedPath,
  gate,
  openEvents,
  refusal,
  served,
  settle,
  type Call,
} from './helpers/EventsServer';

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;
let sentinels: Array<{ element?: Element; see: () => void }> = [];

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  sentinels = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      readonly seen: { element?: Element; see: () => void };
      constructor(report: (entries: unknown[], observer: unknown) => void) {
        this.seen = { see: () => report([{ isIntersecting: true, target: this.seen.element }], this) };
        sentinels.push(this.seen);
      }
      observe(element: Element) {
        this.seen.element = element;
      }
      unobserve() {}
      disconnect() {
        sentinels = sentinels.filter((entry) => entry !== this.seen);
      }
      takeRecords() {
        return [];
      }
    },
  );
  server = new EventsServer();
  server.events = [
    served(1, 'Alpha', '2027-02-01', 'shortlisted'),
    served(2, 'Beta', '2027-02-02', 'applying'),
    served(3, 'Gamma', '2027-02-03'),
  ];
  server.install();
});
afterEach(async () => {
  resolveConfirmation(false);
  app?.wrapper.unmount();
  app = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
});

const open = async (path = FeedPath) => (app = await openEvents(path));
const cards = () => app!.wrapper.findAll('[data-test="event-media-card"]');
const card = (title: string) => cards().find((entry) => entry.text().includes(title))!;
const select = (title: string) => card(title).get('[data-test="select-event"]').trigger('click');
const selected = () => app!.wrapper.findAll('[data-test="select-event"][aria-checked="true"]').length;
const panel = () => app!.wrapper.find('[data-test="event-bulk-actions"]');
const hide = async () => {
  await app!.wrapper.get('[data-test="hide-selected-events"]').trigger('click');
  await settle(60);
};
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === label);
const press = async (label: string) => {
  button(label)!.click();
  await settle(60);
};
const shown = () => document.body.textContent!.replace(/\s+/g, ' ');
const stages = (...events: number[]) => events.map(server.stageOf);
const writing = (n: number) => (call: Call) => call.method === 'PUT' && call.url.pathname.endsWith(eventId(n));
/** Loads the Feed's next page, as reaching its end does. */
const loadMore = async () => {
  for (const { element, see } of [...sentinels]) if (element?.getAttribute('data-test') === 'feed-sentinel') see();
  await settle(60);
};

describe('undoing a bulk Hide', () => {
  it('leaves an event a teammate moved since as it is, and says so', async () => {
    await open();
    await select('Alpha');
    await select('Beta');
    await hide();
    server.move(1, 'confirmed');
    await app!.wrapper.get('[data-test="event-region-pills"] button').trigger('click');
    await settle(60);

    await press('Undo');

    expect(stages(1, 2)).toEqual(['confirmed', 'applying']);
    expect(shown()).toContain('1 event changed after you hid it, so it stays as it is now.');
    expect(button('Try again')).toBeUndefined();
  });

  it('writes at the revision the Hide left, even while the Feed still shows it', async () => {
    await open();
    await select('Alpha');
    await hide();
    server.move(1, 'confirmed');

    await press('Undo');

    expect(server.trackingWrites().at(-1)).toMatchObject({ stage: 'shortlisted', expectedRevision: 4 });
    expect(stages(1)).toEqual(['confirmed']);
    expect(shown()).toContain('1 event changed after you hid it, so it stays as it is now.');
  });

  it('hands the bar to a person who hid by keyboard, and leaves the focus of anyone else alone', async () => {
    await open();
    await select('Alpha');
    await hide();
    expect(document.activeElement?.textContent?.trim()).not.toBe('Undo');

    await select('Beta');
    app!.wrapper.get<HTMLButtonElement>('[data-test="hide-selected-events"]').element.focus();
    await hide();
    expect(document.activeElement?.textContent?.trim()).toBe('Undo');

    server.intercept = (call) => (writing(2)(call) ? refusal(502) : undefined);
    await press('Undo');
    expect(document.activeElement?.textContent?.trim()).toBe('Try again');
  });

  it('keeps an event that could not be moved back in the bar, with a retry that works', async () => {
    await open();
    await select('Alpha');
    await select('Beta');
    await hide();
    server.intercept = (call) => (writing(1)(call) ? refusal(502) : undefined);

    await press('Undo');
    expect(stages(1, 2)).toEqual(['skipped', 'applying']);
    expect(shown()).toContain('1 event could not be moved back.');

    server.intercept = () => {};
    await press('Try again');
    expect(stages(1, 2)).toEqual(['shortlisted', 'applying']);
    expect(button('Try again')).toBeUndefined();
  });

  it('drops the retry once it is dismissed', async () => {
    await open();
    await select('Alpha');
    await hide();
    server.intercept = (call) => (writing(1)(call) ? refusal(502) : undefined);
    await press('Undo');

    await press('Dismiss');

    expect(button('Try again')).toBeUndefined();
  });

  it('finishes after the page is left with a write underway, and reports no failure', async () => {
    await open();
    await select('Alpha');
    await select('Beta');
    await hide();
    const held = gate();
    server.intercept = async (call) => {
      if (!writing(1)(call)) return;
      const answer = server.handle(call);
      await held.opened;
      return answer;
    };
    button('Undo')!.click();
    await settle();

    await app!.router.push(CalendarPath);
    await settle(60);
    held.open();
    await settle(60);

    expect(stages(1, 2)).toEqual(['shortlisted', 'applying']);
    expect(shown()).not.toContain('Could not complete the request');
  });

  it('reports a write that fails after the page is left', async () => {
    await open();
    await select('Alpha');
    await hide();
    const held = gate();
    server.intercept = async (call) => {
      if (!writing(1)(call)) return;
      await held.opened;
      return refusal(502);
    };
    button('Undo')!.click();
    await settle();
    await app!.router.push(CalendarPath);
    held.open();
    await settle(60);

    expect(shown()).toContain('1 event could not be moved back.');
  });

  it('brings back the stage a past event was closed at while it was selected', async () => {
    server.events = [served(90, 'Old', '2026-01-05', 'confirmed'), served(1, 'Alpha', '2027-02-01')];
    await open(`${FeedPath}?when=past`);
    await select('Old');
    await app!.wrapper.get('[data-pill="past"]').trigger('click');
    await app!.wrapper.get('[data-test="past-open-attended"]').trigger('click');
    await settle(60);
    expect(stages(90)).toEqual(['attended']);

    await hide();
    expect(stages(90)).toEqual(['skipped']);
    await press('Undo');

    expect(stages(90)).toEqual(['attended']);
  });
});

describe('a bulk Hide the Feed cannot finish alone', () => {
  const many = () => Array.from({ length: 60 }, (_, index) => served(100 + index, `Ev${index}x`, '2027-03-05'));

  it('hides an event selected on a page the Feed no longer lists', async () => {
    server.events = [served(90, 'Old', '2026-01-05', 'confirmed'), ...many()];
    await open();
    await loadMore();
    expect(cards()).toHaveLength(60);
    await select('Ev55x');
    await app!.wrapper.get('[data-pill="past"]').trigger('click');
    await app!.wrapper.get('[data-test="past-open-attended"]').trigger('click');
    await settle(60);
    expect(cards()).toHaveLength(50);

    await hide();

    expect(stages(155)).toEqual(['skipped']);
    expect(panel().exists()).toBe(false);
    await press('Undo');
    expect(stages(155)).toEqual(['candidate']);
  });

  it('keeps an unlisted event it could not hide selected, and says so', async () => {
    server.events = [served(90, 'Old', '2026-01-05', 'confirmed'), ...many()];
    await open();
    await loadMore();
    await select('Ev55x');
    await app!.wrapper.get('[data-pill="past"]').trigger('click');
    await app!.wrapper.get('[data-test="past-open-attended"]').trigger('click');
    await settle(60);
    server.intercept = (call) => (writing(155)(call) ? refusal(502) : undefined);

    await hide();
    expect(panel().text()).toContain('1 selected');
    expect(shown()).toContain('1 selected event could not be saved. Try again.');

    server.intercept = () => {};
    await hide();
    expect(stages(155)).toEqual(['skipped']);
  });

  it('hides the rest of the selection when the page is left on the way', async () => {
    await open();
    for (const title of ['Alpha', 'Beta', 'Gamma']) await select(title);
    const held = gate();
    server.intercept = async (call) => {
      if (writing(1)(call)) await held.opened;
    };
    await app!.wrapper.get('[data-test="hide-selected-events"]').trigger('click');
    await settle();
    await app!.router.push(CalendarPath);
    await settle(60);
    held.open();
    await settle(60);

    expect(stages(1, 2, 3)).toEqual(['skipped', 'skipped', 'skipped']);
  });

  it('keeps the events that failed selected and undoes the ones that moved', async () => {
    server.intercept = (call) => (writing(2)(call) ? refusal(502) : undefined);
    await open();
    for (const title of ['Alpha', 'Beta', 'Gamma']) await select(title);

    await hide();
    expect(shown()).toContain('2 events moved to Skipped');
    expect(selected()).toBe(1);
    server.intercept = () => {};
    await press('Undo');

    expect(stages(1, 2, 3)).toEqual(['shortlisted', 'applying', 'candidate']);
  });
});
