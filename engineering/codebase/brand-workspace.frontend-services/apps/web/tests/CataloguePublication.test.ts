import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { initialCommerce } from '@/domain/common/models/Commerce';
import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import { createCatalogueTemplate } from './helpers/CatalogueTemplates';
import { deskCache } from './helpers/DeskPlugins';
import CataloguePublication from '@/presentation/design/catalogue/CataloguePublication.vue';
const mock = vi.hoisted(() => ({
  get: vi.fn(),
  uploadEdition: vi.fn(),
  publishEdition: vi.fn(),
  requestConfirmation: vi.fn(),
  render: vi.fn(),
  check: vi.fn(),
}));
vi.mock('@/application/common/hooks/UseFeedback', async (original) => ({
  ...(await original<object>()),
  requestConfirmation: mock.requestConfirmation,
}));
vi.mock('@/application/design/hooks/UseDesignPreflight', () => ({
  useDesignPreflight: () => ({ review: ref(null), busy: ref(false), check: mock.check, resolve: vi.fn() }),
}));
vi.mock('@/application/common/hooks/UseCommerce', async (original) => ({
  ...(await original<object>()),
  useCommerce: () => mock,
}));
vi.mock('@/application/design/ExportDocument', () => ({ renderCatalogueBundle: mock.render }));
const source = {
  id: 'saved-design',
  organizationId: 'org',
  kind: 'catalogue' as const,
  title: 'Existing edition',
  revision: 4,
  archived: false,
  createdAtUtc: '2026-09-29',
  updatedAtUtc: '2026-09-29',
  snapshot: createCatalogueTemplate('uz'),
};
source.snapshot.pages = [
  { id: 'catalogue-01', title: 'Cover', width: 210, height: 297, background: '#fff', elements: [] },
];
const edition = {
  id: 'edition',
  sourceDesignId: source.id,
  sourceRevision: 4,
  title: source.title,
  locale: 'uz' as const,
  templateId: source.snapshot.templateId,
  pages: [],
  pdfSha256: 'a'.repeat(64),
  approvedForPublication: false,
  createdAt: '2026-09-29',
};
const draft = () => ({
  brandId: 'brand',
  revision: 8,
  snapshot: { ...initialCommerce('Ocharo', 'ocharo'), catalogueEditions: [edition] },
  updatedAt: '2026-09-29',
});
let wrapper: VueWrapper;
afterEach(() => wrapper?.unmount());
beforeEach(() => {
  vi.clearAllMocks();
  mock.check.mockResolvedValue(true);
  mock.requestConfirmation.mockResolvedValue(true);
  mock.get.mockResolvedValue(ResultExtensions.ok(draft()));
  mock.uploadEdition.mockResolvedValue(ResultExtensions.ok({ ...draft(), revision: 9 }));
  mock.render.mockResolvedValue(
    ResultExtensions.ok({
      pdf: new Blob(['pdf'], { type: 'application/pdf' }),
      pages: [
        {
          id: 'catalogue-01',
          png: new Blob(['png'], { type: 'image/png' }),
          pdf: new Blob(['pdf'], { type: 'application/pdf' }),
        },
      ],
    }),
  );
});
function setup(dirty = false, document = source) {
  const access = {
    busy: ref(false),
    session: ref({ csrfToken: 'token' }),
    recheck: vi.fn(),
    write: vi.fn((operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal)),
  };
  const workspace = {
    organization: ref({ id: 'org' }),
    brands: ref([{ id: 'brand', name: 'Ocharo' }]),
    canEdit: computed(() => true),
    canApprove: computed(() => true),
  };
  wrapper = mount(CataloguePublication, {
    props: {
      access: access as unknown as AccessControls,
      workspace: workspace as unknown as WorkspaceControls,
      document,
      dirty,
      disabled: false,
    },
    global: { plugins: [deskCache()] },
  });
}
function button(name: string) {
  return wrapper.findAll('button').find((item) => item.text() === name)!;
}
describe('exact edition preparation and owner approval', () => {
  it('uploads the immutable saved revision with exact multipart artifact fields', async () => {
    setup();
    await flushPromises();
    await button('Prepare buyer edition').trigger('click');
    await flushPromises();
    expect(mock.render).toHaveBeenCalledWith(
      source.snapshot,
      source.title,
      expect.any(Function),
      expect.any(AbortSignal),
    );
    const body = mock.uploadEdition.mock.calls[0]![2] as FormData;
    expect(JSON.parse(body.get('metadata') as string)).toEqual({
      expectedRevision: 8,
      sourceDesignId: 'saved-design',
      sourceRevision: 4,
    });
    expect([...body.keys()]).toEqual(['metadata', 'pdf', 'page-catalogue-01.png', 'page-catalogue-01.pdf']);
    expect(wrapper.text()).toContain('Edition saved privately');
    expect(mock.publishEdition).not.toHaveBeenCalled();
  });
  it('blocks preparation while the visible design has unsaved edits', async () => {
    setup(true);
    await flushPromises();
    expect(button('Prepare buyer edition').attributes('disabled')).toBeDefined();
    await button('Prepare buyer edition').trigger('click');
    expect(mock.render).not.toHaveBeenCalled();
  });
  it('requires explicit exact-content review and a publication note', async () => {
    setup();
    await flushPromises();
    expect(button('Publish buyer edition').attributes('disabled')).toBeDefined();
    await wrapper.get('input[type=checkbox]').setValue(true);
    expect(button('Publish buyer edition').attributes('disabled')).toBeDefined();
    await wrapper.get('textarea').setValue('Reviewed original pages and quantity tiers.');
    mock.publishEdition.mockResolvedValue(ResultExtensions.ok({ revision: 7 }));
    await button('Publish buyer edition').trigger('click');
    await flushPromises();
    expect(mock.publishEdition).toHaveBeenCalledWith(
      'org',
      'brand',
      'edition',
      {
        expectedRevision: 8,
        note: 'Reviewed original pages and quantity tiers.',
        editionIds: [],
        allowRemovals: false,
      },
      expect.any(AbortSignal),
    );
    expect(wrapper.text()).toContain('published in release7'.replace('release7', 'release 7'));
  });
  it('says beside its note that a session that ends takes it away', async () => {
    setup();
    await flushPromises();
    const id = wrapper.get('textarea').attributes('aria-describedby')!;
    expect(wrapper.get(`[id="${id}"]`).text()).toBe('This note is not kept when your session ends.');
  });
  it('never renders or uploads when page review is cancelled', async () => {
    mock.check.mockResolvedValue(false);
    setup();
    await flushPromises();
    await button('Prepare buyer edition').trigger('click');
    await flushPromises();
    expect(mock.check).toHaveBeenCalledWith(source.snapshot, { actionLabel: 'Prepare buyer edition' });
    expect(mock.render).not.toHaveBeenCalled();
    expect(mock.uploadEdition).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('cancelled');
  });
  it('reports concurrency failures without claiming the upload or publication succeeded', async () => {
    mock.uploadEdition.mockResolvedValue(
      ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 409 }))),
    );
    const notify = vi.spyOn(feedbackBus, 'notify');
    setup();
    await flushPromises();
    await button('Prepare buyer edition').trigger('click');
    await flushPromises();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ tone: 'danger', description: expect.stringContaining('record changed') }),
    );
    expect(wrapper.text()).not.toContain('Edition saved privately');
    notify.mockRestore();
  });
  it('prepares a web-only edition without rendering or uploading any PDF artifacts', async () => {
    const snapshot = {
      ...source.snapshot,
      pages: [],
      catalogue: {
        slug: 'online',
        description: 'Online only',
        isActive: true,
        outputs: { web: true, pdf: false },
        web: {
          theme: 'editorial' as const,
          pages: [{ id: 'page', title: 'Online page', layout: 'grid' as const, isActive: true, productIds: [] }],
        },
      },
    };
    setup(false, { ...source, snapshot });
    await flushPromises();
    await button('Prepare buyer edition').trigger('click');
    await flushPromises();
    expect(mock.render).not.toHaveBeenCalled();
    expect(mock.check).not.toHaveBeenCalled();
    expect([...(mock.uploadEdition.mock.calls[0]![2] as FormData).keys()]).toEqual(['metadata']);
  });
});
