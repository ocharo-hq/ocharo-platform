import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { identityBridge } from '@/integration/common/IdentitySession';

import { EditorSession, SignedOutSession } from './helpers/EventsApp';
import {
  EventsServer,
  FeedPath,
  openEvents,
  refusal,
  savedSet,
  SavedPath,
  served,
  settle,
  type Call,
  type SavedSet,
} from './helpers/EventsServer';

let server: EventsServer;
let app: Awaited<ReturnType<typeof openEvents>> | undefined;
let revision = 1;

/** The saved filters' route as the service answers it, counting revisions; no route answers without a session. */
const answer = (call: Call) => {
  if (server.session === SignedOutSession && call.url.pathname.startsWith('/api/organizations/'))
    return refusal(401, 'Unauthorized');
  if (call.url.pathname !== SavedPath) return;
  if (call.method === 'PUT') {
    const { filters, expectedRevision } = call.body as { filters: SavedSet; expectedRevision?: number };
    if ((expectedRevision ?? revision) !== revision) return refusal(409, 'Conflict');
    saveElsewhere(filters);
  }
  return Response.json({ data: { filters: server.saved, updatedAtUtc: '2026-10-01T00:00:00Z' }, revision });
};
function saveElsewhere(filters: SavedSet) {
  server.saved = filters;
  revision += 1;
}

beforeEach(async () => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetSavedFilters();
  revision = 1;
  server = new EventsServer();
  server.events = [served(1, 'Alpha', '2027-02-01'), served(2, 'Beta', '2027-02-02')];
  server.saved = savedSet({ kinds: ['trade-fair'] });
  server.intercept = answer;
  server.install();
  app = await openEvents(FeedPath);
  server.session = SignedOutSession;
  identityBridge.expire();
  await settle(120);
});
afterEach(async () => {
  app?.wrapper.unmount();
  app = undefined;
  document.body.innerHTML = '';
  await flushPromises();
  vi.unstubAllGlobals();
});

const chosen = () => app!.router.currentRoute.value.query;
const shown = () => document.body.textContent!.replace(/\s+/g, ' ');
async function go(label: string) {
  const links = app!.wrapper.get('aside').findAll('[aria-label="Events sections"] a');
  await links.find((link) => link.text().includes(label))!.trigger('click', { button: 0 });
  await settle(120);
}
/** Picks the National region, then waits past the pause a choice is saved after. */
async function chooseNational() {
  await app!.wrapper.get('[data-test="event-region-pills"] button').trigger('click');
  await settle(900);
}
async function signIn() {
  server.session = EditorSession;
  [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === 'Check connection')!.click();
  await settle(150);
}

describe('the Feed left and opened again while signed out', () => {
  beforeEach(async () => {
    await go('Reminders');
    await go('Feed');
  });

  it('shows the filters last answered, so a choice made then is saved with them', async () => {
    expect(chosen()).toEqual({ kinds: ['trade-fair'] });

    await chooseNational();
    await signIn();

    expect(server.saved).toEqual(savedSet({ kinds: ['trade-fair'], regions: ['national'] }));
  });

  it('takes the filters saved elsewhere since as the person signs in', async () => {
    saveElsewhere(savedSet({ kinds: ['market'] }));

    await signIn();

    expect(chosen()).toEqual({ kinds: ['market'] });
  });
});

describe('a filter chosen while signed out, and a newer one saved on another device', () => {
  it('leaves the newer one stored and shown, and says so', async () => {
    await chooseNational();
    saveElsewhere(savedSet({ cities: ['tashkent'] }));

    await signIn();

    expect(server.saved).toEqual(savedSet({ cities: ['tashkent'] }));
    expect(chosen()).toEqual({ cities: ['tashkent'] });
    expect(shown()).toContain('Your last filter change was not saved');
    expect(shown()).toContain('Your saved filters are used instead.');
  });
});
