import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';

import {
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

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.events = [
    served(1, 'Alpha', '2027-02-01', 'shortlisted'),
    served(2, 'Beta', '2027-02-02', 'applying'),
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
});

const card = (title: string) =>
  app!.wrapper.findAll('[data-test="event-media-card"]').find((entry) => entry.text().includes(title))!;
const select = (title: string) => card(title).get('[data-test="select-event"]').trigger('click');
const hide = () => app!.wrapper.get('[data-test="hide-selected-events"]').trigger('click');
const panel = () => app!.wrapper.find('[data-test="event-bulk-actions"]');
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === label);
const press = async (label: string) => {
  button(label)!.click();
  await settle(60);
};
const shown = () => document.body.textContent!.replace(/\s+/g, ' ');
const stages = () => [1, 2, 3].map(server.stageOf);
const writing = (n: number) => (call: Call) => call.method === 'PUT' && call.url.pathname.endsWith(eventId(n));

/**
 * Hides Alpha, then sends the Hide of Beta and Gamma and holds its first write until the gate opens.
 * `alpha` answers each later write of Alpha.
 */
async function holdTheNextHide(alpha: () => Response | Promise<void> | void = () => {}) {
  app = await openEvents(FeedPath);
  await select('Alpha');
  await hide();
  await settle(60);
  const held = gate();
  server.intercept = async (call) => {
    if (writing(1)(call)) return alpha();
    if (writing(2)(call)) await held.opened;
  };
  await select('Beta');
  await select('Gamma');
  await hide();
  return held;
}

describe('Undo pressed while the next bulk Hide is being written', () => {
  it.each([0, 100, 300])('writes each event once, pressed %i ms after that Hide was sent', async (gap) => {
    const held = await holdTheNextHide();
    await new Promise((resolve) => setTimeout(resolve, gap));

    button('Undo')!.click();
    await settle();
    held.open();
    await settle(60);

    expect(server.trackingWrites().map((write) => write.id)).toEqual([1, 2, 3, 1].map(eventId));
    expect(stages()).toEqual(['shortlisted', 'skipped', 'skipped']);
    expect(shown()).not.toContain('changed meanwhile');
    expect(shown()).toContain('2 events moved to Skipped');
    await press('Undo');
    expect(stages()).toEqual(['shortlisted', 'applying', 'candidate']);
  });

  it('keeps the selection still until the waiting Undo has run', async () => {
    const undone = gate();
    const held = await holdTheNextHide(() => undone.opened);
    button('Undo')!.click();
    held.open();
    await settle(60);

    await select('Alpha');
    expect(panel().exists()).toBe(false);

    undone.open();
    await settle(60);
    await select('Alpha');
    expect(panel().exists()).toBe(true);
  });

  it('keeps both in one bar, and says so, when that Undo fails', async () => {
    const held = await holdTheNextHide(() => refusal(502));
    button('Undo')!.click();
    await settle();
    held.open();
    await settle(60);

    expect(shown()).toContain('1 event could not be moved back.');
    expect(shown()).toContain('3 events moved to Skipped');
    expect(button('Dismiss')).toBeDefined();
    server.intercept = () => {};
    await press('Undo');
    expect(stages()).toEqual(['shortlisted', 'applying', 'candidate']);
  });
});
