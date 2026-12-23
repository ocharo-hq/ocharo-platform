import { ref, shallowRef } from 'vue';
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { ocharoAppsPlugin } from '@/application/common/hooks/UseOcharoApps';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import OverviewPage from '@/presentation/common/pages/OverviewPage.vue';

let wrapper: VueWrapper | undefined;
afterEach(() => wrapper?.unmount());

async function open(addresses: Record<string, string> = {}) {
  const getDesigns = vi.fn(async () => ({ ok: true, value: { items: [], total: 0 } }));
  const refresh = vi.fn();
  wrapper = mount(OverviewPage, {
    props: {
      access: {
        api: { getDesigns },
        session: ref({ sessionId: 'session' }),
        invalidated: ref(false),
        busy: ref(false),
      } as unknown as AccessControls,
      workspace: {
        organization: shallowRef({ id: 'org', name: 'Ocharo' }),
        drafts: ref([]),
        media: ref([]),
        brands: ref([]),
        isWaiting: () => false,
        pageError: () => null,
        refresh,
      } as unknown as WorkspaceControls,
    },
    global: {
      plugins: [
        ocharoAppsPlugin(addresses),
        queryPlugin(createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } })),
      ],
      stubs: { RouterLink: RouterLinkStub },
    },
  });
  await flushPromises();
  return { getDesigns, refresh };
}
const hrefs = () => wrapper!.findAll('a[href]').map((link) => link.attributes('href'));
const routes = () => wrapper!.findAllComponents(RouterLinkStub).map((link) => link.props('to'));

describe('Overview connections', () => {
  it('links the other apps it has an address for, and claims no status for any', async () => {
    await open({ studio: 'https://studio.example.test/studio', marketing: 'https://marketing.example.test/' });

    expect(wrapper!.text()).not.toMatch(/Planned|Not connected|not connected here/);
    expect(hrefs()).toEqual(
      expect.arrayContaining(['https://studio.example.test/studio', 'https://marketing.example.test/']),
    );
    expect(routes()).toContain('/organizations/org/integrations');
  });

  it('offers no app link where the environment names no address', async () => {
    await open();

    expect(hrefs()).toEqual([]);
    expect(wrapper!.find('.overview-horizon').exists()).toBe(false);
    expect(routes()).toContain('/organizations/org/integrations');
  });

  it('moves to its sections by router links', async () => {
    await open();

    expect(routes()).toEqual(
      expect.arrayContaining([
        '/organizations/org/catalogue',
        '/organizations/org/business-cards',
        '/organizations/org/media',
        '/organizations/org/content',
        '/organizations/org/brands',
      ]),
    );
  });

  it('refreshes the workspace reads with the design totals', async () => {
    const { getDesigns, refresh } = await open();

    await wrapper!
      .findAll('button')
      .find((button) => button.text() === 'Refresh')!
      .trigger('click');
    await flushPromises();

    expect(refresh).toHaveBeenCalledOnce();
    expect(getDesigns).toHaveBeenCalledTimes(4);
  });
});
