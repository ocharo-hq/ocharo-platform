import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { identityBridge } from '@/integration/common/IdentitySession';

import { AdminSession, EditorSession, OrganizationId, SignedOutSession } from './helpers/EventsApp';
import {
  EventsServer,
  FeedPath,
  openEvents,
  refusal,
  SavedPath,
  served,
  settle,
  type Call,
} from './helpers/EventsServer';

const TelegramPath = `/organizations/${OrganizationId}/telegram-delivery`;
/** Another person of the same organization. */
const OtherSession = { ...EditorSession, person: { ...EditorSession.person, sub: 'other-sub', name: 'Aziz Other' } };

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;

/** Without a session the BFF refuses every route of an organization. */
const answer = (call: Call) => {
  if (server.session === SignedOutSession && call.url.pathname.startsWith('/api/organizations/'))
    return refusal(401, 'Unauthorized');
  if (call.url.pathname.endsWith('/catalogs/ocharo-fashion/digests')) return Response.json({ data: [] });
};

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  server = new EventsServer();
  server.events = [served(1, 'Alpha', '2027-02-01'), served(2, 'Beta', '2027-02-02')];
  server.intercept = answer;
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
const shown = () => document.body.textContent!.replace(/\s+/g, ' ');

/** The session ends under the open page. */
async function expire() {
  server.session = SignedOutSession;
  identityBridge.expire();
  await settle(120);
}
/** Someone signs in in another tab, then asks this one to check. */
async function signIn(session: Record<string, unknown>) {
  server.session = session;
  [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === 'Check connection')!.click();
  await settle(120);
}
/** Picks the first region pill, then waits past the pause a choice is saved after. */
async function chooseRegion() {
  await app!.wrapper.get('[data-test="event-region-pills"] button').trigger('click');
  await settle(900);
}
const puts = () => server.calls.filter((call) => call.method === 'PUT' && call.url.pathname === SavedPath);

describe('the frame while signed out', () => {
  const sections = () =>
    app!.wrapper
      .get('aside')
      .findAll('[aria-label="Events sections"] a')
      .map((link) => link.attributes('href'));

  it('keeps the sidebar’s sections of the last person’s page', async () => {
    server.session = AdminSession;
    await open();
    const before = sections();
    expect(before).toHaveLength(4);

    await expire();

    expect(shown()).toContain('Your unsaved changes stay in this tab.');
    expect(sections()).toEqual(before);
  });
});

describe('the sign-in banner', () => {
  const banner = () => app!.wrapper.get<HTMLElement>('[data-test="sign-in-banner"]').element;
  const field = () => app!.wrapper.get<HTMLInputElement>('input[name="cities"]').element;
  const region = () => field().closest('main')!;

  /** A banner stuck 8px under the bar at 64px, over a field whose top has scrolled behind it. */
  function layOut() {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('[data-test="sign-in-banner"]')) return new DOMRect(0, 72, 600, 80);
      if (this.matches('input[name="cities"]')) return new DOMRect(0, 100, 300, 40);
      return new DOMRect();
    });
  }

  async function openDigest() {
    server.session = AdminSession;
    await open(TelegramPath);
    await app!.wrapper.get('[data-test="digest-new"]').trigger('click');
    await settle(60);
    layOut();
  }

  it('stays in view below the bar while the page scrolls', async () => {
    await openDigest();
    await expire();

    expect([...banner().classList]).toEqual(expect.arrayContaining(['sticky', 'top-2']));
  });

  it('scrolls the focused field clear as it appears over it', async () => {
    await openDigest();
    field().focus();
    region().scrollTop = 300;

    await expire();

    // The banner ends at 152px; the field starts at 100px and keeps 8px clear of it.
    expect(region().scrollTop).toBe(240);
    expect(region().style.scrollPaddingTop).toBe('96px');
  });

  it('scrolls a field focused under it clear, and leaves the region alone once signed in', async () => {
    await openDigest();
    await expire();
    region().scrollTop = 300;

    field().focus();
    await settle(60);
    expect(region().scrollTop).toBe(240);

    await signIn(AdminSession);
    expect(region().style.scrollPaddingTop).toBe('');
  });
});

describe('a filter changed while signed out', () => {
  it('is saved by itself once the same person signs in again', async () => {
    await open();
    await expire();
    await chooseRegion();
    expect(server.saved).toBeNull();

    await signIn(EditorSession);

    expect(server.saved?.regions).toEqual(['national']);
  });

  it('is kept when the save is refused before the page knows the session ended', async () => {
    await open();
    server.intercept = (call) => {
      if (call.method === 'PUT' && call.url.pathname === SavedPath && server.saved === null && puts().length === 1)
        server.session = SignedOutSession;
      return answer(call);
    };

    await chooseRegion();
    expect(server.saved).toBeNull();
    expect(shown()).toContain('Your unsaved changes stay in this tab.');

    await signIn(EditorSession);

    expect(server.saved?.regions).toEqual(['national']);
  });

  it('is dropped when another person signs in', async () => {
    await open();
    await expire();
    await chooseRegion();
    const sent = puts().length;

    await signIn(OtherSession);
    await settle(900);
    await expire();
    await signIn(EditorSession);
    await settle(900);

    expect(puts()).toHaveLength(sent);
    expect(server.saved).toBeNull();
  });
});
