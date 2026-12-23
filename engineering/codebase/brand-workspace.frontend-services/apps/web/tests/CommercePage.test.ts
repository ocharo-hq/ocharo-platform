import { releasePage, saysUnsaved } from './helpers/Commerce';
import { deskSelect } from './helpers/DeskSelect';
import { fieldControl, fieldValue } from './helpers/Fields';
import { stubLayout } from './helpers/Layout';
import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { initialCommerce } from '@/domain/common/models/Commerce';
import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import CommercePage from '@/presentation/commerce/pages/CommercePage.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  releases: vi.fn(),
  save: vi.fn(),
  image: vi.fn(),
  publish: vi.fn(),
}));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));
let wrapper: VueWrapper;
const queries = () => queryPlugin(createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } }));
afterEach(() => wrapper?.unmount());
beforeEach(() => {
  api.get.mockResolvedValue(
    ResultExtensions.ok({
      brandId: 'brand',
      revision: 3,
      snapshot: initialCommerce('Ocharo', 'ocharo'),
      updatedAt: '2026-09-29',
    }),
  );
  stubLayout();
  api.releases.mockResolvedValue(releasePage([]));
});
function page() {
  const access = {
    busy: ref(false),
    session: ref({ csrfToken: 'token' }),
    setDirty: vi.fn(),
    recheck: vi.fn(),
    write: vi.fn((operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal)),
  };
  const workspace = {
    organization: ref({ id: 'org' }),
    brands: ref([{ id: 'brand', name: 'Ocharo' }]),
    media: ref([]),
    canEdit: computed(() => true),
    canApprove: computed(() => true),
    refreshing: ref(false),
    isWaiting: () => false,
    pageError: () => null,
    retry: vi.fn(),
  };
  wrapper = mount(CommercePage, {
    props: { access: access as unknown as AccessControls, workspace: workspace as unknown as WorkspaceControls },
    global: { plugins: [queries()] },
  });
  return { access, workspace };
}
function button(label: string) {
  return wrapper.findAll('button').find((b) => b.text() === label)!;
}
describe('commerce draft safety', () => {
  it('loads the initial brand when its list is already available', async () => {
    page();
    await flushPromises();
    expect(api.get).toHaveBeenCalledWith('org', 'brand', expect.any(AbortSignal));
    expect(wrapper.text()).toContain('Draft 3');
  });
  it('keeps the dirty buffer on conflicts and blocks brand changes', async () => {
    const notification = vi.spyOn(feedbackBus, 'notify');
    const { access } = page();
    await flushPromises();
    await button('Brand identity').trigger('click');
    await fieldControl(wrapper, 'Brand name').setValue('Edited brand');
    expect(access.setDirty).toHaveBeenLastCalledWith(true);
    expect(deskSelect(wrapper, 'Brand').props('disabled')).toBe(true);
    api.save.mockResolvedValue(
      ResultExtensions.fail(ApiFailureFactory.create('http', { status: 409, headers: new Headers() })),
    );
    await button('Save draft').trigger('click');
    await flushPromises();
    expect(fieldValue(wrapper, 'Brand name')).toBe('Edited brand');
    expect(saysUnsaved(wrapper)).toBe(true);
    expect(notification).toHaveBeenCalledWith(
      expect.objectContaining({ tone: 'danger', description: expect.stringContaining('This record changed') }),
    );
    notification.mockRestore();
  });
  it('publishes only a saved revision with an owner note', async () => {
    page();
    await flushPromises();
    await button('Publish & history').trigger('click');
    expect(button('Publish catalogue').attributes('disabled')).toBeDefined();
    await wrapper.get('textarea').setValue('Reviewed catalogue');
    api.publish.mockResolvedValue(
      ResultExtensions.ok({
        id: 'release',
        revision: 1,
        sourceRevision: 3,
        publishedAt: '2026-09-29',
        note: 'Reviewed catalogue',
        withdrawnAt: null,
      }),
    );
    await button('Publish catalogue').trigger('click');
    await flushPromises();
    expect(api.publish).toHaveBeenCalledWith(
      'org',
      'brand',
      { expectedRevision: 3, note: 'Reviewed catalogue', editionIds: [], allowRemovals: false },
      expect.any(AbortSignal),
    );
    expect(wrapper.text()).toContain('Release 1 published');
  });
});
