import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountBrand } from './helpers/BrandApp';
import { serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Brand as a production build runs it, with the app menu open; `runtimeConfig` is what startup is served. */
async function openAppMenu(runtimeConfig?: Record<string, string>) {
  vi.stubEnv('DEV', false);
  serveBrandReads();
  const { wrapper } = await mountBrand('/', runtimeConfig ? { runtimeConfig } : {});
  mounted.push(wrapper);
  await settleBrandReads();
  await wrapper.get('header button[aria-label="Ocharo apps — Brand"]').trigger('click');
  await flushPromises();
  expect(document.body.textContent).toContain('Ocharo apps');
}

const addresses = () => [...document.body.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')!);

describe('The app menu of a production build', () => {
  it.each([
    ['empty runtime settings', {}],
    ['no startup resolution', undefined],
  ])('links nothing to the visitor’s own computer with %s', async (_, runtimeConfig) => {
    await openAppMenu(runtimeConfig);
    expect(addresses().filter((address) => address.includes('localhost'))).toEqual([]);
  });

  it('lists only the apps that were given an address', async () => {
    await openAppMenu({ OCHARO_DESK_URL: 'https://desk.example.test/' });
    expect(addresses().filter((address) => address.startsWith('https:'))).toEqual(['https://desk.example.test/']);
  });
});
