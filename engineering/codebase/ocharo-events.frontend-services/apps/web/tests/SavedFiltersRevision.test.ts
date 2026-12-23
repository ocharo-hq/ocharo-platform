import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref, type Ref } from 'vue';

import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import type { AddressFilterQuery } from '@/application/events/hooks/UseAddressFilters';
import { savedFiltersDelay, useSavedFilters } from '@/application/events/hooks/UseSavedFilters';
import { eventsRouter } from './helpers/EventsRouter';

const ORG = '11111111-1111-4111-8111-111111111111';
const at = '2026-11-22T09:30:00Z';

type Filters = Record<'regions' | 'kinds' | 'stages' | 'cities' | 'sources', string[]>;
const filtersOf = (filters: Partial<Filters> = {}): Filters => ({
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
  readonly expectedRevision: number | undefined;
  readonly keepalive: boolean;
}
let sent: Sent[] = [];
/** The row the stubbed service holds, and its revision: 0 while there is none. */
let row: Filters | null = null;
let revision = 0;
/** Whether the service counts revisions; an older one neither answers one nor takes `expectedRevision`. */
let counts = true;
/** Whether every write is refused as stale, whatever it expects. */
let alwaysStale = false;
/** While set, a write waits here, held by the server and not applied yet. */
let held: Array<() => void> | null = null;
/** Whether the next write is taken and its answer then lost on the way back. */
let lost = false;
/** Whether the tab is gone: the service still takes a write, and no answer reaches the page. */
let gone = false;
/** Whether every write is refused as a bad request. */
let refusesAll = false;
const pages: VueWrapper[] = [];

const answer = () => ({
  data: row && { filters: row, updatedAtUtc: at },
  ...(counts ? { revision } : {}),
});
/** A save made from another device. */
const elsewhere = (filters: Partial<Filters>) => {
  row = filtersOf(filters);
  revision += 1;
};
const problem = (status: number, extra: object = {}) =>
  new Response(JSON.stringify({ title: 'Refused', status, ...extra }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

/** What the service does with a write. */
function take({ filters, expectedRevision }: { filters: Filters; expectedRevision?: number }): Response {
  if (refusesAll || (!counts && expectedRevision !== undefined)) return problem(400);
  if (alwaysStale || (expectedRevision !== undefined && expectedRevision !== revision)) return problem(409, answer());
  row = filters;
  revision += 1;
  return Response.json(answer());
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
  forgetSavedFilters();
  sent = [];
  row = null;
  revision = 0;
  counts = true;
  alwaysStale = false;
  held = null;
  lost = false;
  gone = false;
  refusesAll = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      const body =
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as { filters: Filters; expectedRevision?: number })
          : null;
      sent.push({
        method,
        kinds: body?.filters.kinds ?? [],
        expectedRevision: body?.expectedRevision,
        keepalive: init?.keepalive === true,
      });
      if (method === 'GET') return Response.json(answer());
      if (held) await new Promise<void>((resolve) => held!.push(resolve));
      const response = take(body!);
      if (gone) return new Promise<Response>(() => {});
      if (lost) {
        lost = false;
        throw new TypeError('Failed to fetch');
      }
      return response;
    }),
  );
});
afterEach(async () => {
  held = null;
  pages.splice(0).forEach((page) => page.unmount());
  await flushPromises();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function openPage() {
  const filters: Ref<AddressFilterQuery> = ref({});
  const router = await eventsRouter(`/organizations/${ORG}/events`);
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
  return { filters, controls, choose };
}
const wait = async (ms = savedFiltersDelay) => {
  await vi.advanceTimersByTimeAsync(ms);
  await flushPromises();
};
const release = async () => {
  held!.shift()!();
  await flushPromises();
};
const calls = () => sent.map((call) => [call.method, ...call.kinds].join(' '));
const expectations = () => sent.filter((call) => call.method === 'PUT').map((call) => call.expectedRevision);
const leaveTab = async () => {
  window.dispatchEvent(new Event('pagehide'));
  await flushPromises();
};

describe('a save names the revision it was made over', () => {
  it('sends the revision the read answered, then the one each save answered', async () => {
    row = filtersOf({ kinds: ['market'] });
    revision = 4;
    const page = await openPage();

    await page.choose(['runway']);
    await wait();
    await page.choose(['festival']);
    await wait();

    expect(expectations()).toEqual([4, 5]);
  });

  it('sends 0 when nothing is stored', async () => {
    const page = await openPage();

    await page.choose(['runway']);
    await wait();

    expect(expectations()).toEqual([0]);
    expect(row).toEqual(filtersOf({ kinds: ['runway'] }));
  });

  it('sends none to a service that answers none, so the app and the service roll out in any order', async () => {
    counts = false;
    const page = await openPage();

    await page.choose(['runway']);
    await wait();

    expect(expectations()).toEqual([undefined]);
    expect(row).toEqual(filtersOf({ kinds: ['runway'] }));
  });
});

describe('a save refused as stale', () => {
  it('reads again and sends the person’s newer choice on the new revision', async () => {
    row = filtersOf({ kinds: ['market'] });
    revision = 1;
    const page = await openPage();
    elsewhere({ kinds: ['festival'] });

    await page.choose(['runway']);
    await wait();

    expect(calls()).toEqual(['GET', 'PUT runway', 'GET', 'PUT runway']);
    expect(expectations()).toEqual([1, 2]);
    expect(row).toEqual(filtersOf({ kinds: ['runway'] }));
    expect(page.filters.value).toEqual({ kinds: ['runway'] });

    await page.choose(['conference']);
    await wait();
    expect(expectations()).toEqual([1, 2, 3]);
  });

  it('takes the server’s set when the person took their choice back, and shows it', async () => {
    row = filtersOf({ kinds: ['market'] });
    revision = 1;
    const page = await openPage();
    await page.choose(['market']);
    held = [];
    await page.choose(['runway']);
    await wait();
    await page.choose(['market']);
    await wait();
    elsewhere({ kinds: ['festival'] });

    await release();
    await wait(savedFiltersDelay * 3);

    expect(calls()).toEqual(['GET', 'PUT runway', 'GET']);
    expect(row).toEqual(filtersOf({ kinds: ['festival'] }));
    expect(page.filters.value).toEqual({ kinds: ['festival'] });
  });

  it('still clears when another device saved where the page had found nothing', async () => {
    const page = await openPage();
    elsewhere({ kinds: ['market'] });

    page.controls.clear();
    await flushPromises();

    expect(expectations()).toEqual([0, 1]);
    expect(row).toEqual(filtersOf());
  });

  it('gives up after three refusals, says so once, and tries again at the next change', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    row = filtersOf({ kinds: ['market'] });
    revision = 1;
    const page = await openPage();
    alwaysStale = true;

    await page.choose(['runway']);
    await wait();

    expect(expectations()).toHaveLength(3);
    expect(warned).toHaveBeenCalledTimes(1);

    alwaysStale = false;
    await page.choose(['festival']);
    await wait();
    expect(row).toEqual(filtersOf({ kinds: ['festival'] }));
  });
});

describe('a save whose answer is lost', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    row = filtersOf({ kinds: ['market'] });
    revision = 1;
  });

  it('keeps the choice the person then takes back, rather than the set the lost save left', async () => {
    const page = await openPage();
    await page.choose(['market']);
    lost = true;
    await page.choose(['market', 'runway']);
    await wait();
    expect(row).toEqual(filtersOf({ kinds: ['market', 'runway'] }));

    await page.choose(['market']);
    await wait(savedFiltersDelay * 3);

    expect(row).toEqual(filtersOf({ kinds: ['market'] }));
    expect(page.filters.value).toEqual({ kinds: ['market'] });
  });

  it('keeps a choice taken back while the lost save was still on its way', async () => {
    const page = await openPage();
    await page.choose(['market']);
    held = [];
    await page.choose(['market', 'runway']);
    await wait();
    await page.choose(['market']);
    await wait();

    const first = held.shift()!;
    held = null;
    lost = true;
    first();
    await wait(savedFiltersDelay * 3);

    expect(row).toEqual(filtersOf({ kinds: ['market'] }));
    expect(page.filters.value).toEqual({ kinds: ['market'] });
  });
});

