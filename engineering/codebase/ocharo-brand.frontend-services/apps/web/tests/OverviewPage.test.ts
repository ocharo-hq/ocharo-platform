import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { PublicBrand } from '../src/domain/brand/BrandModels';
import { brandApi } from '../src/integration/brand';
import OverviewPage from '../src/presentation/brand/OverviewPage.vue';
import { mountInBrand } from './helpers/BrandApp';
import { serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { press } from './helpers/Page';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function open(kit?: PublicBrand) {
  serveBrandReads();
  if (kit) vi.mocked(brandApi.publicKit).mockResolvedValue(ResultExtensions.ok(kit));
  const { wrapper, brand } = await mountInBrand(OverviewPage);
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, brand };
}
const release = { version: 4, publishedAt: '2027-01-01T00:00:00Z', note: 'Spring colors', changes: ['Colors'] };
const noteInput = (wrapper: VueWrapper) => wrapper.get<HTMLInputElement>('input[aria-label="Release note"]');

describe('Publishing', () => {
  it('asks first, then publishes the draft with the note and clears it', async () => {
    const { wrapper } = await open();
    const publish = vi.spyOn(brandApi, 'publish').mockResolvedValue(ResultExtensions.ok(release));
    await noteInput(wrapper).setValue('Spring colors');
    await press('Publish');
    expect(document.body.textContent).toContain('Publish these changes?');
    await press('Not yet');
    expect(publish).not.toHaveBeenCalled();
    await press('Publish');
    await press('Publish release');
    await settleBrandReads();
    expect(publish).toHaveBeenCalledExactlyOnceWith(4, 'Spring colors');
    expect(noteInput(wrapper).element.value).toBe('');
  });

  it('keeps the release note when the publish is refused', async () => {
    const { wrapper } = await open();
    const publish = vi
      .spyOn(brandApi, 'publish')
      .mockResolvedValue(ResultExtensions.fail({ ...ApiFailureFactory.create('http'), status: 409 }));
    await noteInput(wrapper).setValue('Spring colors');
    await press('Publish');
    await press('Publish release');
    await settleBrandReads();
    expect(publish).toHaveBeenCalledOnce();
    expect(noteInput(wrapper).element.value).toBe('Spring colors');
  });
});

describe('Live logos', () => {
  const kit = (number: number, over: Partial<PublicBrand> = {}, sha256 = 'aaa'): PublicBrand => ({
    name: 'Ocharo',
    release: number,
    publishedAt: '2027-01-01T00:00:00Z',
    logos: { 'on-light': { url: '/u', fileUrl: '/f', contentType: 'image/png', sha256, fromAppearance: false } },
    palette: [],
    links: [],
    ...over,
  });
  const appearance = { id: 'navruz', name: 'Navruz', startsAt: '2027-03-20T19:00:00Z', endsAt: '2027-03-23T19:00:00Z' };

  it('changes the preview address with the release, the running event and its file', async () => {
    const { wrapper, brand } = await open(kit(2));
    const source = () =>
      new URL(wrapper.get('img[alt="On light — on light background"]').attributes('src')!, 'https://x');
    const read = async (next: PublicBrand) => {
      vi.mocked(brandApi.publicKit).mockResolvedValue(ResultExtensions.ok(next));
      await brand.refresh();
      await flushPromises();
      return source().search;
    };
    expect(source().pathname).toBe('/api/public/brand/logo/on-light');
    expect(source().searchParams.get('preview')).toBe('true');
    expect(source().searchParams.get('release')).toBe('2');
    const first = source().search;
    const published = await read(kit(3));
    expect(published).not.toBe(first);
    const running = await read(kit(3, { appearance }));
    expect(source().searchParams.get('event')).toBe('navruz');
    expect(running).not.toBe(published);
    expect(await read(kit(3, { appearance }, 'bbb'))).not.toBe(running);
  });
});
