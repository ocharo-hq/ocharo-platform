import { readTemplates } from './helpers/CatalogueTemplates';
import { deskSelect, chooseDeskValue } from './helpers/DeskSelect';
import { deskCache } from './helpers/DeskPlugins';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CatalogueSettingsPanel from '@/presentation/design/catalogue/CatalogueSettingsPanel.vue';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { createCatalogueCover } from '@/domain/design/catalogue/CatalogueComposer';
import { initialCommerce } from '@/domain/common/models/Commerce';
import { translateDesignerNotice } from '@/domain/common/DesignerNotices';
import { translateUi } from '@/domain/common/UiMessages';
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/application/common/hooks/UseCommerce', async (original) => ({
  ...(await original<object>()),
  useCommerce: () => ({ get }),
}));
const org = '11111111-1111-1111-1111-111111111111',
  brand = '22222222-2222-2222-2222-222222222222';
const controls = useUiLocale();
afterEach(() => {
  controls.uiLocale.value = 'en';
  vi.clearAllMocks();
});
async function mountPanel() {
  const snapshot = createCatalogueCover('en');
  get.mockResolvedValue({
    ok: true,
    value: {
      brandId: brand,
      revision: 1,
      snapshot: initialCommerce('Ocharo', 'ocharo'),
      updatedAt: '2026-10-01',
    },
  });
  const workspace = {
    organization: ref({ id: org }),
    brands: ref([{ id: brand, name: 'Ocharo' }]),
  } as unknown as WorkspaceControls;
  const wrapper = mount(CatalogueSettingsPanel, {
    props: {
      access: { session: ref({ sessionId: 'session' }) } as unknown as AccessControls,
      workspace,
      snapshot,
      pageId: snapshot.pages[0]!.id,
      selectedId: null,
      disabled: false,
      loadTemplates: readTemplates,
    },
    global: { plugins: [deskCache()] },
  });
  await flushPromises();
  return { wrapper, snapshot };
}
describe('independent catalogue and operator languages', () => {
  it('keeps English catalogue content as authored while the interface language changes', async () => {
    const { wrapper, snapshot } = await mountPanel();
    const before = JSON.stringify(snapshot);
    expect(wrapper.text()).toContain('Catalogue language');
    expect(deskSelect(wrapper, controls.t('Catalogue language')).props('modelValue')).toBe('en');
    controls.uiLocale.value = 'ru';
    await vi.dynamicImportSettled();
    await flushPromises();
    expect(wrapper.text()).not.toContain('Catalogue language');
    expect(JSON.stringify(snapshot)).toBe(before);
    expect(wrapper.emitted('change')).toBeUndefined();
    wrapper.unmount();
  });
  it('changes only the catalogue locale and flags untranslated shared text', async () => {
    const { wrapper, snapshot } = await mountPanel();
    await chooseDeskValue(wrapper, controls.t('Catalogue language'), 'fr');
    await vi.waitFor(() => expect(wrapper.emitted('change')).toHaveLength(1));
    const change = wrapper.emitted('change')![0]![0] as typeof snapshot;
    expect(change.locale).toBe('fr');
    expect(controls.uiLocale.value).toBe('en');
    expect(snapshot.locale).toBe('en');
    expect(wrapper.text()).toContain('Complete the shared fr catalogue text.');
    expect(change.pages[0]!.elements.find((item) => item.binding?.field === 'collection')?.text).toBe('');
    wrapper.unmount();
  });
  it('emits one replacement for a global photo-group switch and resolves dynamic notices through the retained tables', async () => {
    const { wrapper } = await mountPanel();
    await chooseDeskValue(wrapper, controls.t('Photo group for all products'), 'model');
    expect(wrapper.emitted('change')).toHaveLength(1);
    expect(
      (wrapper.emitted('change')![0]![0] as ReturnType<typeof createCatalogueCover>).catalogueSettings?.mediaGroup,
    ).toBe('model');
    expect(translateDesignerNotice('No model images for abaya-v01; existing photographs retained.', controls.t)).toBe(
      'No model images for abaya-v01; existing photographs retained.',
    );
    // The Russian text stays in the tables for when the interface language choice returns.
    const russian = (source: string, variables?: Record<string, string | number>) =>
      translateUi(source, 'ru', variables);
    const notice = translateDesignerNotice('No model images for abaya-v01; existing photographs retained.', russian);
    expect(notice).toContain('abaya-v01');
    expect(notice).not.toContain('No model');
    wrapper.unmount();
  });
});

it('retains saved product choices and sends refresh failures only to the toast', async () => {
  const snapshot = createCatalogueCover('en');
  const commerce = initialCommerce('Ocharo', 'ocharo');
  commerce.products.push({
    document: { id: 'saved-product', status: 'catalogue' },
  } as unknown as (typeof commerce.products)[number]);
  get.mockResolvedValue({
    ok: true,
    value: {
      brandId: brand,
      revision: 1,
      snapshot: commerce,
      updatedAt: '2026-10-01',
    },
  });
  const workspace = {
    organization: ref({ id: org }),
    brands: ref([{ id: brand, name: 'Ocharo' }]),
  } as unknown as WorkspaceControls;
  const wrapper = mount(CatalogueSettingsPanel, {
    props: {
      access: { session: ref({ sessionId: 'session' }) } as unknown as AccessControls,
      workspace,
      snapshot,
      pageId: snapshot.pages[0]!.id,
      selectedId: null,
      disabled: false,
      loadTemplates: readTemplates,
    },
    global: { plugins: [deskCache()] },
  });
  await flushPromises();
  get.mockResolvedValueOnce({
    ok: false,
    failure: { code: 'http', status: 503, message: 'private server response' },
  });
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh saved product values')!
    .trigger('click');
  await flushPromises();
  expect(wrapper.text()).not.toContain('private');
  expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  expect(wrapper.find('fieldset').attributes('disabled')).toBeUndefined();
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Connect products in a new copy')!
    .trigger('click');
  await vi.waitFor(() => expect(wrapper.emitted('connect')).toHaveLength(1));
  wrapper.unmount();
});