describe('a service rolled back under an open tab', () => {
  beforeEach(() => {
    row = filtersOf({ kinds: ['market'] });
    revision = 4;
  });

  it('gets the refused save once more without a revision, and none names one afterwards', async () => {
    const page = await openPage();
    counts = false;

    await page.choose(['runway']);
    await wait();
    expect(row).toEqual(filtersOf({ kinds: ['runway'] }));

    await page.choose(['festival']);
    await wait();
    expect(expectations()).toEqual([4, undefined, undefined]);
    expect(row).toEqual(filtersOf({ kinds: ['festival'] }));
  });

  it('gets a set it still refuses once more and no further', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const page = await openPage();
    refusesAll = true;

    await page.choose(['runway']);
    await wait(savedFiltersDelay * 3);

    expect(expectations()).toEqual([4, undefined]);
    expect(warned).toHaveBeenCalledTimes(1);
  });
});

describe('the save of a tab being left', () => {
  it('goes again without a revision while one naming it is on its way, as nobody would hear a refusal', async () => {
    row = filtersOf({ kinds: ['market'] });
    revision = 1;
    const page = await openPage();
    held = [];
    await page.choose(['runway']);
    await wait();
    elsewhere({ kinds: ['festival'] });

    gone = true;
    await leaveTab();
    while (held.length) await release();

    expect(expectations()).toEqual([1, undefined]);
    expect(row).toEqual(filtersOf({ kinds: ['runway'] }));
  });

  it.each([
    ['the one it replaces is applied first', 0],
    ['the one it replaces is applied last', 1],
  ])('lands over the save the server already holds, when %s', async (_, second) => {
    row = filtersOf({ kinds: ['market'] });
    revision = 1;
    const page = await openPage();
    held = [];
    await page.choose(['runway']);
    await wait();
    await page.choose(['festival']);

    await leaveTab();
    const last = sent.at(-1)!;
    expect(last).toMatchObject({ method: 'PUT', kinds: ['festival'], keepalive: true });
    expect(last.expectedRevision).toBeUndefined();

    if (second === 0) await release();
    else {
      held!.splice(1)[0]!();
      await flushPromises();
    }
    await release();

    expect(row).toEqual(filtersOf({ kinds: ['festival'] }));
  });

  it('carries no revision for a change still waiting, as nothing would hear a refusal', async () => {
    row = filtersOf({ kinds: ['market'] });
    revision = 1;
    const page = await openPage();
    await page.choose(['runway']);
    elsewhere({ kinds: ['festival'] });

    await leaveTab();

    expect(expectations()).toEqual([undefined]);
    expect(row).toEqual(filtersOf({ kinds: ['runway'] }));
  });
});
