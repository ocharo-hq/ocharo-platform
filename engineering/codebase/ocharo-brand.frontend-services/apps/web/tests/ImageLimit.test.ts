import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi } from '../src/integration/brand';
import { revalidateSession } from '../src/integration/common/IdentitySession';
import LogosPage from '../src/presentation/brand/LogosPage.vue';
import { mountInBrand } from './helpers/BrandApp';
import { draftView, logoVersion, serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { memberSession, serveSession } from './helpers/Sessions';

const Refusal =
  'That image is over 20 megapixels or 8192 pixels a side. Resize it and upload again; your changes are still kept.';

const mounted: VueWrapper[] = [];
beforeEach(() => serveBrandReads(draftView(3, [])));
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function open() {
  const upload = vi.spyOn(brandApi, 'upload').mockResolvedValue(ResultExtensions.ok(logoVersion()));
  const { wrapper, brand } = await mountInBrand(LogosPage);
  mounted.push(wrapper);
  await settleBrandReads();
  return { wrapper, brand, upload };
}

async function choose(wrapper: VueWrapper) {
  const input = wrapper.get('input[type="file"]');
  const file = new File(['x'], 'spring.png', { type: 'image/png' });
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
  await input.trigger('change');
  await settleBrandReads();
}

/** The browser reads every chosen file as a picture of this size. */
function reads(width: number, height: number) {
  const close = vi.fn();
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width, height, close }));
  return close;
}

describe('An image over the limits', () => {
  it('is named on the page before anything is chosen', async () => {
    const { wrapper } = await open();

    expect(wrapper.text()).toContain('up to 20 megapixels and 8192 pixels a side');
  });

  it.each([
    ['too wide', 8193, 100],
    ['too tall', 100, 8193],
    ['too many pixels', 5000, 4001],
  ])('is told before the upload, which is not sent, when it is %s', async (_, width, height) => {
    const { wrapper, brand, upload } = await open();
    const close = reads(width, height);

    await choose(wrapper);

    expect(upload).not.toHaveBeenCalled();
    expect(brand.error.value).toBe(Refusal);
    expect(close).toHaveBeenCalled();
  });

  it.each([
    ['a side at the limit', 8192, 100],
    ['the pixels at the limit', 5000, 4000],
  ])('is not what a picture with %s is', async (_, width, height) => {
    const { wrapper, upload } = await open();
    reads(width, height);

    await choose(wrapper);

    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('is left to the server when the browser cannot read the size', async () => {
    const { wrapper, upload } = await open();
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('not an image')));

    await choose(wrapper);

    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for a person who left the tab while the size was read', async () => {
    const { wrapper, upload } = await open();
    let answer!: (bitmap: unknown) => void;
    vi.stubGlobal('createImageBitmap', () => new Promise((resolve) => (answer = resolve)));
    await choose(wrapper);

    serveSession(memberSession('second-sub'));
    await revalidateSession();
    answer({ width: 10, height: 10, close: vi.fn() });
    await flushPromises();

    expect(upload).not.toHaveBeenCalled();
  });
});
