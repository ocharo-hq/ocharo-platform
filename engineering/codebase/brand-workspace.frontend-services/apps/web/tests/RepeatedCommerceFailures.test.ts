import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import { initialCommerce } from '@/domain/common/models/Commerce';
import CommercePage from '@/presentation/commerce/pages/CommercePage.vue';

import { chooseDeskValue } from './helpers/DeskSelect';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  releases: vi.fn(),
  attach: vi.fn(),
  withdraw: vi.fn(),
  image: vi.fn(),
}));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));

const refused = () => ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 503 })));
const release = {
  id: 'release',
  revision: 1,
  sourceRevision: 3,
  publishedAt: '2026-09-29T00:00:00Z',
  note: 'First',
  withdrawnAt: null,
  isLive: true,
};

let wrapper: VueWrapper;
beforeEach(() => {
  api.get.mockResolvedValue(
    ResultExtensions.ok({
      brandId: 'brand',
      revision: 3,
      snapshot: initialCommerce('Ocharo', 'ocharo'),
      updatedAt: '2026-09-29',
    }),
  );
  api.releases.mockResolvedValue(ResultExtensions.ok([release]));
  api.attach.mockResolvedValue(refused());
  api.withdraw.mockResolvedValue(refused());
});
afterEach(() => {
  wrapper?.unmount();
  vi.restoreAllMocks();
});

async function open(): Promise<void> {
  const access = {
    busy: ref(false),
    session: ref({ csrfToken: 'token' }),
    setDirty: vi.fn(),
    write: (operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal),
  };
  const media = [
    {
      id: 'media',
      fileName: 'mark.png',
      contentType: 'image/png',
      byteLength: 1,
      sha256: 'a'.repeat(64),
      createdAtUtc: '2026-09-29T00:00:00Z',
    },
  ];
  const workspace = {
    organization: ref({ id: 'org' }),
    brands: ref([{ id: 'brand', name: 'Ocharo' }]),
    media: ref(media),
    canEdit: computed(() => true),
    canApprove: computed(() => true),
    refreshing: ref(false),
    isWaiting: () => false,
    pageError: () => null,
    retry: vi.fn(),
  };
  const queries = queryPlugin(createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } }));
  wrapper = mount(CommercePage, {
    props: { access: access as never, workspace: workspace as never },
    global: { plugins: [queries] },
  });
  await flushPromises();
}
const button = (label: string) => wrapper.findAll('button').find((item) => item.text() === label)!;
async function press(label: string): Promise<void> {
  await button(label).trigger('click');
  await flushPromises();
}

describe('the same commerce failure twice', () => {
  it('is said again when an image cannot be attached', async () => {
    await open();
    await press('Brand identity');
    await chooseDeskValue(wrapper, 'Uploaded logo', 'media');
    const notify = vi.spyOn(feedbackBus, 'notify');
    await press('Assign logo');
    await press('Assign logo');
    expect(api.attach).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('is said again when a release cannot be withdrawn', async () => {
    await open();
    await press('Publish & history');
    await wrapper.get('textarea').setValue('Wrong prices');
    const notify = vi.spyOn(feedbackBus, 'notify');
    await press('Withdraw with note');
    await press('Withdraw with note');
    expect(api.withdraw).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(2);
  });
});
