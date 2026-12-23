import { listedRelease, releaseOf, releasePage } from './helpers/Commerce';
import { chooseDeskValue, deskSelect } from './helpers/DeskSelect';
import { deskCache } from './helpers/DeskPlugins';
import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { emptyCopy, initialCommerce } from '@/domain/common/models/Commerce';
import CatalogueBuilder from '@/presentation/design/catalogue/CatalogueBuilder.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), releases: vi.fn(), release: vi.fn(), image: vi.fn() }));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));
let wrapper: VueWrapper;
afterEach(() => wrapper?.unmount());
const org = '11111111-1111-1111-1111-111111111111',
  brand = '22222222-2222-2222-2222-222222222222',
  sha = 'a'.repeat(64);
function fixture() {
  const snapshot = initialCommerce('Synthetic atelier', 'synthetic');
  snapshot.products = [
    {
      revision: 2,
      sourceRevision: null,
      document: {
        id: 'sample',
        garmentType: 'vest',
        variantCode: 'one',
        status: 'active',
        sortOrder: 0,
        sizes: [],
        fabricCodes: [],
        decorationCodes: [],
        tags: [],
        locales: { en: { ...emptyCopy(), name: 'Garment one' }, ru: emptyCopy(), uz: emptyCopy() },
        pricing: null,
        media: [
          {
            id: 'image',
            role: 'photo',
            fileName: 'preview.png',
            contentType: 'image/png',
            byteLength: 100,
            sha256: sha,
            width: null,
            height: null,
            hasPreview: true,
            alt: null,
            sourcePath: null,
          },
        ],
        issues: [],
        notes: null,
        stock: null,
        madeToOrder: false,
      },
    },
  ];
  return { brandId: brand, revision: 5, snapshot, updatedAt: '2026-09-29' };
}
beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue(ResultExtensions.ok(fixture()));
  api.releases.mockResolvedValue(releasePage([]));
  api.image.mockReturnValue('/image');
});
function mountBuilder() {
  const access = { busy: ref(false), session: ref({ csrfToken: 'token' }), recheck: vi.fn() };
  const workspace = {
    organization: ref({ id: org }),
    brands: ref([{ id: brand, name: 'Synthetic atelier' }]),
    canEdit: computed(() => true),
  };
  wrapper = mount(CatalogueBuilder, {
    props: {
      access: access as unknown as AccessControls,
      workspace: workspace as unknown as WorkspaceControls,
      locale: 'en',
      disabled: false,
      hasDocument: false,
    },
    global: { plugins: [deskCache()] },
  });
}
describe('catalogue selection workflow', () => {
  it('creates selected pages with provenance and warns about unreviewed images', async () => {
    mountBuilder();
    await flushPromises();
    await wrapper.get('.product-choice input').setValue(true);
    expect(wrapper.text()).toContain('1 chosen images need publication review');
    await wrapper.get('input[value="collage"]').setValue(true);
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Create catalogue')!
      .trigger('click');
    const pages = wrapper.emitted('pages')?.[0]?.[0] as Array<{
      catalogueSource: { revision: number; layout: string };
    }>;
    expect(pages[0]?.catalogueSource).toMatchObject({ revision: 5, layout: 'collage' });
  });
  it('uses the selected immutable release and resets stale selection', async () => {
    api.releases.mockResolvedValue(releasePage([listedRelease(1, { id: 'release', isLive: true })]));
    api.release.mockResolvedValue(
      ResultExtensions.ok(
        releaseOf(1, { id: 'release', brandId: brand, sourceRevision: 3, snapshot: fixture().snapshot }),
      ),
    );
    mountBuilder();
    await flushPromises();
    await wrapper.get('.product-choice input').setValue(true);
    await chooseDeskValue(wrapper, 'Product source', 'release');
    expect(wrapper.text()).toContain('0 products selected');
    await wrapper.get('.product-choice input').setValue(true);
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Create catalogue')!
      .trigger('click');
    const pages = wrapper.emitted('pages')?.[0]?.[0] as Array<{ catalogueSource: { revision: number } }>;
    expect(pages[0]?.catalogueSource.revision).toBe(3);
  });
  it('reads the products of the picked release only, and says when it cannot', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    api.releases.mockResolvedValue(releasePage([listedRelease(2), listedRelease(1)]));
    api.release.mockResolvedValue(
      ResultExtensions.fail(ApiFailureFactory.create('http', { status: 404, headers: new Headers() })),
    );
    mountBuilder();
    await flushPromises();
    expect(api.release).not.toHaveBeenCalled();
    await chooseDeskValue(wrapper, 'Product source', 'release-1');
    expect(api.release.mock.calls.map((call) => call.slice(0, 3))).toEqual([[org, brand, 'release-1']]);
    expect(wrapper.find('.product-choice').exists()).toBe(false);
    expect(wrapper.text()).toContain('Saved products unavailable');
    expect(notify).toHaveBeenCalledOnce();

    api.release.mockResolvedValue(ResultExtensions.ok(releaseOf(1, { snapshot: fixture().snapshot })));
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Refresh')!
      .trigger('click');
    await flushPromises();
    expect(wrapper.find('.product-choice').exists()).toBe(true);

    await chooseDeskValue(wrapper, 'Product source', 'draft');
    expect(wrapper.find('.product-choice').exists()).toBe(true);
  });
  it('offers older releases when the first page is not all of them, and no withdrawn one', async () => {
    const values = () =>
      (deskSelect(wrapper, 'Product source').props('options') as { value: string }[]).map(({ value }) => value);
    const older = () => wrapper.findAll('button').find((item) => item.text() === 'Show older releases');
    api.releases.mockImplementation((_org: string, _brand: string, { offset }: { offset: number }) =>
      Promise.resolve(
        offset
          ? releasePage([listedRelease(1)], 3)
          : releasePage([listedRelease(3), listedRelease(2, { withdrawnAt: '2026-10-02T00:00:00Z' })], 3),
      ),
    );
    mountBuilder();
    await flushPromises();
    expect(values()).toEqual(['draft', 'release-3']);
    await older()!.trigger('click');
    await flushPromises();
    expect(values()).toEqual(['draft', 'release-3', 'release-1']);
    expect(older()).toBeUndefined();

    // The first page alone comes back; what was picked stays in the list.
    api.release.mockResolvedValue(ResultExtensions.ok(releaseOf(1, { snapshot: fixture().snapshot })));
    await chooseDeskValue(wrapper, 'Product source', 'release-1');
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Refresh')!
      .trigger('click');
    await flushPromises();
    expect(values()).toEqual(['draft', 'release-3', 'release-1']);
    expect(older()).toBeDefined();
  });
  it.each([
    ['its own read', { listed: false, picked: true }],
    ['the list', { listed: true, picked: false }],
  ])('builds nothing from a picked release that %s finds withdrawn after Refresh', async (_read, tells) => {
    const withdrawnAt = '2026-10-02T00:00:00Z';
    api.releases.mockResolvedValue(releasePage([listedRelease(1)]));
    api.release.mockResolvedValue(ResultExtensions.ok(releaseOf(1, { snapshot: fixture().snapshot })));
    mountBuilder();
    await flushPromises();
    await chooseDeskValue(wrapper, 'Product source', 'release-1');
    await wrapper.get('.product-choice input').setValue(true);
    const button = (label: string) => wrapper.findAll('button').find((item) => item.text() === label);
    expect(button('Create catalogue')!.attributes('disabled')).toBeUndefined();

    api.releases.mockResolvedValue(releasePage([listedRelease(1, { withdrawnAt: tells.listed ? withdrawnAt : null })]));
    api.release.mockResolvedValue(
      ResultExtensions.ok(
        releaseOf(1, { snapshot: fixture().snapshot, withdrawnAt: tells.picked ? withdrawnAt : null }),
      ),
    );
    await button('Refresh')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('This release was withdrawn, so no page can be built from it.');
    expect(wrapper.find('.product-choice').exists()).toBe(false);
    const options = deskSelect(wrapper, 'Product source').props('options') as { value: string }[];
    expect(options.map(({ value }) => value)).toEqual(['draft']);
    await button('Create catalogue')?.trigger('click');
    expect(wrapper.emitted('pages')).toBeUndefined();

    await chooseDeskValue(wrapper, 'Product source', 'draft');
    expect(wrapper.text()).not.toContain('This release was withdrawn');
    expect(wrapper.find('.product-choice').exists()).toBe(true);
  });
  it('retains the selection while explaining missing image choices', async () => {
    mountBuilder();
    await flushPromises();
    await wrapper.get('.product-choice input').setValue(true);
    await wrapper.get('.image-picker input').setValue(false);
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Create catalogue')!
      .trigger('click');
    expect(wrapper.get('[role="alert"]').text()).toContain('Choose one to 2');
    expect(wrapper.emitted('pages')).toBeUndefined();
  });
  it('keeps chosen images when a same-brand refresh fails', async () => {
    mountBuilder();
    await flushPromises();
    await wrapper.get('.product-choice input').setValue(true);
    api.get.mockResolvedValueOnce({ ok: false, failure: { code: 'transport', status: 0, headers: new Headers() } });
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Refresh')!
      .trigger('click');
    await flushPromises();
    expect((wrapper.get('.product-choice input').element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.text()).toContain('1 products selected');
    expect(wrapper.find('.skeleton-rows').exists()).toBe(false);
  });
});
