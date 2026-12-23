import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref, type Ref } from 'vue';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import type { AddressFilterQuery } from '@/application/events/hooks/UseAddressFilters';
import { savedFiltersDelay, useSavedFilters } from '@/application/events/hooks/UseSavedFilters';
import { createSavedFiltersClient } from '@/integration/events/SavedFiltersClient';
import { eventsRouter } from './helpers/EventsRouter';

const ORG = '11111111-1111-4111-8111-111111111111';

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
  readonly kinds: readonly string[];
  readonly keepalive: boolean;
  readonly signal: AbortSignal | null;
}
let sent: Sent[] = [];
let stored: ReturnType<typeof filtersOf> | null = null;
/** Releases the calls held by method, in the order they were made; a method not held answers at once. */
let held: { GET?: Array<() => void>; PUT?: Array<() => void> } = {};
let pages: VueWrapper[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
  forgetSavedFilters();
  sent = [];
  stored = null;
  held = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase() as 'GET' | 'PUT';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as { filters: typeof stored }) : null;
      sent.push({
        method,
        kinds: body?.filters?.kinds ?? [],
        keepalive: init?.keepalive === true,
        signal: init?.signal ?? null,
      });
      // The answer is what the server held when the request arrived, however late it is delivered.
      if (method === 'PUT') stored = body!.filters;
      const answer = stored;
      const queue = held[method];
      if (queue) await new Promise<void>((resolve) => queue.push(resolve));
      return Response.json({ data: answer && { filters: answer, updatedAtUtc: '2026-11-22T09:30:00Z' } });
    }),
  );
});
afterEach(async () => {
  pages.splice(0).forEach((page) => page.unmount());
  await flushPromises();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Mounts a page that keeps its filters in `filters`, as the Feed and the Calendar do. */
async function openPage(search = '') {
  const filters: Ref<AddressFilterQuery> = ref({});
  if (search) filters.value = Object.fromEntries(new URLSearchParams(search));
  const router = await eventsRouter(`/organizations/${ORG}/events${search ? `?${search}` : ''}`);
  let controls!: ReturnType<typeof useSavedFilters>;
  const page = mount(
    defineComponent({
      setup() {
        controls = useSavedFilters({
          organizationId: () => ORG,
          canRead: () => true,
          write: () => filters.value,
          read: (query) => (filters.value = { ...query }),
        });
        return () => null;
      },
    }),
    { global: { plugins: [router] } },
  );
  pages.push(page);
  await flushPromises();
  const choose = async (kinds: string[]) => {
    filters.value = kinds.length ? { kinds } : {};
    await flushPromises();
  };
  const close = async () => {
    pages = pages.filter((other) => other !== page);
    page.unmount();
    await flushPromises();
  };
  return { filters, controls, choose, close };
}
const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await flushPromises();
};
const release = async (method: 'GET' | 'PUT') => {
  held[method]!.shift()!();
  await flushPromises();
};
const calls = () => sent.map((call) => [call.method, ...call.kinds].join(' '));

describe('a pick made while the first read is out', () => {
  const saved = filtersOf({ kinds: ['market'], cities: ['almaty'] });
  /** Opens a page whose read is held over `saved`, and picks on it as the card does: one filter more. */
  async function openUnread(search = '') {
    stored = saved;
    held.GET = [];
    const page = await openPage(search);
    const pick = async (next: AddressFilterQuery) => {
      page.filters.value = { ...page.filters.value, ...next };
      await flushPromises();
    };
    return { ...page, pick };
  }

  it('is shown at once and written only when the read answers, over the stored set', async () => {
    const page = await openUnread();

    await page.pick({ regions: ['national'] });
    await wait(savedFiltersDelay * 3);
    expect(page.filters.value).toEqual({ regions: ['national'] });
    expect(calls()).toEqual(['GET']);
    await release('GET');

    expect(stored).toEqual({ ...saved, regions: ['national'] });
    expect(page.filters.value).toEqual({ regions: ['national'], kinds: ['market'], cities: ['almaty'] });
    expect(calls()).toEqual(['GET', 'PUT market']);
  });

  it('lays several picks over it, each filter the person changed and no other', async () => {
    const page = await openUnread();

    await page.pick({ regions: ['national'] });
    await page.pick({ kinds: ['runway'] });
    await page.pick({ kinds: ['runway', 'festival'] });
    await release('GET');
    await wait(savedFiltersDelay);

    expect(stored).toEqual({ ...saved, regions: ['national'], kinds: ['runway', 'festival'] });
    expect(calls()).toEqual(['GET', 'PUT runway festival']);
  });

  it('writes nothing when the person took it back, and shows the stored set', async () => {
    const page = await openUnread();

    await page.pick({ regions: ['national'] });
    await page.pick({ regions: [] });
    await release('GET');
    await wait(savedFiltersDelay);

    expect(calls()).toEqual(['GET']);
    expect(page.filters.value).toEqual({ kinds: ['market'], cities: ['almaty'] });
  });

  it('lays a pick on a link’s page over it too, the link’s other filters not being the person’s', async () => {
    const page = await openUnread('stages=shortlisted');

    await page.pick({ regions: ['national'] });
    await release('GET');
    await wait(savedFiltersDelay);

    expect(stored).toEqual({ ...saved, regions: ['national'] });
  });

  it('clears all at "Clear all", a pick made after it standing alone', async () => {
    const page = await openUnread();

    await page.pick({ regions: ['national'] });
    page.filters.value = {};
    page.controls.clear();
    await flushPromises();
    await page.pick({ sources: ['fashion'] });
    await release('GET');
    await wait(savedFiltersDelay);

    expect(stored).toEqual(filtersOf({ sources: ['fashion'] }));
  });

  it('is sent after the read although its page was left meanwhile', async () => {
    const page = await openUnread();

    await page.pick({ regions: ['national'] });
    await page.close();
    await release('GET');

    expect(stored).toEqual({ ...saved, regions: ['national'] });
  });

  it('is not sent blind as the tab is left', async () => {
    const page = await openUnread();
    await page.pick({ regions: ['national'] });

    window.dispatchEvent(new Event('pagehide'));
    await flushPromises();

    expect(calls()).toEqual(['GET']);
    expect(stored).toEqual(saved);
  });
});

describe('a read overtaken by a write (E5)', () => {
  it('keeps what was written, so switching back to the older set is saved again', async () => {
    stored = filtersOf({ kinds: ['market'] });
    const first = await openPage();
    await first.close();
    held.GET = [];
    const page = await openPage();

    await page.choose(['runway']);
    await wait(savedFiltersDelay);
    await release('GET');
    await page.choose(['market']);
    await wait(savedFiltersDelay);

    expect(calls()).toEqual(['GET', 'GET', 'PUT runway', 'PUT market']);
    expect(stored?.kinds).toEqual(['market']);
  });
});

describe('two pages of one organization (E6)', () => {
  it('reads only once the write the closed page left behind has answered', async () => {
    stored = filtersOf({ kinds: ['market'] });
    held.PUT = [];
    const feed = await openPage();
    await feed.choose(['runway']);
    await feed.close();

    const calendar = await openPage();
    expect(calls()).toEqual(['GET', 'PUT runway']);

    await release('PUT');
    expect(calls()).toEqual(['GET', 'PUT runway', 'GET']);
    expect(calendar.filters.value).toEqual({ kinds: ['runway'] });
  });

  it('asks nothing about a link that holds the set the closed page was still saving', async () => {
    stored = filtersOf({ kinds: ['market', 'runway'] });
    held.PUT = [];
    const feed = await openPage();
    await feed.choose(['runway']);
    await feed.close();

    const calendar = await openPage('kinds=runway');
    await release('PUT');

    expect(calendar.controls.offer.value).toBe(false);
  });

  it('sends a change still waiting on the other page before it reads', async () => {
    stored = filtersOf({ kinds: ['market'] });
    const feed = await openPage();
    await feed.choose(['runway']);

    const calendar = await openPage();

    expect(calls()).toEqual(['GET', 'PUT runway', 'GET']);
    expect(calendar.filters.value).toEqual({ kinds: ['runway'] });
  });
});

describe('writes in order (E7)', () => {
  it('sends a later set only once the one underway has answered, and only the latest', async () => {
    held.PUT = [];
    const page = await openPage();
    await page.choose(['market']);
    await wait(savedFiltersDelay);
    await page.choose(['runway']);
    await wait(savedFiltersDelay);
    await page.choose(['festival']);
    await wait(savedFiltersDelay);
    expect(calls()).toEqual(['GET', 'PUT market']);

    await release('PUT');
    expect(calls()).toEqual(['GET', 'PUT market', 'PUT festival']);
  });

  it('sends a waiting change the moment the tab is left, on a request that outlives it', async () => {
    const page = await openPage();
    await page.choose(['market']);

    window.dispatchEvent(new Event('pagehide'));
    await flushPromises();

    expect(sent.at(-1)).toMatchObject({ method: 'PUT', kinds: ['market'], keepalive: true });
    await wait(savedFiltersDelay * 2);
    expect(calls()).toEqual(['GET', 'PUT market']);
  });

  it('sends the latest set in place of the write underway when the tab is left, so the older cannot land last', async () => {
    held.PUT = [];
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const page = await openPage();
    await page.choose(['market']);
    await wait(savedFiltersDelay);
    await page.choose(['runway']);

    window.dispatchEvent(new Event('pagehide'));
    await flushPromises();

    expect(calls()).toEqual(['GET', 'PUT market', 'PUT runway']);
    expect(sent.slice(1).map((call) => call.signal?.aborted)).toEqual([true, false]);
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  });

  it('leaves the write underway alone when the tab is left with nothing newer', async () => {
    held.PUT = [];
    const page = await openPage();
    await page.choose(['market']);
    await wait(savedFiltersDelay);

    window.dispatchEvent(new Event('pagehide'));
    await flushPromises();

    expect(calls()).toEqual(['GET', 'PUT market']);
    expect(sent[1]!.signal?.aborted).toBe(false);
  });

  it('keeps only a write alive past its tab, never a read', async () => {
    const client = createSavedFiltersClient(ORG);

    await client.read();
    await client.write(filtersOf({ kinds: ['market'] }));

    expect(sent.map((call) => call.keepalive)).toEqual([false, true]);
  });
});
