import { ref, shallowRef } from 'vue';
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';
import OverviewPage from '../src/presentation/common/pages/OverviewPage.vue';
import type { AccessControls } from '../src/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '../src/application/common/hooks/UseWorkspace';

let wrapper: VueWrapper;
afterEach(() => wrapper?.unmount());
async function render() {
  const getDesigns = vi.fn(async (_id: string, kind: string) => ({
    ok: true,
    value: { items: [], total: kind === 'catalogue' ? 2 : 3 },
  }));
  const organization = shallowRef({ id: 'org', name: 'Confirmed brand' });
  wrapper = mount(OverviewPage, {
    props: {
      access: {
        api: { getDesigns },
        session: ref({ sessionId: 'session' }),
        invalidated: ref(false),
        busy: ref(false),
        navigate: vi.fn(),
      } as unknown as AccessControls,
      workspace: {
        organization,
        drafts: ref([]),
        media: ref([]),
        brands: ref([]),
        isWaiting: () => false,
        pageError: () => null,
        refresh: vi.fn(),
      } as unknown as WorkspaceControls,
    },
    global: {
      plugins: [queryPlugin(createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } }))],
      stubs: { RouterLink: RouterLinkStub },
    },
  });
  await flushPromises();
  return { getDesigns, organization };
}
it('retains known totals when a refresh of the same scope fails', async () => {
  const { getDesigns } = await render();
  expect(wrapper.get('.overview-map-node--catalogue .overview-node-metric b').text()).toBe('2');
  getDesigns.mockRejectedValue(new Error('transport'));
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh')!
    .trigger('click');
  await flushPromises();
  expect(wrapper.get('.overview-map-node--catalogue .overview-node-metric b').text()).toBe('2');
  expect(wrapper.get('.overview-map-node--cards .overview-node-metric b').text()).toBe('3');
  expect(wrapper.get('.overview-map-hub p').text()).toContain('5');
  expect(wrapper.text()).not.toContain('transport');
});
it('clears totals when changing organization instead of presenting another scope’s data', async () => {
  const { getDesigns, organization } = await render();
  getDesigns.mockRejectedValue(new Error('transport'));
  organization.value = { id: 'other', name: 'Other brand' };
  await flushPromises();
  expect(wrapper.get('.overview-map-node--catalogue .overview-node-metric b').text()).toBe('—');
  expect(wrapper.get('.overview-map-node--cards .overview-node-metric b').text()).toBe('—');
});
