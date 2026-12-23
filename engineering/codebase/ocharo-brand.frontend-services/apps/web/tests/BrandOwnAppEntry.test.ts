import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadOcharoApps } from '../src/application/shared/UseOcharoApps';
import { mountBrand, stubBrandHost } from './helpers/BrandApp';
import { serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';

/** The page's own address, which happy-dom lets a test set. */
const serveFrom = (url: string) =>
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(url);
const home = window.location.href;

let mounted: VueWrapper | undefined;
beforeEach(() => {
  serveFrom('https://brand.example.test/');
  vi.stubEnv('DEV', false);
});
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  document.body.innerHTML = '';
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  serveFrom(home);
});

describe('Brand’s own entry in the app menu', () => {
  it.each([
    ['empty runtime settings', {}],
    ['no startup resolution', undefined],
  ])('is marked as the open app with %s', async (_, runtimeConfig) => {
    serveBrandReads();
    const { wrapper } = await mountBrand('/', runtimeConfig ? { runtimeConfig } : {});
    mounted = wrapper;
    await settleBrandReads();

    await wrapper.get('header button[aria-label="Ocharo apps — Brand"]').trigger('click');
    await flushPromises();

    expect(document.body.querySelector('button[aria-current="true"]')?.textContent).toContain('Brand');
  });

  it('stands at the address Brand is served from', async () => {
    stubBrandHost({ runtimeConfig: {} });

    expect((await loadOcharoApps()).addresses).toEqual({ brand: 'https://brand.example.test/' });
  });

  it('takes the configured address ahead of that one', async () => {
    stubBrandHost({ runtimeConfig: { OCHARO_BRAND_URL: 'https://brand.configured.test/' } });

    expect((await loadOcharoApps()).addresses.brand).toBe('https://brand.configured.test/');
  });
});
