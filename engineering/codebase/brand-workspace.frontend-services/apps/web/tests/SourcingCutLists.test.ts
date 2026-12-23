import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { computed, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import SourcingPage from '@/presentation/sourcing/pages/SourcingPage.vue';

import { deskRouter } from './helpers/DeskRouter';
import { pageOf, storedFile, supplierRow } from './helpers/Sourcing';

const api = vi.hoisted(() => ({
  listSuppliers: vi.fn(),
  listMedia: vi.fn(),
  mediaSummary: vi.fn(),
  contentUrl: (_o: string, id: string) => `/content/${id}`,
  thumbnailUrl: (_o: string, id: string) => `/thumbnail/${id}`,
}));
vi.mock('@/integration/sourcing/SourcingApi', async (original) => ({
  ...(await original<object>()),
  createSourcingApi: () => api,
}));

let wrapper: VueWrapper;
beforeEach(() => {
  window.history.replaceState(null, '', '/');
  api.mediaSummary.mockResolvedValue({ ok: true, value: { total: 250, unassigned: 250 } });
});
afterEach(() => wrapper?.unmount());
const press = async (label: string) => {
  await wrapper
    .findAll('button')
    .find((item) => item.text() === label)!
    .trigger('click');
  await flushPromises();
};
const hasButton = (label: string) => wrapper.findAll('button').some((item) => item.text() === label);

async function openInbox(): Promise<void> {
  const access = {
    busy: ref(false),
    pendingWrites: ref(0),
    dirty: ref(false),
    invalidated: ref(false),
    session: ref({ csrfToken: 'token', sessionId: 'session', authenticated: true, user: { id: 'person' } }),
    setDirty: vi.fn(),
  };
  const organization = { id: '11111111-1111-4111-8111-111111111111', name: 'Ocharo', slug: 'ocharo', role: 'viewer' };
  const client = createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } });
  wrapper = mount(SourcingPage, {
    props: {
      access: access as never,
      workspace: { organization: ref(organization), canEdit: computed(() => false) } as never,
      initialLocation: { view: 'inbox', supplierId: null },
    },
    global: { plugins: [queryPlugin(client), await deskRouter()] },
  });
  await flushPromises();
}
const rows = <T>(count: number, from: number, make: (index: number) => T) =>
  Array.from({ length: count }, (_, index) => make(from + index));

describe('a list the server cuts', () => {
  it('says how many of all it shows, and asks for more only while there are more', async () => {
    api.listSuppliers.mockImplementation((_org, { offset }) =>
      Promise.resolve(pageOf(rows(offset ? 100 : 200, offset, supplierRow), 300)),
    );
    api.listMedia.mockImplementation((_org, _filter, { offset }) =>
      Promise.resolve(pageOf(rows(100, offset, storedFile), 200)),
    );
    await openInbox();
    expect(wrapper.text()).toContain('200 of 300 suppliers shown');
    expect(wrapper.text()).toContain('100 of 200 files shown');

    await press('Load more');
    await press('Load more suppliers');
    expect(wrapper.text()).toContain('200 files shown');
    expect(wrapper.text()).not.toContain('200 of 200');
    expect(wrapper.text()).not.toContain('suppliers shown');
    expect(hasButton('Load more')).toBe(false);
    expect(hasButton('Load more suppliers')).toBe(false);
  });

  it('keeps paging by full pages when the answer names no total', async () => {
    api.listSuppliers.mockResolvedValue(pageOf([]));
    api.listMedia.mockResolvedValue(pageOf(rows(100, 0, storedFile)));
    await openInbox();
    expect(wrapper.text()).toContain('100 files shown');
    expect(hasButton('Load more')).toBe(true);
  });
});
