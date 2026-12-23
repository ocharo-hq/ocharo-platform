import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';

import type { AddressFilterQuery } from '@/application/events/hooks/UseAddressFilters';
import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import { savedFiltersDelay, useSavedFilters } from '@/application/events/hooks/UseSavedFilters';
import { savedFiltersText } from '@/domain/events/models/SavedFilters';
import { eventsRouter } from './helpers/EventsRouter';

const ORG = '11111111-1111-4111-8111-111111111111';
const PATH = `/api/organizations/${ORG}/me/events-filters`;
const at = '2026-11-22T09:30:00Z';

const filtersOf = (filters: Partial<Record<string, string[]>> = {}) => ({
  regions: [],
  kinds: [],
  stages: [],
  cities: [],
  sources: [],
  ...filters,
});

interface Sent {
  readonly method: string;
  readonly body: unknown;
}
let sent: Sent[] = [];
/** What the stubbed route holds; the GET answers it, a PUT replaces it and a DELETE empties it. */
let stored: { filters: ReturnType<typeof filtersOf>; updatedAtUtc: string } | null = null;
/** When set, every call answers this status as a problem. */
let failing: number | null = null;
/** When set, a GET waits for it, so a test can act while the read is on its way. */
let readGate: Promise<void> | null = null;

let wrapper: VueWrapper | undefined;
/** The page's filters as the query values it writes now, the search and date among them. */
const held = ref<AddressFilterQuery>({});
const canRead = ref(true);
let saved: ReturnType<typeof useSavedFilters>;
/** What `read` was given each time the composable applied a saved set. */
let applied: Array<Readonly<Record<string, string | readonly string[]>>> = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
  sent = [];
  stored = null;
  failing = null;
  readGate = null;
  applied = [];
  held.value = {};
  canRead.value = true;
  forgetSavedFilters();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      const text = typeof init?.body === 'string' ? init.body : '';
      const body: unknown = text ? (JSON.parse(text) as unknown) : undefined;
      sent.push({ method, body });
      if (method === 'GET' && readGate) await readGate;
      if (failing !== null) return new Response(JSON.stringify({ title: 'Failed' }), { status: failing });
      if (method === 'PUT') stored = { ...(body as { filters: ReturnType<typeof filtersOf> }), updatedAtUtc: at };
      if (method === 'DELETE') {
        stored = null;
        return new Response(null, { status: 204 });
      }
      return Response.json({ data: stored });
    }),
  );
});
afterEach(async () => {
  wrapper?.unmount();
  wrapper = undefined;
  await flushPromises();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Mounts a page that keeps its filters in `held`, the way a page keeps them in its filter state. */
async function mountPage(search = '', organizationId = ORG) {
  const router = await eventsRouter(`/organizations/${ORG}/events${search ? `?${search}` : ''}`);
  const Host = defineComponent({
    setup() {
      saved = useSavedFilters({
        organizationId: () => organizationId,
        canRead: () => canRead.value,
        write: () => held.value,
        read: (query) => {
          applied.push(query);
          held.value = { ...query };
        },
      });
      return () => null;
    },
  });
  wrapper = mount(Host, { global: { plugins: [router] } });
  await flushPromises();
}
const methods = () => sent.map((call) => call.method);
const writes = () => sent.filter((call) => call.method === 'PUT');
/** The person changes a filter: the page's state moves, as a click on a pill moves it. */
async function choose(next: AddressFilterQuery) {
  held.value = next;
  await flushPromises();
}
const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await flushPromises();
};

describe('opening a page', () => {
  it('reads the saved set when the address holds none of the five keys, and applies it through the page’s filter state', async () => {
    stored = { filters: filtersOf({ regions: ['national'], kinds: ['runway', 'market'] }), updatedAtUtc: at };
    held.value = { q: 'silk', sort: 'added' };

    await mountPage();

    expect(methods()).toEqual(['GET']);
    expect(applied).toHaveLength(1);
    // The saved choices join what the page holds: the search and the sort stay as they were.
    expect(held.value).toEqual({ q: 'silk', sort: 'added', regions: ['national'], kinds: ['runway', 'market'] });
  });

  it('reads when the address holds only the search, the date or the sort: those are not among the five keys', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };

    await mountPage('q=silk&when=thisweek&sort=added&tab=x');

    expect(methods()).toEqual(['GET']);
    expect(held.value.kinds).toEqual(['market']);
  });

  it('applies nothing when nothing is saved, and writes nothing', async () => {
    await mountPage();
    await wait(savedFiltersDelay * 3);

    expect(methods()).toEqual(['GET']);
    expect(applied).toEqual([]);
    expect(held.value).toEqual({});
  });

  it('lets an address that holds filters win: the saved set is read but not applied, and nothing is written until the person changes one', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    held.value = { kinds: ['runway'] };

    await mountPage('kinds=runway');
    await wait(savedFiltersDelay * 3);

    expect(methods()).toEqual(['GET']);
    expect(applied).toEqual([]);
    expect(held.value).toEqual({ kinds: ['runway'] });

    await choose({ kinds: ['runway'], cities: ['almaty'] });
    await wait(savedFiltersDelay);

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf({ kinds: ['runway'], cities: ['almaty'] }) });
  });

  it('reads nothing before the session is signed in with events:read, and reads once it is', async () => {
    canRead.value = false;
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };

    await mountPage();
    await wait(savedFiltersDelay * 3);
    expect(sent).toEqual([]);
    expect(held.value).toEqual({});

    canRead.value = true;
    await flushPromises();

    expect(methods()).toEqual(['GET']);
    expect(held.value.kinds).toEqual(['market']);
  });

  it('writes nothing while the session may not read, even when the person changes a filter', async () => {
    canRead.value = false;

    await mountPage();
    await choose({ kinds: ['market'] });
    await wait(savedFiltersDelay * 2);

    expect(sent).toEqual([]);
  });

  it('keeps a choice the person made while the read was on its way, and saves it rather than the saved set', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    let release!: () => void;
    readGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    await mountPage();
    await choose({ kinds: ['runway'] });
    release();
    await flushPromises();

    expect(applied).toEqual([]);
    expect(held.value).toEqual({ kinds: ['runway'] });
    await wait(savedFiltersDelay);
    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf({ kinds: ['runway'] }) });
  });
});

