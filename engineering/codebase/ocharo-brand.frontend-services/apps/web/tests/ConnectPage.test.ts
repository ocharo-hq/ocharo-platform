import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ConnectPage from '../src/presentation/brand/ConnectPage.vue';
import { mountInBrand } from './helpers/BrandApp';
import { serveBrandReads } from './helpers/BrandFixtures';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('Connect', () => {
  it('copies each address and sample exactly as it is shown', async () => {
    serveBrandReads();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const { wrapper } = await mountInBrand(ConnectPage);
    mounted.push(wrapper);
    await flushPromises();
    const copy = async (label: string) => {
      await wrapper.get(`button[aria-label="${label}"]`).trigger('click');
      await flushPromises();
      return write.mock.lastCall?.[0];
    };
    const origin = window.location.origin;
    expect(await copy('Copy the On light address')).toBe(`${origin}/api/public/brand/logo/on-light`);
    expect(await copy('Copy the JSON kit address')).toBe(`${origin}/api/public/brand?locale=en`);
    expect(await copy('Copy the exact release address')).toBe(`${origin}/api/public/brand/releases/1`);
    expect(await copy('Copy the CSS tokens address')).toBe(`${origin}/api/public/brand/tokens.css`);
    expect(await copy('Copy the image sample')).toBe(wrapper.findAll('pre')[0]!.text());
    expect(await copy('Copy the stylesheet sample')).toBe(wrapper.findAll('pre')[1]!.text());
    // Six logo slots, three data addresses and two samples.
    expect(wrapper.findAllComponents({ name: 'CopyButton' })).toHaveLength(11);
  });
});
