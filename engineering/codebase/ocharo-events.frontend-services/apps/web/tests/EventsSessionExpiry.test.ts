import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { identityBridge } from '@/integration/common/IdentitySession';

import { AdminSession, EditorSession, OrganizationId, SignedOutSession } from './helpers/EventsApp';
import {
  CalendarPath,
  EventsServer,
  FeedPath,
  openEvents,
  refusal,
  served,
  settle,
  type Call,
} from './helpers/EventsServer';

const TelegramPath = `/organizations/${OrganizationId}/telegram-delivery`;
/** Longer than the 5 s the kit's undo bar stands. */
const barCloses = 5_200;

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;

/** The digest list is empty; without a session every mirrored route is refused, as the BFF does. */
const answer = (call: Call) => {
  const mirrored = /\/(events-api|delivery)\//.test(call.url.pathname);
  if (mirrored && server.session === SignedOutSession) return refusal(401, 'Unauthorized');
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
const press = async (test: string) => {
  await app!.wrapper.get(`[data-test="${test}"]`).trigger('click');
  await settle(60);
};
const select = (title: string) =>
  app!.wrapper
    .findAll('[data-test="event-media-card"]')
    .find((entry) => entry.text().includes(title))!
    .get('[data-test="select-event"]')
    .trigger('click');
const selected = () => app!.wrapper.findAll('[data-test="select-event"][aria-checked="true"]').length;
const shown = () => document.body.textContent!.replace(/\s+/g, ' ');

/** The session ends under the open page. */
async function expire() {
  server.session = SignedOutSession;
  identityBridge.expire();
  await settle(120);
}
/** The same person signs in again in another tab, then asks this one to check. */
async function signInAgain(session: Record<string, unknown>) {
  server.session = session;
  [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === 'Check connection')!.click();
  await settle(120);
}

describe('a session that ends', () => {
  it('keeps the half-typed digest while the person signs in again', async () => {
    server.session = AdminSession;
    await open(TelegramPath);
    await press('digest-new');
    const cities = () => app!.wrapper.get<HTMLInputElement>('input[name="cities"]').element.value;
    await app!.wrapper.get('input[name="cities"]').setValue('Half typed');

    await expire();
    expect(shown()).toContain('Your unsaved changes stay in this tab.');
    expect(shown()).not.toContain('Page not found');
    expect(cities()).toBe('Half typed');

    await signInAgain(AdminSession);
    expect(cities()).toBe('Half typed');
  });

  it('keeps the selection and the undo bar of the Feed, past the time the bar would close by itself', async () => {
    await open();
    await select('Alpha');
    await press('hide-selected-events');
    await select('Beta');

    await expire();
    await new Promise((resolve) => setTimeout(resolve, barCloses));
    await flushPromises();
    expect(selected()).toBe(1);
    expect(shown()).toContain('moved to Skipped');
    expect(shown()).not.toContain('Page not found');

    await signInAgain(EditorSession);
    expect(selected()).toBe(1);
    expect(shown()).toContain('moved to Skipped');
  });

  it('still opens the organization’s places from the history', async () => {
    await open();
    await app!.router.push(CalendarPath);
    await settle(120);
    await expire();

    app!.router.back();
    await settle(120);

    expect(app!.router.currentRoute.value.path).toBe(FeedPath);
    expect(shown()).not.toContain('Page not found');
  });
});