describe('saving a change', () => {
  it('writes once for a run of changes, with the last one, after the pause', async () => {
    await mountPage();

    await choose({ kinds: ['runway'] });
    await wait(savedFiltersDelay - 100);
    await choose({ kinds: ['runway', 'market'] });
    await wait(savedFiltersDelay - 100);
    await choose({ kinds: ['runway', 'market'], regions: ['national'] });
    await wait(savedFiltersDelay - 1);
    expect(writes()).toEqual([]);

    await wait(1);

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({
      filters: filtersOf({ kinds: ['runway', 'market'], regions: ['national'] }),
    });
    await wait(savedFiltersDelay * 3);
    expect(writes()).toHaveLength(1);
  });

  it('saves the five keys and none of the search, the date or the sort', async () => {
    await mountPage();

    await choose({ q: 'silk', when: 'thisweek', sort: 'added', stages: ['shortlisted'] });
    await wait(savedFiltersDelay);

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf({ stages: ['shortlisted'] }) });
  });

  it('writes nothing for a change of the search, the date or the sort alone', async () => {
    await mountPage();

    await choose({ q: 'silk' });
    await choose({ q: 'silk', sort: 'added', when: 'thisweek' });
    await wait(savedFiltersDelay * 3);

    expect(writes()).toEqual([]);
  });

  it('writes nothing when the applied saved set is all that happened, and nothing for a set equal to the one read', async () => {
    stored = { filters: filtersOf({ kinds: ['runway'] }), updatedAtUtc: at };
    await mountPage();
    await wait(savedFiltersDelay * 3);
    expect(writes()).toEqual([]);

    // Off and on again inside the pause leaves the set as it was read.
    await choose({});
    await choose({ kinds: ['runway'] });
    await wait(savedFiltersDelay * 2);

    expect(writes()).toEqual([]);
    // The same choices in another order are the same set.
    await choose({ kinds: ['runway', 'market'] });
    await wait(savedFiltersDelay);
    expect(writes()).toHaveLength(1);
    await choose({ kinds: ['market', 'runway'] });
    await wait(savedFiltersDelay * 2);
    expect(writes()).toHaveLength(1);
  });

  it('writes nothing for a set equal to the one last written', async () => {
    await mountPage();
    await choose({ kinds: ['market'] });
    await wait(savedFiltersDelay);
    expect(writes()).toHaveLength(1);

    await choose({ kinds: ['market', 'runway'] });
    await choose({ kinds: ['market'] });
    await wait(savedFiltersDelay * 2);

    expect(writes()).toHaveLength(1);
  });

  it('writes the empty set when the person removes the last choice, as it is a change from the saved one', async () => {
    stored = { filters: filtersOf({ kinds: ['runway'] }), updatedAtUtc: at };
    await mountPage();

    await choose({});
    await wait(savedFiltersDelay);

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf() });
  });

  it('sends a write still waiting when the page closes', async () => {
    await mountPage();
    await choose({ kinds: ['market'] });

    wrapper!.unmount();
    wrapper = undefined;
    await flushPromises();

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf({ kinds: ['market'] }) });
  });

  it('keeps the Feed’s and the Calendar’s set one: a page opened after a write reads what the other wrote', async () => {
    await mountPage();
    await choose({ kinds: ['market'], regions: ['national'] });
    await wait(savedFiltersDelay);
    wrapper!.unmount();
    wrapper = undefined;
    held.value = {};

    await mountPage();

    expect(held.value).toEqual({ kinds: ['market'], regions: ['national'] });
  });
});

