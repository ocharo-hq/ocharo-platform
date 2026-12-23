import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { identityBridge, revalidateSession } from '@/integration/common/IdentitySession';

import { AdminSession, EditorSession, OrganizationId } from './helpers/EventsApp';
import {
  CalendarPath,
  eventId,
  EventsServer,
  FeedPath,
  gate,
  openEvents,
  refusal,
  savedSet,
  served,
  settle,
} from './helpers/EventsServer';

/** Another person of the same organization, with the same permissions. */
const NextSession = {
  ...EditorSession,
  person: { ...EditorSession.person, sub: 'second-sub', name: 'Aziz Second', email: 'aziz@example.test' },
  csrfToken: 'second-token',
};
const NextAdminSession = {
  ...AdminSession,
  person: { ...AdminSession.person, sub: 'second-owner-sub' },
  csrfToken: 'second-token',
};
const TelegramPath = `/organizations/${OrganizationId}/telegram-delivery`;
const RemindersPath = `/organizations/${OrganizationId}/reminders`;
const OtherOrganizationId = '5a1f3c2e-9b7d-4e6a-8c01-2f4d6b8a9c10';
/** A person of another organization. */
const OtherSession = {
  ...NextSession,
  organization: { ...EditorSession.organization, id: OtherOrganizationId, name: 'Other Atelier', slug: 'other' },
};

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.events = [
    served(1, 'Alpha', '2027-02-01', 'shortlisted'),
    served(2, 'Beta', '2027-02-02', 'applied'),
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
const card = (title: string) =>
  app!.wrapper.findAll('[data-test="event-media-card"]').find((entry) => entry.text().includes(title))!;
const select = (title: string) => card(title).get('[data-test="select-event"]').trigger('click');
const selected = () => app!.wrapper.findAll('[data-test="select-event"][aria-checked="true"]').length;
const panel = () => app!.wrapper.find('[data-test="event-bulk-actions"]');
const press = async (test: string) => {
  await app!.wrapper.get(`[data-test="${test}"]`).trigger('click');
  await settle(60);
};
const shown = () => document.body.textContent!.replace(/\s+/g, ' ');
const address = () => app!.router.currentRoute.value.fullPath;
const typed = () => [...document.querySelectorAll('input')].map((input) => input.value);
const ownerOfTab = () => identityBridge.getSession().user?.person.sub;
const offer = () => app!.wrapper.find('[data-test="saved-filters-offer"]');
const inOrganization = (path: string) => path.replace(OrganizationId, OtherOrganizationId);
/** Back or forward by the browser, then the page it lands on. */
async function travel(steps: number) {
  app!.router.go(steps);
  await settle(120);
}

/** Another account signs in at this tab, as the silent re-read of the session hears it. */
async function signIn(session: Record<string, unknown>) {
  server.session = session;
  await revalidateSession();
  await settle(120);
}
/** The session expires, then the next account signs in through "Check connection". */
async function signInAfterExpiry(session: Record<string, unknown>) {
  identityBridge.expire();
  await settle(60);
  server.session = session;
  [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === 'Check connection')!.click();
  await settle(120);
}

describe('the next person at this tab', () => {
  it.each([
    ['', signIn],
    [' after the session expired', signInAfterExpiry],
  ])('starts with no selection of the last one%s', async (_, enter) => {
    await open();
    await select('Alpha');
    expect(panel().exists()).toBe(true);

    await enter(NextSession);

    expect(ownerOfTab()).toBe('second-sub');
    expect(card('Alpha')).toBeDefined();
    expect(selected()).toBe(0);
    expect(panel().exists()).toBe(false);
  });

  it('keeps the same person their selection when the session is read again', async () => {
    await open();
    await select('Alpha');

    await signIn({ ...EditorSession, permissions: ['events:read', 'events:track'] });

    expect(selected()).toBe(1);
  });

  it.each([
    ['', signIn],
    [' after the session expired', signInAfterExpiry],
  ])('gets none of the last one’s filters or search%s, and saves none of them', async (_, enter) => {
    server.saved = savedSet({ cities: ['tashkent'] });
    await open();
    await app!.wrapper.get('input[type="search"]').setValue('silk road');
    await settle(60);
    expect(address()).toContain('cities=tashkent');
    server.saved = null;
    const before = server.savedWrites().length;

    await enter(NextSession);
    await settle(800);

    expect(address()).toBe(FeedPath);
    expect(typed()).not.toContain('silk road');
    expect(app!.wrapper.find('[data-test="saved-filters-offer"]').exists()).toBe(false);
    expect(server.savedWrites().slice(before)).toEqual([]);
  });

  it('gets none of the last one’s calendar filters', async () => {
    server.saved = savedSet({ kinds: ['trade-fair'] });
    await open(CalendarPath);
    expect(address()).toContain('kinds=trade-fair');
    server.saved = null;

    await signIn(NextSession);
    await settle(800);

    expect(address()).not.toContain('trade-fair');
    expect(server.savedWrites()).toEqual([]);
  });

  it.each([
    ['', signIn],
    [' after the session expired', signInAfterExpiry],
  ])('finds none of the last one’s filters or search going back or forward%s', async (_, enter) => {
    server.saved = savedSet({ cities: ['tashkent'] });
    await open();
    await app!.wrapper.get('input[type="search"]').setValue('silk road');
    await settle(60);
    await app!.router.push(RemindersPath);
    await app!.router.push(`${CalendarPath}?cities=tashkent&q=silk+road`);
    await settle();
    await travel(-1);
    server.saved = null;
    const before = server.savedWrites().length;

    await enter(NextSession);
    await travel(1);
    expect(address()).toBe(CalendarPath);
    await travel(-2);
    expect(address()).toBe(FeedPath);
    expect(typed()).not.toContain('silk road');
    await settle(800);
    expect(server.savedWrites().slice(before)).toEqual([]);
  });

  it('keeps the same person their filters going back', async () => {
    await open(`${FeedPath}?q=silk`);
    await app!.router.push(RemindersPath);
    await signIn({ ...EditorSession, permissions: ['events:read'] });

    await travel(-1);

    expect(address()).toBe(`${FeedPath}?q=silk`);
  });

  it('is asked about a link’s filters the last one said “Not now” to', async () => {
    const link = '?kinds=runway';
    await open(FeedPath + link);
    await press('saved-filters-offer-decline');
    await app!.router.push(CalendarPath + link);
    await settle(120);
    expect(offer().exists()).toBe(false);

    await signIn(NextSession);
    await app!.router.push(FeedPath + link);
    await settle(120);

    expect(offer().exists()).toBe(true);
  });

  it.each([
    ['the Feed', FeedPath, signIn],
    ['the Calendar', CalendarPath, signIn],
    ['the Telegram delivery', TelegramPath, signInAfterExpiry],
  ])('of another organization lands on theirs, from %s', async (_, path, enter) => {
    await open(path);

    await enter(OtherSession);

    expect(address()).toBe(inOrganization(path));
    expect(shown()).not.toContain('Page not found');
  });

  it('of another organization is sent to theirs from an earlier page of the last one', async () => {
    await open(CalendarPath);
    await app!.router.push(RemindersPath);
    await settle();

    await signIn(OtherSession);
    await travel(-1);

    expect(address()).toBe(inOrganization(CalendarPath));
    expect(shown()).not.toContain('Page not found');
  });

  it('never has a change the last one left waiting saved as their own', async () => {
    await open();
    await app!.router.replace({ query: {} });
    // A choice of the person's own, still inside the pause before it is saved.
    await app!.wrapper.get('[data-test="events-feed"] button[aria-label*="National"]').trigger('click');
    await flushPromises();
    expect(address()).toContain('regions=national');

    await signIn(NextSession);
    await settle(900);

    expect(server.savedWrites()).toEqual([]);
  });

  it('never has the rest of the last one’s bulk write sent as their own', async () => {
    const held = gate();
    server.intercept = async (call) => {
      if (call.method === 'PUT' && call.url.pathname.endsWith(eventId(1))) await held.opened;
    };
    await open();
    await select('Alpha');
    await select('Gamma');
    await press('hide-selected-events');
    expect(server.trackingWrites().map((write) => write.id)).toEqual([eventId(1)]);

    await signIn(NextSession);
    held.open();
    await settle(120);

    expect(server.trackingWrites().map((write) => write.id)).toEqual([eventId(1)]);
    expect(shown()).not.toContain('could not be saved');
    expect(shown()).not.toContain('moved to Skipped');
  });

  it('sees no toast, undo bar or question of the last one', async () => {
    await open();
    server.intercept = (call) => (call.url.pathname.endsWith('/tracking') ? refusal(500, 'Unexpected') : undefined);
    await press('download-calendar');
    server.intercept = () => {};
    expect(shown()).toContain('Could not download the calendar.');
    await select('Alpha');
    await select('Gamma');
    await press('hide-selected-events');
    expect(shown()).toContain('moved to Skipped');
    await select('Beta');
    await press('hide-selected-events');
    expect(shown()).toContain('Hide these events?');

    await signIn(NextSession);
    await settle(200);

    expect(shown()).not.toContain('Could not download the calendar.');
    expect(shown()).not.toContain('moved to Skipped');
    expect(shown()).not.toContain('Hide these events?');
    expect(server.stageOf(2)).toBe('applied');
  });

  it.each([
    ['', signIn],
    [' after the session expired', signInAfterExpiry],
  ])('finds no half-typed digest of the last one%s', async (_, enter) => {
    server.session = AdminSession;
    server.intercept = (call) =>
      call.url.pathname.endsWith('/catalogs/ocharo-fashion/digests') ? Response.json({ data: [] }) : undefined;
    await open(TelegramPath);
    await press('digest-new');
    await app!.wrapper.get('input[name="cities"]').setValue('Half typed by the first');

    await enter(NextAdminSession);

    expect(ownerOfTab()).toBe('second-owner-sub');
    expect(app!.wrapper.get('[data-test="own-subject"]').text()).toContain('second-owner-sub');
    expect(typed()).not.toContain('Half typed by the first');
    expect(app!.wrapper.get<HTMLInputElement>('input[name="cities"]').element.value).toBe('');
  });
});
