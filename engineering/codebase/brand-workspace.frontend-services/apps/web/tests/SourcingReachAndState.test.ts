import { effectScope, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoarseHitArea } from '@wod-sdk-beta/fe/foundation/styles';

import { useSourcingPreferences } from '@/application/sourcing/hooks/UseSourcingPreferences';
import { defaultSourcingPreferences } from '@/domain/sourcing/models/SourcingPreferences';
import SourcingGallery from '@/presentation/sourcing/media/SourcingGallery.vue';

const file = (id: string, supplierId: string | null) => ({
  id,
  supplierId,
  contentType: 'application/pdf',
  hasThumbnail: false,
  originalName: `${id}.pdf`,
  caption: '',
  hasLocation: false,
});
vi.mock('@/application/sourcing/hooks/UseSourcing', async () => {
  const { ref } = await import('vue');
  return {
    saveOutcome: vi.fn(),
    useSourcingMedia: () => ({
      items: ref([file('assigned', 'silk'), file('unassigned', null)]),
      loading: ref(false),
      error: ref(null),
      total: ref(null),
      hasNextPage: ref(false),
      isFetchingNextPage: ref(false),
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }),
    useSupplierList: () => ({
      suppliers: ref([{ id: 'silk', name: 'Bukhara Silk' }]),
      error: ref(null),
      total: ref(null),
      hasNextPage: ref(false),
      isFetchingNextPage: ref(false),
      fetchNextPage: vi.fn(),
    }),
  };
});
vi.mock('@/application/sourcing/hooks/UseSourcingUploads', () => ({ useSourcingUploads: () => ({ items: [] }) }));

let wrapper: VueWrapper | undefined;
afterEach(() => {
  wrapper?.unmount();
  localStorage.clear();
});

describe('the gallery links under a file', () => {
  it('give a finger a 44px reach that nothing clips', () => {
    const sourcing = { enabled: () => true, canEdit: ref(false), thumbnailUrl: () => '' };
    wrapper = mount(SourcingGallery, {
      props: { access: { busy: ref(false) } as never, sourcing: sourcing as never, filter: { kind: 'all' } },
    });
    const links = ['Bukhara Silk', 'Unassigned · Inbox'].map((label) =>
      wrapper!.findAll('button').find((item) => item.text() === label)!,
    );

    for (const link of links) {
      expect(link.classes()).toEqual(expect.arrayContaining(['relative', ...CoarseHitArea.After.split(' ')]));
      // `truncate` hides overflow, which would cut the hit area back to the line of text.
      expect(link.classes()).not.toContain('truncate');
    }
  });
});

describe('view preferences', () => {
  it('change only through `save`', () => {
    const scope = effectScope();
    const access = {
      session: ref({ authenticated: true, user: { id: 'operator' } }),
      busy: ref(false),
      dirty: ref(false),
    };
    const { preferences } = scope.run(() => useSourcingPreferences(access as never, () => 'org'))!;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    (preferences as { value: unknown }).value = { ...defaultSourcingPreferences(), start: 'materials' };

    expect(preferences.value.start).toBe('suppliers');
    warn.mockRestore();
    scope.stop();
  });
});