describe('Clear all', () => {
  const emptied = { filters: filtersOf() };
  const deletes = () => sent.filter((call) => call.method === 'DELETE');

  it('writes the defaults with a PUT at once, never a DELETE, and no second write after it', async () => {
    stored = { filters: filtersOf({ kinds: ['runway'] }), updatedAtUtc: at };
    await mountPage();

    held.value = {};
    saved.clear();
    await flushPromises();
    await wait(savedFiltersDelay * 3);

    expect(methods()).toEqual(['GET', 'PUT']);
    expect(writes()[0]!.body).toEqual(emptied);
    expect(deletes()).toEqual([]);
    // The row exists and holds nothing chosen.
    expect(stored?.filters).toEqual(filtersOf());
  });

  it('drops a write still waiting, and writes the defaults instead', async () => {
    stored = { filters: filtersOf({ kinds: ['runway'] }), updatedAtUtc: at };
    await mountPage();
    await choose({ kinds: ['runway', 'market'] });

    held.value = {};
    saved.clear();
    await flushPromises();
    await wait(savedFiltersDelay * 3);

    expect(methods()).toEqual(['GET', 'PUT']);
    expect(writes()[0]!.body).toEqual(emptied);
  });

  it('writes the defaults for an address that held filters too', async () => {
    held.value = { kinds: ['runway'] };
    await mountPage('kinds=runway');

    held.value = {};
    saved.clear();
    await flushPromises();
    await wait(savedFiltersDelay * 3);

    expect(methods()).toEqual(['GET', 'PUT']);
    expect(writes()[0]!.body).toEqual(emptied);
    expect(deletes()).toEqual([]);
  });

  it('creates the row of defaults when nothing is saved, and writes it once: a second Clear all adds nothing', async () => {
    await mountPage();
    expect(stored).toBeNull();

    saved.clear();
    await flushPromises();
    expect(methods()).toEqual(['GET', 'PUT']);
    expect(stored?.filters).toEqual(filtersOf());

    saved.clear();
    await flushPromises();
    await wait(savedFiltersDelay * 3);
    expect(methods()).toEqual(['GET', 'PUT']);
  });

  it('writes nothing when the defaults are already stored', async () => {
    stored = { filters: filtersOf(), updatedAtUtc: at };
    await mountPage();

    saved.clear();
    await flushPromises();
    await wait(savedFiltersDelay * 3);

    expect(methods()).toEqual(['GET']);
  });

  it('writes the defaults after a choice was saved, once, however often it is pressed', async () => {
    await mountPage();
    await choose({ kinds: ['runway'] });
    await wait(savedFiltersDelay);
    held.value = {};
    saved.clear();
    saved.clear();
    await flushPromises();
    await wait(savedFiltersDelay * 3);

    expect(methods()).toEqual(['GET', 'PUT', 'PUT']);
    expect(writes()[1]!.body).toEqual(emptied);
    expect(deletes()).toEqual([]);
  });

  it('saves a choice made after it as a change', async () => {
    stored = { filters: filtersOf({ kinds: ['runway'] }), updatedAtUtc: at };
    await mountPage();
    held.value = {};
    saved.clear();
    await flushPromises();

    await choose({ cities: ['almaty'] });
    await wait(savedFiltersDelay);

    expect(methods()).toEqual(['GET', 'PUT', 'PUT']);
    expect(writes()[1]!.body).toEqual({ filters: filtersOf({ cities: ['almaty'] }) });
  });
});

