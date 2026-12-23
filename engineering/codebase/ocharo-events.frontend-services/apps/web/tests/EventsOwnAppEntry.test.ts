import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadOcharoApps } from '../src/application/common/hooks/UseOcharoApps';
import { mountEvents, OrganizationId, stubEventsHost } from './helpers/EventsApp';

/** The page's own address, which happy-dom lets a test set. */
const serveFrom = (url: string) =>
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(url);
const home = window.location.href;

let mounted: VueWrapper | undefined;
beforeEach(() => {
  serveFrom('https://events.example.test/');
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

describe('Events’ own entry in the app menu', () => {
  it.each([
    ['empty runtime settings', {}],
    ['no startup resolution', undefined],
  ])('is marked as the open app with %s', async (_, runtimeConfig) => {
    const { wrapper } = await mountEvents(
      `/organizations/${OrganizationId}/events`,
      runtimeConfig ? { runtimeConfig } : {},
    );
    mounted = wrapper;
    await flushPromises();

    await wrapper.get('header button[aria-label="Ocharo apps — Events"]').trigger('click');
    await flushPromises();

    expect(document.body.querySelector('button[aria-current="true"]')?.textContent).toContain('Events');
  });

  it('stands at the address Events is served from', async () => {
    stubEventsHost({ runtimeConfig: {} });

    expect((await loadOcharoApps()).addresses).toEqual({ events: 'https://events.example.test/' });
  });

  it('takes the configured address ahead of that one', async () => {
    stubEventsHost({ runtimeConfig: { OCHARO_EVENTS_URL: 'https://events.configured.test/' } });

    expect((await loadOcharoApps()).addresses.events).toBe('https://events.configured.test/');
  });
});
