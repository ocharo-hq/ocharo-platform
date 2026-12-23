import { computed, defineComponent, h, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { useAccess } from '@/application/common/hooks/UseAccess';
import { feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { initialCommerce } from '@/domain/common/models/Commerce';
import type { DesignDocument, DesignPage } from '@/domain/common/models/EditorModels';
import CataloguePublication from '@/presentation/design/catalogue/CataloguePublication.vue';
import DesignEditorPage from '@/presentation/design/pages/DesignEditorPage.vue';
import { designPage } from './helpers/DesignLists';
import { deskCache, deskPlugins } from './helpers/DeskPlugins';

const commerce = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/application/common/hooks/UseCommerce', async (original) => ({
  ...(await original<object>()),
  useCommerce: () => commerce,
}));
vi.mock('@/domain/design/catalogue/CatalogueComposer', async (original) => ({
  ...(await original<object>()),
  removeCataloguePage: () => {
    throw new Error('Unable to remove this page.');
  },
}));

const organizationId = '11111111-1111-4111-8111-111111111111';
const documentId = '22222222-2222-4222-8222-222222222222';
const sheet = (id: string, isActive: boolean): DesignPage => ({
  id,
  title: id,
  width: 210,
  height: 297,
  background: '#ffffff',
  elements: [],
  isActive,
});
const saved = (isActive: boolean): DesignDocument => ({
  id: documentId,
  organizationId,
  title: 'Catalogue',
  kind: 'catalogue',
  revision: 1,
  archived: false,
  createdAtUtc: '2026-09-29T12:00:00Z',
  updatedAtUtc: '2026-09-29T12:00:00Z',
  snapshot: {
    schemaVersion: 1,
    kind: 'catalogue',
    templateId: 'fixture',
    locale: 'en',
    pages: [sheet('one', isActive), sheet('two', isActive)],
  },
});

let wrapper: VueWrapper | undefined;
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  wrapper = undefined;
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

const toasts = () => {
  const notify = vi.spyOn(feedbackBus, 'notify');
  return () => notify.mock.calls.map(([toast]) => toast.description);
};
const button = (label: string) => wrapper!.findAll('button').find((item) => item.text() === label)!;
async function press(label: string): Promise<void> {
  await button(label).trigger('click');
  await flushPromises();
}

async function openEditor(isActive = true): Promise<void> {
  const plugins = await deskPlugins();
  wrapper = mount(
    defineComponent({
      setup() {
        const access = useAccess({ assign: vi.fn(), reload: vi.fn() });
        access.session.value = {
          authenticated: true,
          user: { id: 'operator', email: 'review@example.test', displayName: 'Review' },
          sessionId: 's',
          csrfToken: 'c',
          organizationId: null,
          role: null,
          permissions: [],
        };
        vi.spyOn(access.api, 'getDesigns').mockResolvedValue(designPage([]));
        access.api.getDesign = vi.fn().mockResolvedValue(ResultExtensions.ok(saved(isActive)));
        const workspace = {
          organization: ref({ id: organizationId, role: 'owner' }),
          canEdit: computed(() => true),
        } as unknown as WorkspaceControls;
        return () =>
          h(DesignEditorPage, {
            access,
            workspace,
            kind: 'catalogue',
            initialDocumentId: documentId,
            initialPageId: null,
          });
      },
    }),
    {
      global: {
        plugins,
        stubs: {
          DesignCanvas: true,
          DesignPrintPreview: true,
          CatalogueBuilder: true,
          CataloguePublication: true,
          CatalogueSettingsPanel: true,
          DesignRecovery: true,
          DesignRevisionHistory: true,
          CatalogueTools: true,
          CardTools: true,
        },
      },
    },
  );
  await flushPromises();
}

describe('the same design failure twice', () => {
  it('is said again for a refused photo', async () => {
    await openEditor();
    const said = toasts();
    const input = wrapper!.get<HTMLInputElement>('input[aria-label="Upload design photo"]').element;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['text'], 'note.txt', { type: 'text/plain' })],
    });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      input.dispatchEvent(new Event('change'));
      await flushPromises();
    }
    expect(said()).toEqual(['Choose a PNG or JPEG image up to 5 MB.', 'Choose a PNG or JPEG image up to 5 MB.']);
  });

  it('is said again for pages that do not fit', async () => {
    await openEditor();
    await press('Build from products');
    const said = toasts();
    const pages = Array.from({ length: 100 }, (_, index) => sheet(`added-${index}`, true));
    for (let attempt = 0; attempt < 2; attempt += 1) {
      wrapper!.findComponent({ name: 'CatalogueBuilder' }).vm.$emit('pages', pages, 'Ocharo');
      await flushPromises();
    }
    expect(said()).toEqual(['A catalogue supports up to 100 pages.', 'A catalogue supports up to 100 pages.']);
  });

  it('is said again for a page that cannot be removed', async () => {
    await openEditor();
    const said = toasts();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await press('Remove page');
      resolveConfirmation(true);
      await flushPromises();
    }
    expect(said()).toEqual(['Unable to remove this page.', 'Unable to remove this page.']);
  });

  it('is said again by the page check', async () => {
    await openEditor(false);
    const said = toasts();
    await press('Check pages');
    await press('Check pages');
    expect(said()).toEqual([
      'No active, eligible PDF pages are available.',
      'No active, eligible PDF pages are available.',
    ]);
  });

  it('is said again when an edition cannot be prepared', async () => {
    commerce.get.mockResolvedValue(
      ResultExtensions.ok({
        brandId: 'brand',
        revision: 1,
        snapshot: initialCommerce('Ocharo', 'ocharo'),
        updatedAt: '2026-09-29',
      }),
    );
    const access = { busy: ref(false), session: ref(null), write: vi.fn() };
    const workspace = {
      organization: ref({ id: organizationId }),
      brands: ref([{ id: 'brand', name: 'Ocharo' }]),
      canEdit: computed(() => true),
      canApprove: computed(() => true),
    };
    wrapper = mount(CataloguePublication, {
      props: {
        access: access as never,
        workspace: workspace as never,
        document: saved(false),
        dirty: false,
        disabled: false,
      },
      global: { plugins: [deskCache()] },
    });
    await flushPromises();
    const said = toasts();
    await press('Prepare buyer edition');
    await press('Prepare buyer edition');
    expect(said()).toEqual([
      'No active, eligible PDF pages are available.',
      'No active, eligible PDF pages are available.',
    ]);
  });
});
