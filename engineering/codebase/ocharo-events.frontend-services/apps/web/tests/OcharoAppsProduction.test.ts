import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountEvents, OrganizationId } from './helpers/EventsApp';

let mounted: VueWrapper | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  document.body.innerHTML = '';
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Events as a production build runs it, with the app menu open; `runtimeConfig` is what startup is served. */
async function openAppMenu(runtimeConfig?: Record<string, string>) {
  vi.stubEnv('DEV', false);
  const { wrapper } = await mountEvents(
    `/organizations/${OrganizationId}/events`,
    runtimeConfig ? { runtimeConfig } : {},
  );
  mounted = wrapper;
  await flushPromises();
  await wrapper.get('header button[aria-label="Ocharo apps — Events"]').trigger('click');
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
