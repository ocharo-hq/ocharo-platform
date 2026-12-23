import { designPage } from './helpers/DesignLists';
import { chooseDeskValue } from './helpers/DeskSelect';
import { deskCache } from './helpers/DeskPlugins';
import { deskRouter } from './helpers/DeskRouter';
import { stubLayout } from './helpers/Layout';
import { defineComponent, h, ref, computed } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { confirmation, resolveConfirmation, feedbackBus } from '@/application/common/hooks/UseFeedback';
import { useAccess } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type { createWorkspaceApi } from '@/integration/common/WorkspaceApi';
import type { DesignDocument } from '@/domain/common/models/EditorModels';
import { installDeskGuards } from '@/bootstrap/router/DeskGuards';
import DesignEditorPage from '@/presentation/design/pages/DesignEditorPage.vue';

const organizationId = '11111111-1111-4111-8111-111111111111';
const documentId = '22222222-2222-4222-8222-222222222222';
const doc: DesignDocument = {
  id: documentId,
  organizationId,
  title: 'Original English catalogue',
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
    pages: ['cover', 'detail'].map((id) => ({
      id,
      title: id === 'cover' ? 'Cover' : 'Garment details',
      width: 210,
      height: 297,
      background: '#ffffff',
      elements: [
        {
          id: 'heading',
          type: 'text',
          label: 'Page heading',
          x: 20,
          y: 20,
          width: 140,
          height: 20,
          text: 'Garment',
          fontSize: 5,
        },
      ],
    })),
  },
};
let wrapper: VueWrapper | undefined;
afterEach(() => {
  wrapper?.unmount();
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});
async function render(document = documentId, page = 'detail', missing = false) {
  window.history.replaceState(null, '', `/organizations/${organizationId}/catalogue`);
  stubLayout();
  const router = await deskRouter(),
    plugins = [deskCache(), router];
  let getDesign!: ReturnType<typeof vi.fn<ReturnType<typeof createWorkspaceApi>['getDesign']>>;
  wrapper = mount(
    defineComponent({
      setup() {
        const access = useAccess({ assign: vi.fn(), reload: vi.fn(), router });
        installDeskGuards(router, access);
        access.session.value = {
          authenticated: true,
          user: { id: 'operator', email: 'review@example.test', displayName: 'Review' },
          sessionId: 's',
          csrfToken: 'c',
          organizationId: null,
          role: null,
          permissions: [],
        };
        vi.spyOn(access.api, 'getDesigns').mockImplementation((_org, _kind, { search = '' }) =>
          Promise.resolve(designPage(doc.title.toLowerCase().includes(search.toLowerCase()) ? [doc] : [])),
        );
        getDesign = vi
          .fn<ReturnType<typeof createWorkspaceApi>['getDesign']>()
          .mockResolvedValue(
            missing
              ? ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 404 })))
              : ResultExtensions.ok(doc),
          );
        access.api.getDesign = getDesign;
        const workspace = {
          organization: ref({ id: organizationId, role: 'owner' }),
          canEdit: computed(() => true),
        } as unknown as WorkspaceControls;
        return () =>
          h(DesignEditorPage, {
            access,
            workspace,
            kind: 'catalogue',
            initialDocumentId: document || null,
            initialPageId: page || null,
          });
      },
    }),
    {
      global: {
        plugins,
        stubs: {
          DesignCanvas: true,
          DesignPrintPreview: true,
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
  return { getDesign, router };
}

describe('saved catalogue admin entry', () => {
  it('opens a saved document and requested page under its organization', async () => {
    const { getDesign } = await render();
    expect(getDesign.mock.calls[0]?.slice(0, 2)).toEqual([organizationId, documentId]);
    expect(wrapper!.get<HTMLInputElement>('input[aria-label="Design name"]').element.value).toBe(doc.title);
    expect(wrapper!.get('.stage-toolbar').text()).toContain('Garment details');
    expect(window.location.search).toContain('page=detail');
    await chooseDeskValue(wrapper!, 'Select page element', 'heading');
    expect(wrapper!.get('.inspector-heading').text()).toContain('Page heading');
  });
  it('shows searchable saved designs before creating anything', async () => {
    const { router } = await render('', '');
    const library = wrapper!.get('[aria-label="Saved designs"]');
    expect(library.text()).toContain(doc.title);
    await library.get('input[type="search"]').setValue('missing');
    await vi.waitFor(() => expect(library.text()).toContain('No saved designs match'));
    await library.get('input[type="search"]').setValue('English');
    await vi.waitFor(() => expect(library.find('a.saved-design').exists()).toBe(true));
    const link = library.get('a.saved-design');
    expect(link.attributes('href')).toContain(`design=${documentId}`);
    await link.trigger('click');
    await vi.waitFor(() => expect(router.currentRoute.value.query.design).toBe(documentId));
  });
  it('retains edits when switching to another saved document is declined', async () => {
    const { getDesign } = await render();
    await wrapper!.get('input[aria-label="Design name"]').setValue('Unsaved title');
    const toggle = wrapper!.findAll('button').find((button) => button.text().includes('Saved designs'))!;
    await toggle.trigger('click');
    await wrapper!.get('[aria-label="Saved designs"] a.saved-design').trigger('click');
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(false);
    await flushPromises();
    expect(getDesign).toHaveBeenCalledTimes(1);
    expect(wrapper!.get<HTMLInputElement>('input[aria-label="Design name"]').element.value).toBe('Unsaved title');
  });
  it('reports missing pages and unavailable records without creating substitute designs', async () => {
    await render(documentId, 'removed-page');
    expect(wrapper!.text()).toContain('This page is no longer');
    expect(wrapper!.get('.stage-toolbar').text()).toContain('Cover');
    wrapper!.unmount();
    wrapper = undefined;
    const toast = vi.spyOn(feedbackBus, 'notify');
    await render(documentId, 'detail', true);
    expect(toast).toHaveBeenCalled();
    expect(wrapper!.text()).toContain('This catalogue is unavailable.');
    expect(wrapper!.find('input[aria-label="Design name"]').exists()).toBe(false);
  });
});