describe('a failing call', () => {
  it('leaves the filters working, tells the person nothing and logs one warning for the session', async () => {
    failing = 500;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await mountPage();
    expect(held.value).toEqual({});
    await choose({ kinds: ['runway'] });
    await wait(savedFiltersDelay);
    await choose({ kinds: ['runway', 'market'] });
    await wait(savedFiltersDelay);
    held.value = {};
    saved.clear();
    await flushPromises();

    // A set never read is never written over: each choice reads again first.
    expect(methods()).toEqual(['GET', 'GET', 'GET', 'GET']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(held.value).toEqual({});
  });

  it('does not throw when the connection is refused, and warns once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );

    await mountPage();
    await choose({ kinds: ['runway'] });
    await wait(savedFiltersDelay);
    await choose({ kinds: ['market'] });
    await wait(savedFiltersDelay);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(held.value).toEqual({ kinds: ['market'] });
  });

  it('retries a set whose write failed at the next change to it, as a failed write is not remembered as saved', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await mountPage();
    failing = 500;
    await choose({ kinds: ['runway'] });
    await wait(savedFiltersDelay);
    failing = null;

    await choose({ kinds: ['market'] });
    await choose({ kinds: ['runway'] });
    await wait(savedFiltersDelay);

    expect(writes()).toHaveLength(2);
    expect(stored?.filters).toEqual(filtersOf({ kinds: ['runway'] }));
  });
});

