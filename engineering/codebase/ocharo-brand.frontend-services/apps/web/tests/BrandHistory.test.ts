import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient, wodEnvelope } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi, createBrandApi } from '../src/integration/brand';
import OverviewPage from '../src/presentation/brand/OverviewPage.vue';
import { mountInBrand } from './helpers/BrandApp';
import { serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const person = { subject: 's', name: 'Aziz' };
/** `count` releases counting down from `from`, as one page of the API. */
const releases = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({
    version: from - index,
    publishedAt: '2027-01-01T00:00:00Z',
    note: '',
    changes: ['Colors'],
    ...(index === 0 ? { publishedBy: person } : {}),
  }));
const revisions = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({
    revision: from - index,
    savedAt: '2027-01-01T00:00:00Z',
    summary: `Change ${from - index}`,
    ...(index === 0 ? { savedBy: person } : {}),
  }));

async function open(firstReleases = releases(60, 50), firstHistory = revisions(70, 50)) {
  serveBrandReads();
  vi.mocked(brandApi.releases).mockResolvedValue(ResultExtensions.ok(firstReleases));
  vi.spyOn(brandApi, 'history').mockResolvedValue(ResultExtensions.ok(firstHistory));
  const { wrapper, brand } = await mountInBrand(OverviewPage);
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, brand };
}
const card = (wrapper: VueWrapper, heading: string) => wrapper.get(`[aria-labelledby="${heading}"]`);
const rows = (wrapper: VueWrapper, heading: string) => card(wrapper, heading).findAll('li');
const more = (wrapper: VueWrapper, label: string) => wrapper.find(`button[aria-label="${label}"]`);

describe('Older releases and saved versions', () => {
  it('asks the API for the rows before one', async () => {
    const urls: string[] = [];
    const api = createBrandApi(
      createApiClient({
        envelope: wodEnvelope,
        retry: false,
        fetch: ((input: RequestInfo | URL) => {
          urls.push(String(input));
          return Promise.resolve(Response.json({ data: [] }));
        }) as typeof globalThis.fetch,
      }),
    );
    await api.releases();
    await api.releases(undefined, 11);
    await api.history();
    await api.history(undefined, 21);
    expect(urls).toEqual([
      '/api/brand/releases',
      '/api/brand/releases?before=11',
      '/api/brand/history',
      '/api/brand/history?before=21',
    ]);
  });

  it.each([
    ['releases-heading', 'Show more releases', releases(10, 10), 11],
    ['history-heading', 'Show more saved versions', revisions(20, 20), 21],
  ] as const)('adds the next page under %s until there is none', async (heading, label, older, before) => {
    const { wrapper } = await open();
    const read = heading === 'releases-heading' ? brandApi.releases : brandApi.history;
    vi.mocked(read).mockResolvedValueOnce(ResultExtensions.ok(older as never));
    expect(rows(wrapper, heading)).toHaveLength(50);
    await more(wrapper, label).trigger('click');
    await flushPromises();
    expect(vi.mocked(read).mock.lastCall?.[1]).toBe(before);
    expect(rows(wrapper, heading)).toHaveLength(50 + older.length);
    expect(more(wrapper, label).exists()).toBe(false);
  });

  it('offers no more after a short first page', async () => {
    const { wrapper } = await open(releases(3, 3), revisions(4, 4));
    expect(more(wrapper, 'Show more releases').exists()).toBe(false);
    expect(more(wrapper, 'Show more saved versions').exists()).toBe(false);
  });

  it('starts the list over when a newer release arrives', async () => {
    const { wrapper, brand } = await open();
    vi.mocked(brandApi.releases).mockResolvedValueOnce(ResultExtensions.ok(releases(10, 10)));
    await more(wrapper, 'Show more releases').trigger('click');
    await flushPromises();
    vi.mocked(brandApi.releases).mockResolvedValue(ResultExtensions.ok(releases(61, 50)));
    await brand.refresh();
    await settleBrandReads();
    expect(rows(wrapper, 'releases-heading')).toHaveLength(50);
    expect(more(wrapper, 'Show more releases').exists()).toBe(true);
  });

  it('names who published and who saved, and nobody on an older row', async () => {
    const { wrapper } = await open(releases(3, 3), revisions(4, 4));
    const [latest, earlier] = rows(wrapper, 'releases-heading');
    expect(latest!.text()).toContain('by Aziz');
    expect(earlier!.text()).not.toContain('by ');
    const [saved, before] = rows(wrapper, 'history-heading');
    expect(saved!.text()).toContain('Revision 4');
    expect(saved!.text()).toContain('by Aziz');
    expect(saved!.text()).toContain('Change 4');
    expect(before!.text()).not.toContain('by ');
  });
});
