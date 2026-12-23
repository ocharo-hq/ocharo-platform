import { defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useDesignTotals } from '@/application/common/hooks/UseWorkspace';

/** One design of a list as long as `total` says. */
const lists = (total: number | null) => ResultExtensions.ok({ items: [{}], total });
const getDesigns = vi.fn();
const session = shallowRef({ sessionId: 'session' });
let client: ReturnType<typeof createQueryClient>;
let now = 0;
/** Opens a page that shows the totals. */
function visit() {
  let totals!: ReturnType<typeof useDesignTotals>;
  const access = { api: { getDesigns }, session, invalidated: ref(false) } as unknown as AccessControls;
  const page = mount(
    defineComponent({
      setup() {
        totals = useDesignTotals(access, () => 'org');
        return () => h('div');
      },
    }),
    { global: { plugins: [queryPlugin(client)] } },
  );
  return { page, totals };
}
beforeEach(() => {
  now = Date.parse('2026-12-23T10:00:00Z');
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  client = createQueryClient();
  getDesigns.mockReset().mockResolvedValue(lists(2));
});
afterEach(() => client.clear());

describe('saved design totals', () => {
  it('shows the last known totals at once on return, and still reads them again', async () => {
    const first = visit();
    expect(first.totals.loading.value).toBe(true);
    await flushPromises();
    expect(first.totals.catalogues.value).toBe(2);
    first.page.unmount();

    now += 20_000;
    getDesigns.mockResolvedValue(lists(5));
    const second = visit();
    expect(second.totals.catalogues.value).toBe(2);
    expect(second.totals.loading.value).toBe(false);
    await flushPromises();
    expect(second.totals.catalogues.value).toBe(5);
    expect(getDesigns).toHaveBeenCalledTimes(4);
    second.page.unmount();
  });

  it('are not read again within a few seconds, nor when a window focus confirms the session', async () => {
    const first = visit();
    await flushPromises();
    session.value = { sessionId: 'session' };
    await nextTick();
    await flushPromises();
    first.page.unmount();
    now += 5_000;
    const second = visit();
    await flushPromises();
    expect(second.totals.catalogues.value).toBe(2);
    expect(getDesigns).toHaveBeenCalledTimes(2);
    second.page.unmount();
  });

  it('stay on screen while a refresh reads them again', async () => {
    const { page, totals } = visit();
    await flushPromises();
    getDesigns.mockReturnValue(new Promise(() => {}));
    void totals.reload();
    await nextTick();
    expect(totals.refreshing.value).toBe(true);
    expect(totals.loading.value).toBe(false);
    expect(totals.catalogues.value).toBe(2);
    page.unmount();
  });

  it('come from the size the answer names, one design read per kind', async () => {
    getDesigns.mockImplementation((_org: string, kind: string) =>
      Promise.resolve(lists(kind === 'catalogue' ? 207 : null)),
    );
    const { page, totals } = visit();
    await flushPromises();
    expect(totals.catalogues.value).toBe(207);
    expect(totals.cards.value).toBeNull();
    expect(getDesigns.mock.calls.map((call) => call[2])).toEqual([
      { limit: 1, offset: 0 },
      { limit: 1, offset: 0 },
    ]);
    page.unmount();
  });
});
