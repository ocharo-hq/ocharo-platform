import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type { CatalogueMetadata, DesignDocument, DesignSnapshot } from '@/domain/common/models/EditorModels';
import { createCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';
import CatalogueGalleryPage from '@/presentation/design/catalogue/CatalogueGalleryPage.vue';

import { designPage } from './helpers/DesignLists';
import { deskPlugins } from './helpers/DeskPlugins';
import { deskSelect } from './helpers/DeskSelect';

const org = '11111111-1111-4111-8111-111111111111',
  first = 'aaaaaaaa-1111-4111-8111-111111111111',
  second = 'bbbbbbbb-2222-4222-8222-222222222222';
const metadata: CatalogueMetadata = {
  slug: 'spring',
  description: 'Spring collection',
  isActive: true,
  outputs: { web: true, pdf: true },
  web: { theme: 'editorial', pages: [] },
};
const saved = (index: number, revision: number, change: (snapshot: DesignSnapshot) => void = () => {}) => {
  const snapshot = createCatalogue(`Spring ${index}`, 'en', metadata, first);
  change(snapshot);
  return {
    id: `${index}2222222-2222-4222-8222-222222222222`,
    organizationId: org,
    kind: 'catalogue',
    title: `Spring ${index}`,
    revision,
    archived: false,
    createdAtUtc: '2026-10-01T00:00:00Z',
    updatedAtUtc: '2026-10-01T12:00:00Z',
    locale: 'en',
    catalogue: { ...metadata, web: { theme: 'editorial', pageCount: 0 }, pdfPageCount: snapshot.pages.length },
    snapshot,
  } satisfies DesignDocument;
};
const api = { getDesigns: vi.fn(), getDesign: vi.fn(), saveDesign: vi.fn(), archiveDesign: vi.fn() };
const conflict = ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 409 })));

let wrapper: VueWrapper;
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  vi.restoreAllMocks();
});
async function open(documents: DesignDocument[], brands = [first]): Promise<void> {
  api.getDesigns.mockResolvedValue(designPage(documents));
  api.getDesign.mockImplementation((_org: string, id: string) =>
    Promise.resolve(ResultExtensions.ok(documents.find((item) => item.id === id)!)),
  );
  const access = {
    api,
    busy: ref(false),
    session: ref({ sessionId: 'session' }),
    setDirty: vi.fn(),
    write: (operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal),
  };
  const workspace = {
    organization: ref({ id: org }),
    brands: ref(brands.map((id) => ({ id, name: id.slice(0, 8) }))),
    canEdit: computed(() => true),
  };
  wrapper = mount(CatalogueGalleryPage, {
    props: { access: access as unknown as AccessControls, workspace: workspace as unknown as WorkspaceControls },
    global: { stubs: { teleport: true }, plugins: await deskPlugins() },
  });
  await flushPromises();
}
const button = (label: string) => wrapper.findAll('button').find((item) => item.text() === label)!;
async function press(label: string): Promise<void> {
  await button(label).trigger('click');
  await flushPromises();
}
const nameField = () => wrapper.get<HTMLInputElement>('[role=dialog] input[maxlength="160"]');
const slugField = () => wrapper.get<HTMLInputElement>('[role=dialog] input[maxlength="100"]');
async function submit(): Promise<void> {
  await wrapper.get('[role=dialog] form').trigger('submit');
  await flushPromises();
}

describe('the address of a new catalogue', () => {
  it('follows the name until it is written by hand, and again once it is emptied', async () => {
    await open([]);
    await press('New catalogue');
    await nameField().setValue('Spring season');
    expect(slugField().element.value).toBe('spring-season');
    await slugField().setValue('atelier');
    await nameField().setValue('Spring season 2027');
    expect(slugField().element.value).toBe('atelier');
    await slugField().setValue('');
    await nameField().setValue('Autumn');
    expect(slugField().element.value).toBe('autumn');
  });
});

describe('settings somebody else saved first', () => {
  it('stay on screen, and load again from the dialog', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    await open([saved(1, 4)]);
    await press('Settings');
    await nameField().setValue('Mine');
    api.saveDesign.mockResolvedValueOnce(conflict);
    await submit();
    expect(wrapper.find('[role=dialog]').exists()).toBe(true);
    expect(nameField().element.value).toBe('Mine');
    expect(wrapper.get('[role=alert]').text()).toContain('Somebody saved this catalogue while you were editing');
    expect(button('Save catalogue').attributes('disabled')).toBeDefined();
    expect(notify).not.toHaveBeenCalled();

    api.getDesign.mockResolvedValueOnce(ResultExtensions.ok({ ...saved(1, 5), title: 'Theirs' }));
    await press('Load latest settings');
    expect(nameField().element.value).toBe('Theirs');
    expect(wrapper.find('[role=alert]').exists()).toBe(false);
    await nameField().setValue('Mine again');
    api.saveDesign.mockResolvedValueOnce(ResultExtensions.ok(saved(1, 6)));
    await submit();
    expect(api.saveDesign.mock.calls.map((call) => call[2].expectedRevision)).toEqual([4, 5]);
    expect(wrapper.find('[role=dialog]').exists()).toBe(false);
  });
});

describe('the brand of a catalogue that names none', () => {
  const unconnected = () => saved(1, 4, (snapshot) => delete snapshot.catalogueSettings);

  it('is never picked for the operator while there are several', async () => {
    await open([unconnected()], [second, first]);
    await press('Settings');
    expect(deskSelect(wrapper, 'Brand').props('modelValue')).toBe('');
    await submit();
    expect(api.saveDesign).not.toHaveBeenCalled();
  });

  it('is the only one there is', async () => {
    await open([unconnected()], [second]);
    await press('Settings');
    expect(deskSelect(wrapper, 'Brand').props('modelValue')).toBe(second);
  });
});