describe('the offer to save the filters of a link', () => {
  const link = (filters: AddressFilterQuery) => {
    held.value = filters;
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters))
      for (const part of Array.isArray(value) ? value : [value]) query.append(key, String(part));
    return query.toString();
  };
  const declinedKey = (organizationId: string) => `ocharo.events.saved-filters.declined.${organizationId}`;

  it('shows once the saved set is read, for a link whose filters differ from it', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };

    await mountPage(link({ kinds: ['runway'] }));

    expect(saved.offer.value).toBe(true);
    // Asking is all it does: the link's filters stay, nothing is written.
    expect(held.value).toEqual({ kinds: ['runway'] });
    await wait(savedFiltersDelay * 3);
    expect(methods()).toEqual(['GET']);
  });

  it('shows when nothing is saved and the address holds filters', async () => {
    await mountPage(link({ regions: ['national'] }));

    expect(saved.offer.value).toBe(true);
  });

  it('does not show before the saved read has answered, so it never flashes', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    let release!: () => void;
    readGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    await mountPage(link({ kinds: ['runway'] }));
    expect(saved.offer.value).toBe(false);
    await wait(savedFiltersDelay * 3);
    expect(saved.offer.value).toBe(false);

    release();
    await flushPromises();
    expect(saved.offer.value).toBe(true);
  });

  it('does not show before the session may read, and shows once it may', async () => {
    canRead.value = false;
    await mountPage(link({ kinds: ['runway'] }));
    expect(saved.offer.value).toBe(false);
    expect(sent).toEqual([]);

    canRead.value = true;
    await flushPromises();
    expect(saved.offer.value).toBe(true);
  });

  it('does not show when the link’s filters equal the saved set, in any order', async () => {
    stored = { filters: filtersOf({ kinds: ['runway', 'market'], regions: ['national'] }), updatedAtUtc: at };

    await mountPage(link({ kinds: ['market', 'runway'], regions: ['national'] }));

    expect(saved.offer.value).toBe(false);
  });

  it('does not show for an address with no filter, saved set or none', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    await mountPage();
    expect(saved.offer.value).toBe(false);
    wrapper!.unmount();
    wrapper = undefined;
    stored = null;
    held.value = {};

    await mountPage();

    expect(saved.offer.value).toBe(false);
  });

  it('does not show for a link whose filters the page reads as none', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    held.value = {};

    await mountPage('regions=nowhere');

    expect(saved.offer.value).toBe(false);
  });

  it('does not show when the saved read fails, and the page still works', async () => {
    failing = 500;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await mountPage(link({ kinds: ['runway'] }));

    expect(saved.offer.value).toBe(false);
    await choose({ kinds: ['runway', 'market'] });
    await wait(savedFiltersDelay);
    expect(held.value).toEqual({ kinds: ['runway', 'market'] });
    // The stored set was never read, so the pick is kept rather than written over it.
    expect(writes()).toEqual([]);
  });

  it('Save writes the link’s filters now, once, and the question goes', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    await mountPage(link({ kinds: ['runway'], cities: ['almaty'], q: 'silk' }));

    saved.acceptOffer();
    await flushPromises();

    expect(saved.offer.value).toBe(false);
    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({ filters: filtersOf({ kinds: ['runway'], cities: ['almaty'] }) });
    expect(stored?.filters).toEqual(filtersOf({ kinds: ['runway'], cities: ['almaty'] }));
    await wait(savedFiltersDelay * 3);
    expect(writes()).toHaveLength(1);
  });

  it('Not now writes nothing, and the next change of any filter saves the whole current set once', async () => {
    stored = { filters: filtersOf({ kinds: ['market'] }), updatedAtUtc: at };
    await mountPage(link({ kinds: ['runway'], cities: ['almaty'] }));

    saved.declineOffer();
    await flushPromises();
    await wait(savedFiltersDelay * 3);

    expect(saved.offer.value).toBe(false);
    expect(writes()).toEqual([]);
    expect(stored?.filters).toEqual(filtersOf({ kinds: ['market'] }));

    await choose({ kinds: ['runway'], cities: ['almaty'], stages: ['shortlisted'] });
    await wait(savedFiltersDelay);

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual({
      filters: filtersOf({ kinds: ['runway'], cities: ['almaty'], stages: ['shortlisted'] }),
    });
  });

  it('is withdrawn by a change of a filter, which saves as usual, and by Clear all', async () => {
    await mountPage(link({ kinds: ['runway'] }));
    expect(saved.offer.value).toBe(true);

    await choose({ kinds: ['runway', 'market'] });
    expect(saved.offer.value).toBe(false);
    await wait(savedFiltersDelay);
    expect(writes()).toHaveLength(1);
    wrapper!.unmount();
    wrapper = undefined;

    stored = null;
    await mountPage(link({ kinds: ['runway'] }));
    expect(saved.offer.value).toBe(true);
    held.value = {};
    saved.clear();
    await flushPromises();
    expect(saved.offer.value).toBe(false);
  });

  it('remembers Not now for the tab, per organization, for that exact set: a remount on the same address does not ask again', async () => {
    const search = link({ kinds: ['runway', 'market'] });
    await mountPage(search);
    saved.declineOffer();
    await flushPromises();
    expect(window.sessionStorage.getItem(declinedKey(ORG))).toBe(
      savedFiltersText({ regions: [], kinds: ['runway', 'market'], stages: [], cities: [], sources: [] }),
    );
    wrapper!.unmount();
    wrapper = undefined;

    // A refresh of the same tab on the same address: the same filters, no question.
    await mountPage(search);
    expect(held.value).toEqual({ kinds: ['runway', 'market'] });
    expect(saved.offer.value).toBe(false);
    wrapper!.unmount();
    wrapper = undefined;

    // The same choices in another order are the same set.
    await mountPage(link({ kinds: ['market', 'runway'] }));
    expect(saved.offer.value).toBe(false);
    wrapper!.unmount();
    wrapper = undefined;

    // Another set in the address asks again.
    await mountPage(link({ kinds: ['runway'] }));
    expect(saved.offer.value).toBe(true);
    wrapper!.unmount();
    wrapper = undefined;

    // Another organization asks for its own.
    await mountPage(link({ kinds: ['runway', 'market'] }), 'another-organization');
    expect(saved.offer.value).toBe(true);
    expect(window.sessionStorage.getItem(declinedKey('another-organization'))).toBeNull();
  });

  it('asks again in a new tab, which has no memory of Not now', async () => {
    const search = link({ kinds: ['runway'] });
    await mountPage(search);
    saved.declineOffer();
    wrapper!.unmount();
    wrapper = undefined;
    window.sessionStorage.clear();

    await mountPage(search);

    expect(saved.offer.value).toBe(true);
  });

  it('works without storage: Not now still holds for the page, and nothing throws', async () => {
    const blocked = () => {
      throw new Error('storage is blocked');
    };
    vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked, clear: blocked });
    const search = link({ kinds: ['runway'] });

    await mountPage(search);
    expect(saved.offer.value).toBe(true);
    saved.declineOffer();
    await flushPromises();
    expect(saved.offer.value).toBe(false);
    wrapper!.unmount();
    wrapper = undefined;

    // Nothing remembered it, so the next open asks again; the filters work as before.
    await mountPage(search);
    expect(saved.offer.value).toBe(true);
    await choose({ kinds: ['runway', 'market'] });
    await wait(savedFiltersDelay);
    expect(writes()).toHaveLength(1);
  });
});

describe('the route', () => {
  it('is the organization’s own', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(new URL(String(input), 'https://localhost').pathname);
        return Response.json({ data: null });
      }),
    );

    await mountPage();

    expect(calls).toEqual([PATH]);
  });

  it('reads nothing while no organization is known', async () => {
    await mountPage('', '');

    expect(sent).toEqual([]);
  });
});
